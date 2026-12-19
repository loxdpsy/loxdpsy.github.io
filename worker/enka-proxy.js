/**
 * Option B — Cached Cloudflare Worker CORS proxy
 *
 * Exposes:
 *   GET /api/genshin     -> normalized public Enka.Network playerInfo + Namecard URL
 *   GET /api/countdowns  -> normalized ad-free banner countdown, livestream & HoYoverse codes
 *                           from genshin-countdown.gengamer.in (edge-cached 15 min)
 *   GET /health          -> simple readiness check
 */

const DEFAULT_ORIGIN = 'https://loxdpsy.github.io';
const DEFAULT_UA = 'loxdpsy-enka-worker/1.3 (+https://loxdpsy.github.io/loxdpsy/)';
const NAMECARDS_URL = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/namecards.json';
const GENGAMER_BANNER_URL = 'https://genshin-countdown.gengamer.in/';
const GENGAMER_MAINT_URL = 'https://genshin-countdown.gengamer.in/maintenance';
const GENGAMER_LIVESTREAM_URL = 'https://genshin-countdown.gengamer.in/livestream';

const MIN_TTL = 60;
const MAX_TTL = 3600;
const DEFAULT_TTL = 300;
const COUNTDOWNS_TTL = 900; // 15 minutes
const UPSTREAM_TIMEOUT_MS = 10_000;

const TZ_PAT = '(?:UTC[+-]\\d{1,2}|GMT[+-]\\d{1,2}|UTC|GMT|EST|EDT|CST|CDT|MST|MDT|PST|PDT|CET|CEST|IST|SGT|HKT|JST)';
const MONTHS = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11
};
const TZ_OFFSETS_MIN = {
  UTC: 0, GMT: 0,
  EST: -300, EDT: -240,
  CST: -360, CDT: -300,
  MST: -420, MDT: -360,
  PST: -480, PDT: -420,
  CET: 60, CEST: 120,
  IST: 330, SGT: 480, HKT: 480, JST: 540
};

function pickCorsOrigin(request, env) {
  const reqOrigin = request.headers.get('Origin') || '';
  const rawList = (env.ALLOWED_ORIGIN || DEFAULT_ORIGIN)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawList.includes('*')) return '*';
  if (reqOrigin && rawList.includes(reqOrigin)) return reqOrigin;
  return rawList[0] || DEFAULT_ORIGIN;
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function jsonResponse(body, { status = 200, origin, cacheControl = 'no-store', extra = {} }) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(origin),
      ...extra
    }
  });
}

function clampTtl(ttl) {
  const n = Number(ttl);
  if (!Number.isFinite(n)) return DEFAULT_TTL;
  return Math.max(MIN_TTL, Math.min(MAX_TTL, Math.round(n)));
}

function stripTags(html) {
  return String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x0*27;|&#0*39;|&apos;|&#8217;/gi, "'")
    .replace(/&quot;|&#8220;|&#8221;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&bull;|&#8226;/g, '•')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function parseHumanDateToISO(text, now = new Date()) {
  const re = new RegExp(
    `([A-Za-z]+)\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?\\s+(?:at\\s+)?(\\d{1,2}):(\\d{2})\\s*(AM|PM)?\\s*(${TZ_PAT})\\b`,
    'i'
  );
  const m = re.exec(text || '');
  if (!m) return '';
  const monthIdx = MONTHS[m[1].toLowerCase()];
  if (monthIdx === undefined) return '';
  const day = Number(m[2]);
  let hour = Number(m[4]);
  const minute = Number(m[5]);
  const ampm = (m[6] || '').toUpperCase();
  if (minute > 59 || hour > (ampm ? 12 : 23) || (ampm && hour < 1)) return '';
  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;

  const tzToken = m[7].toUpperCase();
  let offsetMin = TZ_OFFSETS_MIN[tzToken];
  if (offsetMin === undefined) {
    const um = /^(?:UTC|GMT)([+-]\d{1,2})$/.exec(tzToken);
    if (!um) return '';
    const offsetHours = Number(um[1]);
    if (Math.abs(offsetHours) > 14) return '';
    offsetMin = offsetHours * 60;
  }

  let year = m[3] ? Number(m[3]) : now.getUTCFullYear();
  if (!m[3]) {
    const diffMonths = monthIdx - now.getUTCMonth();
    if (diffMonths < -6) year += 1;
    else if (diffMonths > 6) year -= 1;
  }
  const localMs = Date.UTC(year, monthIdx, day, hour, minute, 0);
  const localDate = new Date(localMs);
  if (Number.isNaN(localMs) || localDate.getUTCFullYear() !== year
    || localDate.getUTCMonth() !== monthIdx || localDate.getUTCDate() !== day) return '';
  const d = new Date(localMs - offsetMin * 60_000);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().replace('.000Z', 'Z');
}

function parseBannerHtml(html, now = new Date()) {
  const raw = String(html || '');
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(raw);
  const h2 = /<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(raw);
  const bannerTitle = h1 ? stripTags(h1[1]).replace(/\s+/g, ' ').slice(0, 110) : '';
  const bannerSubtitle = h2
    ? stripTags(h2[1]).replace(/\s+/g, ' ').replace(/\s+Banner\s+Countdown$/i, '').trim().slice(0, 120)
    : '';
  const plain = stripTags(raw).replace(/\n+/g, '\n');
  const sourceNote = /(Genshin\s+Impact\s+\d+\.\d+[^\n]{0,100}?\.)/i.exec(plain)?.[1]?.trim() || '';
  const bannerReleaseNote = `Community estimate from Gengamer; awaiting official HoYoverse confirmation.${sourceNote ? ` ${sourceNote}` : ''}`;

  const relRe = new RegExp(`Release\\s+Date\\s*&\\s*Time:\\s*([^\\n<|]{6,72}?\\b${TZ_PAT}\\b)`, 'gi');
  const times = { asia: '', europe: '', america: '' };
  const all = [];
  let m;
  while ((m = relRe.exec(plain)) !== null) {
    const iso = parseHumanDateToISO(m[1], now);
    if (!iso) continue;
    all.push(iso);
    const lb = plain.slice(Math.max(0, m.index - 220), m.index);
    if (/Asia\s*[•·,/-]\s*Europe\s*[•·,/-]\s*America/i.test(lb)) {
      times.asia ||= iso; times.europe ||= iso; times.america ||= iso;
    } else {
      const ia = lb.toLowerCase().lastIndexOf('asia');
      const ie = lb.toLowerCase().lastIndexOf('europe');
      const im = lb.toLowerCase().lastIndexOf('america');
      const mx = Math.max(ia, ie, im);
      if (mx === ia && ia >= 0) times.asia = iso;
      else if (mx === ie && ie >= 0) times.europe = iso;
      else if (mx === im && im >= 0) times.america = iso;
    }
  }
  const fb = times.america || times.europe || times.asia || all[0] || '';
  if (!fb) return null;
  return {
    bannerTitle: bannerTitle || 'Genshin Impact Banner Countdown',
    bannerSubtitle,
    bannerReleaseNote,
    bannerTimesISO: { america: times.america || fb, europe: times.europe || fb, asia: times.asia || fb }
  };
}

function parseLivestreamHtml(html, now = new Date()) {
  const raw = String(html || '');
  const seen = new Set();
  const codes = [];
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let rm;
  while ((rm = rowRe.exec(raw)) !== null) {
    const row = rm[1];
    const lm = /https:\/\/genshin\.hoyoverse\.com\/en\/gift\?code=([A-Za-z0-9]{6,24})/i.exec(row);
    if (!lm) continue;
    const code = lm[1].toUpperCase();
    if (seen.has(code)) continue;
    seen.add(code);
    const td = /<td\b[^>]*>([\s\S]*?)<\/td>/i.exec(row);
    let rewards = '×100 Primogems';
    if (td) {
      const line = stripTags(td[1]).split('\n').map((s) => s.trim()).find((l) => l && l.toUpperCase() !== code);
      if (line) rewards = line.replace(/\bx(\d+)/g, '×$1').slice(0, 120);
    }
    codes.push({ code, rewards });
  }
  const plain = stripTags(raw).replace(/\n+/g, ' ');
  const ver = /Genshin\s+Impact\s+(\d+\.\d+)\s+Livestream/i.exec(plain)?.[1] || '';
  const validM = new RegExp(`Valid\\s+until:\\s*([^<\\n|]{6,72}?\\b${TZ_PAT}\\b)`, 'i').exec(plain);
  const airedM = new RegExp(`Release\\s+Date\\s*&\\s*Time:\\s*([^<\\n|]{6,72}?\\b${TZ_PAT}\\b)`, 'i').exec(plain);
  const livestreamISO = airedM ? parseHumanDateToISO(airedM[1], now) : '';
  const codesExpiresISO = validM ? parseHumanDateToISO(validM[1], now) : '';

  const statusExpired = /Status:\s*(?:Expired|Ended)/i.test(plain);
  const expiryMs = Date.parse(codesExpiresISO || '');
  const expiryPassed = Number.isFinite(expiryMs) && expiryMs <= now.getTime();
  const explicitlyExpired = statusExpired || expiryPassed;
  const communityListedActive = codes.length > 0 && !explicitlyExpired
    && Number.isFinite(expiryMs) && expiryMs > now.getTime();
  const activeCodes = communityListedActive ? codes.slice(0, 6) : [];
  const codesObserved = codes.length > 0 || Boolean(ver);
  const codesStatus = explicitlyExpired ? 'expired' : communityListedActive ? 'active' : codesObserved ? 'unverified' : '';

  let totalPrimos = 0;
  for (const c of activeCodes) {
    const pm = /(?:([0-9]+)\s*(?:[×x]\s*)?Primogems?|Primogems?\s*[×x]\s*([0-9]+)|[×x]\s*([0-9]+)\s*Primogems?)/i.exec(c.rewards);
    if (pm) totalPrimos += Number(pm[1] || pm[2] || pm[3] || 0);
  }
  const hasCodeStatus = codesObserved || explicitlyExpired;

  return {
    livestream: livestreamISO
      ? {
          livestreamLabel: ver ? `Genshin Impact ${ver} Special Program Livestream` : 'Genshin Impact Special Program Livestream',
          livestreamISO,
          livestreamNote: 'Estimated community listing from Gengamer; awaiting official HoYoverse announcement.'
        }
      : null,
    codes: hasCodeStatus
      ? {
          codesHeading: ver ? `Version ${ver} Livestream Codes` : 'Livestream Redemption Codes',
          codesTotalReward: totalPrimos > 0 ? `${totalPrimos} Primogems` : (activeCodes.length ? `${activeCodes.length} Codes` : (codesStatus === 'expired' ? 'No active codes' : 'No active community listing')),
          codesStatus,
          codesAiredISO: livestreamISO,
          codesExpiresISO: Number.isFinite(expiryMs) && (communityListedActive || expiryPassed) ? codesExpiresISO : '',
          livestreamCodes: activeCodes
        }
      : null
  };
}

export function normalizeEnkaPayload(uid, payload, { hideUid = false, namecardUrl = '' } = {}) {
  const info = payload && typeof payload === 'object' ? payload.playerInfo : null;
  if (!info || typeof info !== 'object') return null;

  const floor = Number(info.towerFloorIndex);
  const chamber = Number(info.towerLevelIndex);
  const abyssStars = Number(info.towerStarIndex);
  const theaterAct = Number(info.theaterActIndex);
  const theaterStars = Number(info.theaterStarIndex ?? info.theaterStars);
  const stygianIndex = Number(info.stygianIndex);
  const stygianSeconds = Number(info.stygianSeconds);
  const ttl = clampTtl(payload.ttl);
  const safeCard = /^https:\/\/enka\.network\/ui\/[A-Za-z0-9_]+\.png$/.test(namecardUrl) ? namecardUrl : null;

  return {
    ...(hideUid ? {} : { uid: String(uid) }),
    region: typeof payload.region === 'string' ? payload.region.trim().toUpperCase().slice(0, 8) : null,
    nickname: typeof info.nickname === 'string' ? info.nickname.trim().slice(0, 64) : '',
    signature: typeof info.signature === 'string' ? info.signature.trim().slice(0, 160) : '',
    adventureRank: Number.isFinite(Number(info.level)) ? Number(info.level) : null,
    worldLevel: Number.isFinite(Number(info.worldLevel)) ? Number(info.worldLevel) : null,
    achievements: Number.isFinite(Number(info.finishAchievementNum)) ? Number(info.finishAchievementNum) : null,
    abyss: floor > 0 && chamber > 0 ? `${floor}-${chamber}` : null,
    abyssStars: floor > 0 && chamber > 0 && Number.isSafeInteger(abyssStars) && abyssStars >= 0 ? abyssStars : null,
    theaterAct: theaterAct > 0 ? theaterAct : null,
    theaterStars: theaterAct > 0 && Number.isSafeInteger(theaterStars) && theaterStars >= 0 ? theaterStars : null,
    friendshipCount: Number.isFinite(Number(info.fetterCount)) ? Number(info.fetterCount) : null,
    stygian: stygianIndex > 0
      ? `Stage ${stygianIndex}${Number.isSafeInteger(stygianSeconds) && stygianSeconds > 0 ? ` (${stygianSeconds}s)` : ''}`
      : null,
    stygianIndex: Number.isSafeInteger(stygianIndex) && stygianIndex > 0 ? stygianIndex : null,
    stygianSeconds: stygianIndex > 0 && Number.isSafeInteger(stygianSeconds) && stygianSeconds > 0 ? stygianSeconds : null,
    namecardId: Number.isFinite(Number(info.nameCardId)) ? Number(info.nameCardId) : null,
    namecardUrl: safeCard,
    ttl,
    updatedAt: new Date().toISOString(),
    source: 'enka-worker'
  };
}

async function resolveNamecardUrl(nameCardId, cache, ctx, userAgent) {
  if (!nameCardId) return '';
  try {
    const mapKey = new Request('https://enka-cache.internal/v1/gi/namecards-map');
    let res = cache ? await cache.match(mapKey) : null;
    if (!res) {
      const upstream = await fetch(NAMECARDS_URL, {
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(5000)
      });
      if (!upstream.ok) return '';
      res = new Response(upstream.body, {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' }
      });
      if (cache && ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(cache.put(mapKey, res.clone()));
    }
    const map = await res.json();
    const icon = map?.[String(nameCardId)]?.icon;
    if (typeof icon === 'string' && /^[A-Za-z0-9_]+$/.test(icon)) {
      return `https://enka.network/ui/${icon}.png`;
    }
  } catch {
    // Non-fatal
  }
  return '';
}

function parseMaintenanceHtml(html, now = new Date()) {
  const raw = String(html || '');
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(raw);
  const title = h1 ? stripTags(h1[1]).replace(/\s+/g, ' ').slice(0, 110) : 'Genshin Impact Maintenance Countdown';
  const plain = stripTags(raw).replace(/\n+/g, '\n');
  const startRe = new RegExp(`(?:Start|Maintenance|Release)\\s+Date\\s*&\\s*Time:\\s*([^\\n<|]{6,72}?\\b${TZ_PAT}\\b)`, 'i');
  const sm = startRe.exec(plain);
  const startISO = sm ? parseHumanDateToISO(sm[1], now) : '';
  if (!startISO) return null;
  const endRe = new RegExp(`End\\s+Date\\s*&\\s*Time:\\s*([^\\n<|]{6,72}?\\b${TZ_PAT}\\b)`, 'i');
  const em = endRe.exec(plain);
  const parsedEnd = em ? parseHumanDateToISO(em[1], now) : '';
  let durationMin = 0;
  let endISO = '';
  if (parsedEnd) {
    const diff = Math.round((Date.parse(parsedEnd) - Date.parse(startISO)) / 60_000);
    if (diff < 60 || diff > 720) return null;
    durationMin = diff;
    endISO = parsedEnd;
  }
  const rewM = /Maintenance\s+Rewards?:\s*([^\n|]{3,60})/i.exec(plain);
  const rewards = rewM ? rewM[1].replace(/\s*x(\d+)/i, ' ×$1').trim().slice(0, 60) : 'Primogems ×300';
  const isInProgress = /Time\s+until\s+maintenance\s+ends/i.test(plain);
  const note = isInProgress
    ? (endISO ? 'Maintenance is in progress; Gengamer lists a reopening time, but HoYoverse has not confirmed it.' : 'Maintenance in progress; official reopening time is not confirmed.')
    : (endISO ? 'Maintenance start and end are community estimates from Gengamer; awaiting official HoYoverse confirmation.' : 'Estimated start from Gengamer; official confirmation pending. End time is unpublished; no duration is assumed.');
  return { title, startISO, endISO, durationMin, rewards, note };
}

async function handleCountdowns(origin, env, cache, ctx) {
  const cacheKey = new Request('https://enka-cache.internal/v1/gi/countdowns');
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const cloned = new Response(hit.body, hit);
      Object.entries(corsHeaders(origin)).forEach(([k, v]) => cloned.headers.set(k, v));
      cloned.headers.set('X-Cache', 'HIT');
      return cloned;
    }
  }

  const ua = env.USER_AGENT || DEFAULT_UA;
  const [bRes, mRes, lRes] = await Promise.allSettled([
    fetch(GENGAMER_BANNER_URL, { headers: { 'User-Agent': ua, Accept: 'text/html' }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) }),
    fetch(GENGAMER_MAINT_URL, { headers: { 'User-Agent': ua, Accept: 'text/html' }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) }),
    fetch(GENGAMER_LIVESTREAM_URL, { headers: { 'User-Agent': ua, Accept: 'text/html' }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
  ]);

  let banner = null;
  if (bRes.status === 'fulfilled' && bRes.value.ok) {
    banner = parseBannerHtml(await bRes.value.text());
  }
  let maintenance = null;
  if (mRes.status === 'fulfilled' && mRes.value.ok) {
    maintenance = parseMaintenanceHtml(await mRes.value.text());
  }
  let livestream = null;
  let codes = null;
  if (lRes.status === 'fulfilled' && lRes.value.ok) {
    const parsed = parseLivestreamHtml(await lRes.value.text());
    livestream = parsed.livestream;
    codes = parsed.codes;
  }

  if (!banner && !maintenance && !livestream && !codes) {
    return jsonResponse({ error: 'Upstream countdown pages unavailable.' }, { status: 502, origin });
  }

  const response = jsonResponse(
    { banner, maintenance, livestream, codes, updatedAt: new Date().toISOString(), source: 'gengamer-worker' },
    {
      status: 200,
      origin,
      cacheControl: `public, max-age=${COUNTDOWNS_TTL}, stale-while-revalidate=1800`,
      extra: { 'X-Cache': 'MISS' }
    }
  );
  if (cache && ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}


async function handleGunsProfile(url, origin, env, cache, ctx) {
  const defaultUser = String(env.GUNS_USERNAME || 'loxdpsy').trim();
  const rawUser = String(url.searchParams.get('user') || defaultUser).trim();
  if (!/^[A-Za-z0-9_.-]{2,32}$/.test(rawUser)) {
    return jsonResponse({ ok: false, error: 'Invalid guns.lol username.' }, { status: 400, origin });
  }
  const cacheKey = new Request(`https://enka-cache.internal/v1/guns/${encodeURIComponent(rawUser.toLowerCase())}`);
  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const cloned = new Response(cached.body, cached);
      Object.entries(corsHeaders(origin)).forEach(([k, v]) => cloned.headers.set(k, v));
      cloned.headers.set('X-Cache', 'HIT');
      return cloned;
    }
  }
  let res;
  try {
    res = await fetch(`https://guns.lol/${encodeURIComponent(rawUser)}`, {
      headers: {
        'User-Agent': env.USER_AGENT || DEFAULT_UA,
        Accept: 'text/html,application/xhtml+xml'
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    });
  } catch {
    return jsonResponse({ ok: false, error: 'Upstream timeout contacting guns.lol.' }, { status: 504, origin });
  }
  if (!res.ok) {
    return jsonResponse({ ok: false, error: `guns.lol returned HTTP ${res.status}.`, username: rawUser }, { status: 502, origin });
  }
  const body = await res.text();
  let views = null;
  const viewPatterns = [
    /\\"views\\"\s*:\s*(\d{1,10})/i,
    /"views"\s*:\s*(\d{1,10})/i,
    /\\"profileViews\\"\s*:\s*(\d{1,10})/i,
    /"profileViews"\s*:\s*(\d{1,10})/i,
    /aria-label="Profile Views"[^>]*>\s*([\d,]{1,12})/i,
    /([\d,]{1,12})\s*(?:<[^>]+>\s*)*Profile\s*Views/i
  ];
  for (const re of viewPatterns) {
    const m = body.match(re);
    if (m && m[1]) {
      const n = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n >= 0) { views = Math.floor(n); break; }
    }
  }
  const isIdle = /currently doing nothing/i.test(body);
  const payload = {
    ok: true,
    username: rawUser,
    views,
    activity: isIdle
      ? { eyebrow: 'Discord Status · Do Not Disturb', title: 'currently doing nothing', sub: 'No active activity' }
      : null,
    source: `https://guns.lol/${rawUser}`,
    fetchedAt: new Date().toISOString()
  };
  const response = jsonResponse(payload, {
    status: 200,
    origin,
    cacheControl: 'public, max-age=120, stale-while-revalidate=300',
    extra: { 'X-Cache': 'MISS' }
  });
  if (cache && ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const origin = pickCorsOrigin(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, { status: 405, origin });
    }

    const url = new URL(request.url);
    const cache = typeof caches !== 'undefined' ? caches.default : null;

    if (url.pathname === '/health') {
      return jsonResponse(
        { ok: true, configured: /^\d{9,10}$/.test((env.GENSHIN_UID || '').trim()) },
        { status: 200, origin }
      );
    }

    if (url.pathname === '/api/countdowns') {
      return handleCountdowns(origin, env, cache, ctx);
    }

    if (url.pathname === '/api/guns') {
      return handleGunsProfile(url, origin, env, cache, ctx);
    }

    if (url.pathname === '/api/akasha') {
      const allowQueryUid = String(env.ALLOW_QUERY_UID || '').toLowerCase() === 'true';
      const defaultProfile = String(env.AKASHA_PROFILE || 'loxd_psy').trim();
      const rawTarget = (allowQueryUid ? (url.searchParams.get('uid') || defaultProfile) : defaultProfile).trim();
      if (!/^[A-Za-z0-9_.-]{2,40}$/.test(rawTarget)) {
        return jsonResponse({ error: 'Invalid Akasha profile or UID.' }, { status: 400, origin });
      }
      const akKey = new Request(`https://enka-cache.internal/v1/akasha/${encodeURIComponent(rawTarget)}`);
      if (cache) {
        const cached = await cache.match(akKey);
        if (cached) {
          const cloned = new Response(cached.body, cached);
          Object.entries(corsHeaders(origin)).forEach(([k, v]) => cloned.headers.set(k, v));
          cloned.headers.set('X-Cache', 'HIT');
          return cloned;
        }
      }
      const ua = env.USER_AGENT || DEFAULT_UA;
      try {
        const [userRes, calcRes, buildsRes] = await Promise.all([
          fetch(`https://akasha.cv/api/user/${encodeURIComponent(rawTarget)}`, { headers: { 'User-Agent': ua, Accept: 'application/json' }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) }),
          fetch(`https://akasha.cv/api/getCalculationsForUser/${encodeURIComponent(rawTarget)}`, { headers: { 'User-Agent': ua, Accept: 'application/json' }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) }),
          fetch(`https://akasha.cv/api/builds?sort=critValue&order=-1&size=20&page=1&uid=${encodeURIComponent(rawTarget)}`, { headers: { 'User-Agent': ua, Accept: 'application/json' }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) })
        ]);
        const userJson = userRes.ok ? await userRes.json().catch(() => null) : null;
        const calcJson = calcRes.ok ? await calcRes.json().catch(() => null) : null;
        const buildsJson = buildsRes.ok ? await buildsRes.json().catch(() => null) : null;
        if (!calcJson && !userJson) {
          return jsonResponse({ error: 'Akasha.cv upstream unavailable.' }, { status: 502, origin });
        }
        const payload = {
          profile: rawTarget,
          syncedAt: new Date().toISOString(),
          user: userJson?.data || null,
          calculations: Array.isArray(calcJson?.data) ? calcJson.data : [],
          builds: Array.isArray(buildsJson?.data) ? buildsJson.data : []
        };
        const akResp = jsonResponse(payload, { status: 200, origin, cacheControl: 'public, max-age=300, stale-while-revalidate=900' });
        if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(akKey, akResp.clone()));
        return akResp;
      } catch {
        return jsonResponse({ error: 'Timeout contacting Akasha.cv API.' }, { status: 504, origin });
      }
    }

    if (url.pathname !== '/' && url.pathname !== '/api/genshin') {
      return jsonResponse({ error: 'Not found' }, { status: 404, origin });
    }

    const allowQueryUid = String(env.ALLOW_QUERY_UID || '').toLowerCase() === 'true';
    const uid = (allowQueryUid ? (url.searchParams.get('uid') || env.GENSHIN_UID || '') : (env.GENSHIN_UID || '')).trim();
    if (!uid) return jsonResponse({ error: 'GENSHIN_UID is not configured on this Worker.' }, { status: 503, origin });
    if (!/^\d{9,10}$/.test(uid)) return jsonResponse({ error: 'Invalid UID format. Expected 9 or 10 digits.' }, { status: 400, origin });

    const cacheKey = new Request(`https://enka-cache.internal/v1/gi/${uid}`);
    if (cache) {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const cloned = new Response(cached.body, cached);
        Object.entries(corsHeaders(origin)).forEach(([k, v]) => cloned.headers.set(k, v));
        cloned.headers.set('X-Cache', 'HIT');
        return cloned;
      }
    }

    let upstream;
    try {
      upstream = await fetch(`https://enka.network/api/uid/${encodeURIComponent(uid)}?info`, {
        headers: { 'User-Agent': env.USER_AGENT || DEFAULT_UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
      });
    } catch {
      return jsonResponse({ error: 'Upstream timeout contacting Enka.Network.' }, { status: 504, origin });
    }

    if (upstream.status === 400 || upstream.status === 404) {
      return jsonResponse(
        { error: upstream.status === 400 ? 'Invalid UID' : 'Player not found' },
        { status: upstream.status, origin, cacheControl: 'public, max-age=60' }
      );
    }
    if (upstream.status === 424) {
      return jsonResponse({ error: 'Genshin Impact is currently under maintenance.' }, { status: 503, origin, cacheControl: 'public, max-age=120' });
    }
    if (upstream.status === 429) {
      return jsonResponse({ error: 'Rate limited by Enka.Network. Try again shortly.' }, { status: 429, origin });
    }
    if (!upstream.ok) {
      return jsonResponse({ error: `Enka.Network returned HTTP ${upstream.status}.` }, { status: 502, origin });
    }

    let rawJson;
    try {
      rawJson = await upstream.json();
    } catch {
      return jsonResponse({ error: 'Malformed JSON from Enka.Network.' }, { status: 502, origin });
    }

    const hideUid = String(env.HIDE_UID || '').toLowerCase() === 'true';
    const namecardUrl = await resolveNamecardUrl(rawJson?.playerInfo?.nameCardId, cache, ctx, env.USER_AGENT || DEFAULT_UA);
    const normalized = normalizeEnkaPayload(uid, rawJson, { hideUid, namecardUrl });
    if (!normalized) return jsonResponse({ error: 'Enka payload missing playerInfo.' }, { status: 502, origin });

    const response = jsonResponse(normalized, {
      status: 200,
      origin,
      cacheControl: `public, max-age=${normalized.ttl}, stale-while-revalidate=600`,
      extra: { 'X-Cache': 'MISS' }
    });
    if (cache && ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }
    return response;
  }
};
