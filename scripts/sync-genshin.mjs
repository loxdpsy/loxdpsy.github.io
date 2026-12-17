#!/usr/bin/env node
/**
 * Auto-updater for index.html, README.md, and dynamic .github/assets/*.svg cards.
 * Syncs four public, ad-free sources (zero dependencies, Node 20+):
 *   1) Enka.Network (/api/uid/<uid>) + EnkaNetwork/API-docs metadata
 *      -> ENKA:START..END (profile stats + namecard)
 *      -> SHOWCASE:START..END (equipped characters, weapons, talents & stats)
 *   2) https://genshin-countdown.gengamer.in/
 *      -> BANNER:START..END (Event Wish countdown + America/Europe/Asia times)
 *   3) https://genshin-countdown.gengamer.in/maintenance
 *      -> MAINTENANCE:START..END (version maintenance window + compensation)
 *   4) https://genshin-countdown.gengamer.in/livestream
 *      -> LIVESTREAM:START..END (Special Program datetime)
 *      -> CODES:START..END (official HoYoverse gift links + expiry date)
 *
 * Also updates README.md pure-HTML marker blocks and regenerates strict-layout
 * SVG cards (.github/assets/traveler-stats.svg, showcase-party.svg,
 * countdowns-board.svg, event-calendar.svg) with zero emojis or text overlap.
 *
 * Usage:
 *   GENSHIN_UID=675891424 node scripts/sync-genshin.mjs
 *   node scripts/sync-genshin.mjs --uid=675891424 --dry-run
 *   node scripts/sync-genshin.mjs --uid=675891424 --force
 *   node scripts/sync-genshin.mjs --skip-enka --skip-events --skip-banner --skip-maintenance --skip-codes
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const INDEX_PATH = path.resolve(ROOT_DIR, 'index.html');
const README_PATH = path.resolve(ROOT_DIR, 'README.md');
const ASSETS_DIR = path.resolve(ROOT_DIR, '.github', 'assets');

const ENKA_START = '/* ENKA:START */';
const ENKA_END = '/* ENKA:END */';
const SHOWCASE_START = '/* SHOWCASE:START */';
const SHOWCASE_END = '/* SHOWCASE:END */';
const BUILD_HISTORY_START = '/* BUILD_HISTORY:START */';
const BUILD_HISTORY_END = '/* BUILD_HISTORY:END */';
const AKASHA_START = '/* AKASHA:START */';
const AKASHA_END = '/* AKASHA:END */';
const AKASHA_API_BASE = 'https://akasha.cv/api/getCalculationsForUser';
const BANNER_START = '/* BANNER:START */';
const BANNER_END = '/* BANNER:END */';
const MAINT_START = '/* MAINTENANCE:START */';
const MAINT_END = '/* MAINTENANCE:END */';
const LIVESTREAM_START = '/* LIVESTREAM:START */';
const LIVESTREAM_END = '/* LIVESTREAM:END */';
const CODES_START = '/* CODES:START */';
const CODES_END = '/* CODES:END */';
const EVENTS_START = '/* EVENTS:START */';
const EVENTS_END = '/* EVENTS:END */';
const HOYOLAB_ANN_URL = 'https://sg-hk4e-api.hoyoverse.com/common/hk4e_global/announcement/api/getAnnList?game=hk4e&game_biz=hk4e_global&lang=en&bundle_id=hk4e_global&platform=pc&region=os_usa&level=55&uid=888888888';
const ENNEAD_API_BASE = 'https://api.ennead.cc/mihoyo/genshin';
const ENNEAD_CALENDAR_URL = `${ENNEAD_API_BASE}/calendar?lang=en-us`;
const ENNEAD_CODES_URL = `${ENNEAD_API_BASE}/codes`;
const MAX_FETCH_ATTEMPTS = 2;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const RETRY_BASE_MS = 350;

const README_PROFILE_START = '<!-- GENSHIN-PROFILE:START -->';
const README_PROFILE_END = '<!-- GENSHIN-PROFILE:END -->';
const README_COUNTDOWNS_START = '<!-- GENSHIN-COUNTDOWNS:START -->';
const README_COUNTDOWNS_END = '<!-- GENSHIN-COUNTDOWNS:END -->';

const USER_AGENT = 'loxdpsy-station-sync/2.0 (+https://github.com/loxdpsy/loxdpsy)';
const NAMECARDS_URL = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/namecards.json';
const AVATARS_URL = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi/avatars.json';
const LOCS_URL = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi/locs.json';
const GENGAMER_BANNER_URL = 'https://genshin-countdown.gengamer.in/';
const GENGAMER_MAINT_URL = 'https://genshin-countdown.gengamer.in/maintenance';
const GENGAMER_LIVESTREAM_URL = 'https://genshin-countdown.gengamer.in/livestream';
const TIMEOUT_MS = 14_000;

const TZ_PAT = '(?:UTC[+-]\\d{1,2}|GMT[+-]\\d{1,2}|UTC|GMT|EST|EDT|CST|CDT|MST|MDT|PST|PDT|CET|CEST|IST|SGT|HKT|JST)';

const ELEMENT_MAP = {
  Ice: 'Cryo', Water: 'Hydro', Fire: 'Pyro', Electric: 'Electro',
  Wind: 'Anemo', Rock: 'Geo', Grass: 'Dendro'
};
const ELEMENT_COLORS = {
  Cryo: '#9ad8ff', Hydro: '#6eb5ff', Pyro: '#f29d85', Electro: '#c9a6ff',
  Anemo: '#7ce6cb', Geo: '#f0d27a', Dendro: '#8de68b'
};
const WEAPON_TYPE_MAP = {
  WEAPON_SWORD_ONE_HAND: 'Sword',
  WEAPON_CLAYMORE: 'Claymore',
  WEAPON_POLE: 'Polearm',
  WEAPON_BOW: 'Bow',
  WEAPON_CATALYST: 'Catalyst'
};
const STAT_LABEL_MAP = {
  FIGHT_PROP_ATTACK_PERCENT: 'ATK%',
  FIGHT_PROP_HP_PERCENT: 'HP%',
  FIGHT_PROP_DEFENSE_PERCENT: 'DEF%',
  FIGHT_PROP_CRITICAL: 'CRIT Rate',
  FIGHT_PROP_CRITICAL_HURT: 'CRIT DMG',
  FIGHT_PROP_CHARGE_EFFICIENCY: 'Energy Recharge',
  FIGHT_PROP_ELEMENT_MASTERY: 'Elemental Mastery',
  FIGHT_PROP_PHYSICAL_ADD_HURT: 'Physical DMG'
};
const RELIC_SET_FALLBACK = {
  15017: 'Tenacity of the Millelith',
  15032: 'Golden Troupe',
  15037: 'Scroll of the Hero of Cinder City',
  15040: 'Finale of the Deep Galleries'
};
const REGION_LABELS = {
  NA: 'America (NA)',
  EU: 'Europe (EU)',
  ASIA: 'Asia',
  SAR: 'TW / HK / MO (SAR)',
  CN: 'Celestia (CN)'
};

export const DEFAULT_VERSION_EVENTS = [
  { name: '7.3 Maintenance (ended early)', start: '2026-12-15', end: '2026-12-16', category: 'system', reward: '300 Primo' },
  { name: 'Phase 1: Anastasya & Danica', start: '2026-12-16', end: '2027-01-05', category: 'wish', reward: '5★ Wishes' },
  { name: "Tsaritsa's Call to Arms", start: '2026-12-16', end: '2026-12-21', category: 'event', reward: '40 Primo' },
  { name: 'Winter Nears Its End (Web)', start: '2026-12-16', end: '2026-12-29', category: 'event', reward: 'Primogems' },
  { name: 'A Study in Divergence', start: '2026-12-18', end: '2026-12-28', category: 'event', reward: '420 Primo' },
  { name: 'Stygian Onslaught', start: '2026-12-23', end: '2027-01-26', category: 'endgame', reward: '450 Primo' },
  { name: "Wind's Refrain, Flower's Name", start: '2026-12-31', end: '2027-01-18', category: 'flagship', reward: '920 + 4★' },
  { name: 'Phase 2: Varka & Nicole', start: '2027-01-05', end: '2027-01-26', category: 'wish', reward: '5★ Wishes', desc: 'Community estimate; awaiting official Phase II notice.' },
  { name: 'Strategic Planning: Inquiry', start: '2027-01-08', end: '2027-01-18', category: 'event', reward: '420 Primo' },
  { name: 'Overflowing Favor', start: '2027-01-18', end: '2027-01-25', category: 'event', reward: '2x Drops' }
];

export function safeJsString(value) {
  return JSON.stringify(String(value ?? ''))
    .replace(/<\//g, '<\\/')
    .replace(/<!--/g, '<\\!--')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function clipText(value, maxChars) {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxChars) return s;
  return s.slice(0, Math.max(1, maxChars - 3)).trimEnd() + '...';
}

function fmtComma(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('en-US') : String(v || '—');
}

function fmtUtcShort(iso) {
  if (!iso) return 'TBA';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBA';
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

function fmtDateOnlyShort(iso) {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(String(iso || ''));
  if (!match) return 'TBA';
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, monthIndex, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== monthIndex || date.getUTCDate() !== day) return 'TBA';
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][monthIndex];
  return `${month} ${day}, ${year}`;
}

function stripTags(htmlFragment) {
  return String(htmlFragment || '')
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

export function inferRegionFromUid(uid) {
  const s = String(uid || '');
  if (s.startsWith('6')) return 'NA';
  if (s.startsWith('7')) return 'EU';
  if (s.startsWith('8') || s.startsWith('18')) return 'ASIA';
  if (s.startsWith('9')) return 'SAR';
  if (s.startsWith('1') || s.startsWith('2') || s.startsWith('5')) return 'CN';
  return '';
}

// ── Human date parser: e.g. "Tuesday, December 15 at 5:00 PM EST" -> ISO UTC ──
const MONTHS = {
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3,
  may: 4, june: 5, jun: 5, july: 6, jul: 6, august: 7, aug: 7, september: 8,
  sep: 8, sept: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11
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

export function parseHumanDateToISO(text, now = new Date()) {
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

export function parseDateOnlyToISO(text) {
  const m = /([A-Za-z]+)[ ]+([0-9]{1,2}),?[ ]+([0-9]{4})/i.exec(String(text || ''));
  if (!m) return '';
  const month = MONTHS[m[1].toLowerCase()];
  if (month === undefined) return '';
  const day = Number(m[2]);
  const year = Number(m[3]);
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return '';
  return date.toISOString().slice(0, 10);
}

function parseVersionReleaseDate(note, version) {
  if (!note || !version) return '';
  const versionToken = String(version).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const versionMention = new RegExp(`Genshin\\s+Impact\\s+(?:Version\\s+|v)?${versionToken}(?:\\b|$)`, 'i');
  if (!versionMention.test(String(note))) return '';
  const dateMention = /(?:set to release|will be released|will release|will launch|scheduled for|release date(?:[ ]+(?:is|will be))?|releases?)[ ]*(?:on[ ]+|is[ ]+|:[ ]*)?([A-Za-z]+[ ]+[0-9]{1,2},?[ ]+[0-9]{4})/i.exec(String(note));
  return dateMention ? parseDateOnlyToISO(dateMention[1]) : '';
}

// ── 1. Enka.Network Profile & Showcase normalization ──
export function normalizePlayerInfo(uid, payload, { namecardUrl = '', syncedAt = new Date().toISOString() } = {}) {
  const info = payload && typeof payload === 'object' ? payload.playerInfo : null;
  if (!info || typeof info !== 'object') {
    throw new Error('Enka.Network payload missing playerInfo object.');
  }

  const level = Number.isFinite(Number(info.level)) ? String(Number(info.level)) : '—';
  const worldLevel = Number.isFinite(Number(info.worldLevel)) ? String(Number(info.worldLevel)) : '—';
  const achievements = Number.isFinite(Number(info.finishAchievementNum))
    ? String(Number(info.finishAchievementNum))
    : '—';

  let abyss = '—';
  if (Number(info.towerFloorIndex) > 0 && Number(info.towerLevelIndex) > 0) {
    abyss = `${Number(info.towerFloorIndex)}-${Number(info.towerLevelIndex)}`;
    if (Number(info.towerStarIndex) > 0) abyss += ` (${Number(info.towerStarIndex)}★)`;
  }

  let theater = '—';
  if (Number(info.theaterActIndex) > 0) {
    theater = `Act ${Number(info.theaterActIndex)}`;
    const stars = Number(info.theaterStarIndex ?? info.theaterStars);
    if (stars > 0) theater += ` (${stars}★)`;
  }

  const friendship = Number.isFinite(Number(info.fetterCount)) ? String(Number(info.fetterCount)) : '—';
  const region = typeof payload.region === 'string' && payload.region.trim()
    ? payload.region.trim().toUpperCase().slice(0, 8)
    : inferRegionFromUid(uid);
  const safeCardUrl = /^https:\/\/enka\.network\/ui\/[A-Za-z0-9_]+\.png$/.test(namecardUrl) ? namecardUrl : '';

  const stygian = Number(info.stygianIndex) > 0
    ? `Stage ${Number(info.stygianIndex)}${Number(info.stygianSeconds) > 0 ? ` (${Number(info.stygianSeconds)}s)` : ''}`
    : '';

  return {
    genshinUID: String(uid),
    genshinRegion: region,
    genshinNickname: typeof info.nickname === 'string' ? info.nickname.trim().slice(0, 64) : '',
    genshinSignature: typeof info.signature === 'string' ? info.signature.trim().slice(0, 160) : '',
    genshinAR: level,
    genshinWorldLevel: worldLevel,
    genshinAchievements: achievements,
    genshinAbyss: abyss,
    genshinTheater: theater,
    genshinFriendship: friendship,
    genshinStygian: stygian,
    genshinNamecardUrl: safeCardUrl,
    genshinSyncedAt: syncedAt,
    genshinSyncSource: 'github-action'
  };
}

const AVATAR_FALLBACK = {
  '10000114': { name: 'Skirk', iconKey: 'SkirkNew', element: 'Cryo', weaponType: 'Sword', rarity: 5 },
  '10000089': { name: 'Furina', iconKey: 'Furina', element: 'Hydro', weaponType: 'Sword', rarity: 5 },
  '10000112': { name: 'Escoffier', iconKey: 'Escoffier', element: 'Cryo', weaponType: 'Polearm', rarity: 5 },
  '10000140': { name: 'Vodyanitsa', iconKey: 'Vodyanitsa', element: 'Hydro', weaponType: 'Catalyst', rarity: 5 },
  '10000128': { name: 'Varka', iconKey: 'Varka', element: 'Anemo', weaponType: 'Claymore', rarity: 5 },
  '10000131': { name: 'Nicole', iconKey: 'Nicole', element: 'Pyro', weaponType: 'Catalyst', rarity: 5 },
};

const WEAPON_ICON_FALLBACK = {
  UI_EquipIcon_Sword_Samosvist: 'Beyond the Chrysalis',
  UI_EquipIcon_Sword_Zephyrus: 'Favonius Sword',
  UI_EquipIcon_Pole_Gladiator: 'Deathmatch',
  UI_EquipIcon_Catalyst_Bludnye: 'Hymn of the Maelstrom',
};

export function normalizeShowcaseAvatars(payload, avatarsMeta = {}, locsEn = {}) {
  const list = Array.isArray(payload?.avatarInfoList) ? payload.avatarInfoList : [];
  if (!list.length) return [];

  return list.slice(0, 8).map((av) => {
    const id = String(av.avatarId || '');
    const meta = avatarsMeta[id] || {};
    const fb = AVATAR_FALLBACK[id] || {};
    const sidePath = String(meta.SideIconName || '');
    const keyMatch = /UI_AvatarIcon_Side_([A-Za-z0-9_]+)\.png$/.exec(sidePath);
    const iconKey = keyMatch ? keyMatch[1] : (fb.iconKey || '');
    const name = locsEn[String(meta.NameTextMapHash)] || fb.name || iconKey || `Traveler ${id}`;
    const element = ELEMENT_MAP[meta.Element] || fb.element || 'Cryo';
    const weaponType = WEAPON_TYPE_MAP[meta.WeaponType] || fb.weaponType || 'Sword';
    const rarity = meta.QualityType ? (meta.QualityType === 'QUALITY_PURPLE' ? 4 : 5) : (fb.rarity || 5);
    const level = Number(av.propMap?.['4001']?.val || av.propMap?.['4001']?.ival || 90);
    const constellation = Array.isArray(av.talentIdList) ? av.talentIdList.length : 0;
    const friendship = Number(av.fetterInfo?.expLevel || 1);

    const fp = av.fightPropMap || {};
    const hp = Math.round(Number(fp['2000'] || 0));
    const baseHp = Math.round(Number(fp['1'] || 0));
    const atk = Math.round(Number(fp['2001'] || 0));
    const baseAtkChar = Math.round(Number(fp['4'] || 0));
    const def = Math.round(Number(fp['2002'] || 0));
    const baseDef = Math.round(Number(fp['7'] || 0));
    const cr = +(Number(fp['20'] || 0) * 100).toFixed(1);
    const cd = +(Number(fp['22'] || 0) * 100).toFixed(1);
    const er = +(Number(fp['23'] || 0) * 100).toFixed(1);
    const healingBonus = +(Number(fp['26'] || 0) * 100).toFixed(1);
    const em = Math.round(Number(fp['28'] || 0));

    const elemBonusKeys = { Pyro: '40', Electro: '41', Hydro: '42', Dendro: '43', Anemo: '44', Geo: '45', Cryo: '46' };
    const elemDmg = +(Number(fp[elemBonusKeys[element]] || 0) * 100).toFixed(1);

    const skillOrder = Array.isArray(meta.SkillOrder) && meta.SkillOrder.length >= 3
      ? meta.SkillOrder.slice(0, 3)
      : Object.keys(av.skillLevelMap || {}).map(Number).sort((a, b) => a - b).slice(0, 3);
    const talentRaw = skillOrder.map((sid) => Number(av.skillLevelMap?.[String(sid)] || 1));
    const proudMap = av.proudSkillExtraLevelMap || {};
    const skillToProud = meta.ProudMap || {};
    const talentExtra = skillOrder.map((sid) => {
      const pid = skillToProud[String(sid)];
      return pid != null ? Number(proudMap[String(pid)] || 0) : 0;
    });
    const talents = talentRaw.map((raw, i) => raw + (talentExtra[i] || 0));

    const equips = Array.isArray(av.equipList) ? av.equipList : [];
    const weapEntry = equips.find((e) => e.flat?.itemType === 'ITEM_WEAPON');
    const weapIcon = /^[A-Za-z0-9_]+$/.test(weapEntry?.flat?.icon || '') ? weapEntry.flat.icon : '';
    const affixVals = Object.values(weapEntry?.weapon?.affixMap || {});
    const refinement = affixVals.length ? Number(affixVals[0]) + 1 : 1;
    const wStats = Array.isArray(weapEntry?.flat?.weaponStats) ? weapEntry.flat.weaponStats : [];
    const baseAtk = Number(wStats[0]?.statValue || 0);
    const subStat = wStats[1]
      ? `${STAT_LABEL_MAP[wStats[1].appendPropId] || 'Stat'} ${wStats[1].statValue}${wStats[1].appendPropId === 'FIGHT_PROP_ELEMENT_MASTERY' ? '' : '%'}`
      : '';

    const SLOT_ORDER = {
      EQUIP_BRACER: 0,
      EQUIP_NECKLACE: 1,
      EQUIP_SHOES: 2,
      EQUIP_RING: 3,
      EQUIP_DRESS: 4
    };
    const SLOT_NAMES = ['Flower of Life', 'Plume of Death', 'Sands of Eon', 'Goblet of Eonothem', 'Circlet of Logos'];
    const FLAT_PROPS = new Set(['FIGHT_PROP_HP', 'FIGHT_PROP_ATTACK', 'FIGHT_PROP_DEFENSE', 'FIGHT_PROP_ELEMENT_MASTERY']);
    const fmtPropLabel = (p) => STAT_LABEL_MAP[p] || String(p || '').replace(/^FIGHT_PROP_/, '').replace(/_/g, ' ');
    const fmtPropVal = (p, v) => FLAT_PROPS.has(p) ? String(Math.round(Number(v || 0))) : `${Number(v || 0)}%`;

    const setCounts = new Map();
    const artifacts = [];
    let totalSubCv = 0;
    for (const eq of equips) {
      if (eq.flat?.itemType !== 'ITEM_RELIQUARY') continue;
      const setId = Number(eq.flat.setId || 0);
      const setName = locsEn[String(eq.flat.setNameTextMapHash)] || RELIC_SET_FALLBACK[setId] || (setId ? `Set ${setId}` : '');
      if (setName) setCounts.set(setName, (setCounts.get(setName) || 0) + 1);
      const slotIdx = SLOT_ORDER[eq.flat.equipType] ?? artifacts.length;
      const iconName = /^[A-Za-z0-9_]+$/.test(eq.flat.icon || '') ? eq.flat.icon : '';
      const ms = eq.flat.reliquaryMainstat || {};
      const subs = (Array.isArray(eq.flat.reliquarySubstats) ? eq.flat.reliquarySubstats : []).map((sb) => ({
        stat: fmtPropLabel(sb.appendPropId),
        prop: sb.appendPropId || '',
        val: fmtPropVal(sb.appendPropId, sb.statValue),
        num: Number(sb.statValue || 0)
      }));
      let pieceCv = 0;
      for (const sb of subs) {
        if (sb.prop === 'FIGHT_PROP_CRITICAL') pieceCv += sb.num * 2;
        if (sb.prop === 'FIGHT_PROP_CRITICAL_HURT') pieceCv += sb.num;
      }
      pieceCv = +pieceCv.toFixed(1);
      totalSubCv += pieceCv;
      artifacts.push({
        slot: slotIdx,
        slotName: SLOT_NAMES[slotIdx] || 'Artifact',
        setId,
        setName,
        rarity: Number(eq.flat.rankLevel || 5),
        level: Math.max(0, Number(eq.reliquary?.level || 21) - 1),
        icon: iconName,
        iconUrl: iconName ? `https://enka.network/ui/${iconName}.png` : '',
        nanokaUrl: iconName ? `https://static.nanoka.cc/assets/gi/${iconName}.webp` : '',
        mainStat: fmtPropLabel(ms.mainPropId),
        mainVal: fmtPropVal(ms.mainPropId, ms.statValue),
        cv: pieceCv,
        substats: subs.map(({ stat, val }) => ({ stat, val })),
        appendPropIdList: Array.isArray(eq.reliquary?.appendPropIdList) ? eq.reliquary.appendPropIdList.map(Number) : []
      });
    }
    artifacts.sort((a, b) => a.slot - b.slot);
    const critValue = +totalSubCv.toFixed(1);

    const artifactSets = [...setCounts.entries()]
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1])
      .map(([sn, count]) => `${count >= 4 ? '4pc' : '2pc'} ${sn}`)
      .join(' / ') || 'Mixed Artifacts';

    return {
      id,
      name,
      element,
      weaponType,
      rarity,
      level,
      constellation,
      friendship,
      talents: talents.length === 3 ? talents.join(' / ') : '—',
      talentRaw,
      talentExtra,
      iconUrl: iconKey ? `https://enka.network/ui/UI_AvatarIcon_${iconKey}.png` : '',
      splashUrl: iconKey ? `https://enka.network/ui/UI_Gacha_AvatarImg_${iconKey}.png` : '',
      hp,
      baseHp,
      atk,
      baseAtk: baseAtkChar,
      def,
      baseDef,
      cr,
      cd,
      er,
      healingBonus,
      em,
      elemDmg,
      artifactSet: artifactSets,
      critValue,
      artifacts,
      weapon: {
        name: locsEn[String(weapEntry?.flat?.nameTextMapHash)] || WEAPON_ICON_FALLBACK[weapIcon] || weapIcon.replace(/^UI_EquipIcon_/, '') || 'Weapon',
        type: weaponType,
        rarity: Number(weapEntry?.flat?.rankLevel || 4),
        level: Number(weapEntry?.weapon?.level || 90),
        refinement,
        baseAtk,
        subStat,
        iconUrl: weapIcon ? `https://enka.network/ui/${weapIcon}.png` : '',
        gachaUrl: weapIcon ? `https://static.nanoka.cc/assets/gi/${weapIcon.replace(/^UI_EquipIcon_/, 'UI_Gacha_EquipIcon_')}.webp` : ''
      }
    };
  });
}

export function buildEnkaBlock(stats) {
  return [
    `  ${ENKA_START}`,
    `  genshinUID:            ${safeJsString(stats.genshinUID)},`,
    `  genshinRegion:         ${safeJsString(stats.genshinRegion)},`,
    `  genshinNickname:       ${safeJsString(stats.genshinNickname)},`,
    `  genshinSignature:      ${safeJsString(stats.genshinSignature)},`,
    `  genshinAR:             ${safeJsString(stats.genshinAR)},`,
    `  genshinWorldLevel:     ${safeJsString(stats.genshinWorldLevel)},`,
    `  genshinAchievements:   ${safeJsString(stats.genshinAchievements)},`,
    `  genshinAbyss:          ${safeJsString(stats.genshinAbyss)},`,
    `  genshinTheater:        ${safeJsString(stats.genshinTheater)},`,
    `  genshinFriendship:     ${safeJsString(stats.genshinFriendship)},`,
    `  genshinStygian:        ${safeJsString(stats.genshinStygian || '')},`,
    `  genshinNamecardUrl:    ${safeJsString(stats.genshinNamecardUrl)},`,
    `  genshinSyncedAt:       ${safeJsString(stats.genshinSyncedAt)},`,
    `  genshinSyncSource:     ${safeJsString(stats.genshinSyncSource)},`,
    `  ${ENKA_END}`
  ].join('\n');
}

export function normalizeAkashaRankings(payload) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const bestByChar = new Map();
  for (const r of rows) {
    const fit = r?.calculations?.fit;
    if (!fit || !fit.ranking || !fit.outOf) continue;
    if (r.label === 'niche' && bestByChar.has(r.characterId)) continue;
    const pct = +((Number(fit.ranking) / Number(fit.outOf)) * 100).toFixed(1);
    const entry = {
      id: String(r.characterId || ''),
      name: String(r.name || ''),
      constellation: Number(r.constellation || 0),
      iconUrl: typeof r.icon === 'string' && r.icon.startsWith('https://') ? r.icon : '',
      weapon: String(r.weapon?.name || ''),
      refinement: Number(r.weapon?.weaponInfo?.refinementLevel?.value || 0) + 1,
      board: String(fit.name || fit.short || 'Leaderboard'),
      short: String(fit.short || 'COMBO'),
      variant: String(fit.variant?.displayName || ''),
      calcWeapon: String(fit.weapon?.name || ''),
      calcWeaponIcon: typeof fit.weapon?.icon === 'string' && fit.weapon.icon.startsWith('https://') ? fit.weapon.icon : '',
      calcRef: Number(fit.weapon?.refinement || 1),
      calcUrl: fit.calculationId
        ? `https://akasha.cv/leaderboards/${encodeURIComponent(fit.calculationId)}/${fit.variant?.name ? encodeURIComponent(fit.variant.name) : ''}`
        : '',
      result: Math.round(Number(fit.result || 0)),
      ranking: Number(fit.ranking),
      outOf: Number(fit.outOf),
      topPct: pct,
      sets: Object.entries(r.artifactSets || {})
        .filter(([, info]) => Number(info?.count || 0) >= 2)
        .sort((a, b) => Number(b[1].count) - Number(a[1].count))
        .map(([sn, info]) => `${info.count >= 4 ? '4pc' : '2pc'} ${sn}`)
        .join(' / ') || 'Mixed',
      isNiche: r.label === 'niche'
    };
    const prev = bestByChar.get(r.characterId);
    if (!prev || (prev.isNiche && !entry.isNiche) || (!entry.isNiche && entry.topPct < prev.topPct)) {
      bestByChar.set(r.characterId, entry);
    }
  }
  return [...bestByChar.values()]
    .map(({ isNiche, ...clean }) => clean)
    .sort((a, b) => a.topPct - b.topPct);
}

export function buildAkashaBlock(rankings) {
  const safeJson = JSON.stringify(rankings || [], null, 2)
    .replace(/<\//g, '<\\/')
    .replace(/<!--/g, '<\\!--')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
    .split('\n')
    .map((line, i) => (i === 0 ? line : '  ' + line))
    .join('\n');
  return [
    `  ${AKASHA_START}`,
    `  akashaRankings: ${safeJson},`,
    `  ${AKASHA_END}`
  ].join('\n');
}

export function buildShowcaseBlock(avatars) {
  const safeJson = JSON.stringify(avatars || [], null, 2)
    .replace(/<\//g, '<\\/')
    .replace(/<!--/g, '<\\!--')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
    .split('\n')
    .map((line, i) => (i === 0 ? line : '  ' + line))
    .join('\n');
  return [
    `  ${SHOWCASE_START}`,
    `  enkaShowcase: ${safeJson},`,
    `  ${SHOWCASE_END}`
  ].join('\n');
}

function hasEarlyReopenSignal(text) {
  const plain = String(text || '');
  return /\bmaintenance\s+has\s+ended\s+early\b/i.test(plain)
    && /\bservers?\s+are\s+live\b/i.test(plain);
}

export function applyEarlyReopenToMaintenance(data, now = new Date()) {
  if (!data) return data;
  const startMs = Date.parse(data.maintenanceStartISO || '');
  const scheduledEndMs = Date.parse(data.maintenanceEndISO || '');
  const nowMs = now.getTime();
  if (!Number.isFinite(startMs) || nowMs < startMs) return data;

  const actualEndMs = Number.isFinite(scheduledEndMs) && nowMs >= scheduledEndMs ? scheduledEndMs : nowMs;
  return {
    ...data,
    maintenanceEndISO: new Date(actualEndMs).toISOString().replace('.000Z', 'Z'),
    maintenanceDurationMin: Math.round((actualEndMs - startMs) / 60_000),
    maintenanceNote: 'Maintenance ended early or at the observed reopening time; servers are live across all regions.',
    maintenanceEndedEarly: Number.isFinite(scheduledEndMs) && actualEndMs < scheduledEndMs
  };
}

export function preserveEarlyMaintenanceEnd(data, saved = {}) {
  if (!data) return data;
  const startMs = Date.parse(data.maintenanceStartISO || '');
  const savedStartMs = Date.parse(saved.maintenanceStartISO || '');
  const newEndMs = Date.parse(data.maintenanceEndISO || '');
  const savedEndMs = Date.parse(saved.maintenanceEndISO || '');
  const savedNote = String(saved.maintenanceNote || '');
  const markedEarly = /maintenance\s+ended\s+early|servers\s+are\s+live|early\s+server\s+reopening/i.test(savedNote);
  const incomingEndWouldOverwriteObserved = !Number.isFinite(newEndMs) || savedEndMs < newEndMs;
  if (!markedEarly || !Number.isFinite(startMs) || !Number.isFinite(savedStartMs)
    || !Number.isFinite(savedEndMs) || startMs !== savedStartMs
    || savedEndMs <= startMs || !incomingEndWouldOverwriteObserved) return data;

  return {
    ...data,
    maintenanceEndISO: new Date(savedEndMs).toISOString().replace('.000Z', 'Z'),
    maintenanceDurationMin: Math.round((savedEndMs - startMs) / 60_000),
    maintenanceNote: savedNote,
    maintenanceEndedEarly: true
  };
}

// ── 2. Banner Countdown parser (https://genshin-countdown.gengamer.in/) ──
export function parseGengamerBannerHtml(html, now = new Date()) {
  const raw = String(html || '');
  const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(raw);
  const h2Match = /<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(raw);

  const bannerTitle = h1Match ? stripTags(h1Match[1]).replace(/\s+/g, ' ').slice(0, 110) : '';
  let bannerSubtitle = h2Match ? stripTags(h2Match[1]).replace(/\s+/g, ' ').slice(0, 120) : '';
  bannerSubtitle = bannerSubtitle.replace(/\s+Banner\s+Countdown$/i, '').trim();

  const plain = stripTags(raw).replace(/\n+/g, '\n');
  const serversLive = hasEarlyReopenSignal(plain);
  const noteMatch = /(Genshin\s+Impact\s+(?:Version\s+|v)?\d+\.\d+[^\n.]{0,180}\.)/i.exec(plain);
  const sourceReleaseNote = noteMatch ? noteMatch[1].trim() : '';
  const bannerReleaseNote = `Community estimate from Gengamer; awaiting official HoYoverse confirmation.${sourceReleaseNote ? ` ${sourceReleaseNote}` : ''}`;
  const versionMatch = /Genshin\s+Impact\s+(?:Version\s+|v)?(\d+\.\d+)/i.exec(bannerTitle) || /Genshin\s+Impact\s+(?:Version\s+|v)?(\d+\.\d+)/i.exec(plain);
  const bannerVersion = versionMatch ? versionMatch[1] : '';
  const versionReleaseDate = parseVersionReleaseDate(bannerReleaseNote, bannerVersion);

  const relRe = new RegExp(`Release\\s+Date\\s*&\\s*Time:\\s*([^\\n<|]{6,72}?\\b${TZ_PAT}\\b)`, 'gi');
  const times = { asia: '', europe: '', america: '' };
  const allFound = [];
  let m;
  while ((m = relRe.exec(plain)) !== null) {
    const iso = parseHumanDateToISO(m[1], now);
    if (!iso) continue;
    allFound.push(iso);
    const lookback = plain.slice(Math.max(0, m.index - 220), m.index);
    const lastGlobal = /Asia\s*[•·,/-]\s*Europe\s*[•·,/-]\s*America/i.test(lookback);
    if (lastGlobal) {
      times.asia ||= iso;
      times.europe ||= iso;
      times.america ||= iso;
    } else {
      const idxAsia = lookback.toLowerCase().lastIndexOf('asia');
      const idxEurope = lookback.toLowerCase().lastIndexOf('europe');
      const idxAmerica = lookback.toLowerCase().lastIndexOf('america');
      const maxIdx = Math.max(idxAsia, idxEurope, idxAmerica);
      if (maxIdx === idxAsia && idxAsia >= 0) times.asia = iso;
      else if (maxIdx === idxEurope && idxEurope >= 0) times.europe = iso;
      else if (maxIdx === idxAmerica && idxAmerica >= 0) times.america = iso;
    }
  }

  const fallbackIso = times.america || times.europe || times.asia || allFound[0] || '';
  if (!fallbackIso && !bannerTitle) return null;
  if (fallbackIso) {
    times.america ||= fallbackIso;
    times.europe ||= fallbackIso;
    times.asia ||= fallbackIso;
  }

  return {
    bannerTitle: bannerTitle || 'Genshin Impact Banner Countdown',
    bannerSubtitle,
    bannerReleaseNote,
    bannerVersion,
    versionReleaseDate,
    bannerDefaultServer: 'america',
    bannerTimesISO: times,
    serversLive
  };
}

export function buildBannerBlock(data) {
  return [
    `  ${BANNER_START}`,
    `  bannerTitle:           ${safeJsString(data.bannerTitle)},`,
    `  bannerSubtitle:        ${safeJsString(data.bannerSubtitle)},`,
    `  bannerReleaseNote:     ${safeJsString(data.bannerReleaseNote)},`,
    `  bannerDefaultServer:   ${safeJsString(data.bannerDefaultServer || 'america')},`,
    '  bannerTimesISO: {',
    `    america:             ${safeJsString(data.bannerTimesISO.america)},`,
    `    europe:              ${safeJsString(data.bannerTimesISO.europe)},`,
    `    asia:                ${safeJsString(data.bannerTimesISO.asia)}`,
    '  },',
    `  ${BANNER_END}`
  ].join('\n');
}

// ── 3. Maintenance Countdown parser (https://genshin-countdown.gengamer.in/maintenance) ──
export function parseGengamerMaintenanceHtml(html, now = new Date()) {
  const raw = String(html || '');
  const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(raw);
  const maintenanceTitle = h1Match
    ? stripTags(h1Match[1]).replace(/\s+/g, ' ').slice(0, 110)
    : 'Genshin Impact Maintenance Countdown';

  const plain = stripTags(raw).replace(/\n+/g, '\n');
  const serversLive = hasEarlyReopenSignal(plain);
  const startRe = new RegExp(`(?:Start|Maintenance|Release)\\s+Date\\s*&\\s*Time:\\s*([^\\n<|]{6,72}?\\b${TZ_PAT}\\b)`, 'gi');
  const found = [];
  let m;
  while ((m = startRe.exec(plain)) !== null) {
    const iso = parseHumanDateToISO(m[1], now);
    if (iso) found.push(iso);
  }
  const endRe = new RegExp(`End\\s+Date\\s*&\\s*Time:\\s*([^\\n<|]{6,72}?\\b${TZ_PAT}\\b)`, 'i');
  const endMatch = endRe.exec(plain);
  const parsedEndISO = endMatch ? parseHumanDateToISO(endMatch[1], now) : '';

  const startISO = found[0] || '';
  if (!startISO) return null;

  let durationMin = 0;
  let endISO = '';
  if (parsedEndISO) {
    const diffMin = Math.round((new Date(parsedEndISO).getTime() - new Date(startISO).getTime()) / 60_000);
    if (diffMin < 60 || diffMin > 720) return null;
    durationMin = diffMin;
    endISO = parsedEndISO;
  }

  const rewMatch = /Maintenance\s+Rewards?:\s*([^\n|]{3,60})/i.exec(plain);
  const maintenanceRewards = rewMatch
    ? rewMatch[1].replace(/\s*x(\d+)/i, ' ×$1').trim().slice(0, 60)
    : 'Primogems ×300';

  const isInProgress = /Time\s+until\s+maintenance\s+ends/i.test(plain);
  const maintenanceNote = isInProgress
    ? (endISO ? 'Maintenance is in progress; Gengamer lists a reopening time, but HoYoverse has not confirmed it.' : 'Maintenance in progress; official reopening time is unconfirmed.')
    : (endISO ? 'Maintenance start and end are community estimates listed by Gengamer; awaiting official HoYoverse confirmation.' : 'Estimated start from Gengamer; HoYoverse confirmation pending. End time is unpublished; no duration is assumed.');
  const parsed = {
    maintenanceTitle,
    maintenanceStartISO: startISO,
    maintenanceEndISO: endISO,
    maintenanceDurationMin: durationMin,
    maintenanceRewards,
    maintenanceNote
  };
  return serversLive ? applyEarlyReopenToMaintenance(parsed, now) : parsed;
}

export function buildMaintenanceBlock(data) {
  return [
    `  ${MAINT_START}`,
    `  maintenanceTitle:       ${safeJsString(data.maintenanceTitle)},`,
    `  maintenanceStartISO:    ${safeJsString(data.maintenanceStartISO)},`,
    `  maintenanceEndISO:      ${safeJsString(data.maintenanceEndISO)},`,
    `  maintenanceDurationMin: ${Number(data.maintenanceDurationMin) || 0},`,
    `  maintenanceRewards:     ${safeJsString(data.maintenanceRewards || 'Primogems ×300')},`,
    `  maintenanceNote:        ${safeJsString(data.maintenanceNote || 'Maintenance end time not confirmed.')},`,
    `  ${MAINT_END}`
  ].join('\n');
}

// ── 4. Livestream + Codes parser (https://genshin-countdown.gengamer.in/livestream) ──
export function parseGengamerHtml(html, now = new Date()) {
  const text = String(html || '');
  const seen = new Set();
  const codes = [];

  const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch;
  while ((rowMatch = rowRegex.exec(text)) !== null) {
    const row = rowMatch[1];
    const linkMatch = /https:\/\/genshin\.hoyoverse\.com\/en\/gift\?code=([A-Za-z0-9]{6,24})/i.exec(row);
    if (!linkMatch) continue;
    const code = linkMatch[1].toUpperCase();
    if (seen.has(code)) continue;
    seen.add(code);

    const firstCell = /<td\b[^>]*>([\s\S]*?)<\/td>/i.exec(row);
    let rewards = '×100 Primogems';
    if (firstCell) {
      const lines = stripTags(firstCell[1]).split('\n').map((l) => l.trim()).filter(Boolean);
      const rewardLine = lines.find((l) => l.toUpperCase() !== code);
      if (rewardLine) rewards = rewardLine.replace(/\bx(\d+)/g, '×$1').slice(0, 120);
    }
    codes.push({ code, rewards });
  }

  if (!codes.length) {
    const globalLink = /https:\/\/genshin\.hoyoverse\.com\/en\/gift\?code=([A-Za-z0-9]{6,24})/gi;
    let lm;
    while ((lm = globalLink.exec(text)) !== null) {
      const code = lm[1].toUpperCase();
      if (!seen.has(code)) {
        seen.add(code);
        codes.push({ code, rewards: '×100 Primogems' });
      }
    }
  }

  const plain = stripTags(text).replace(/\n+/g, ' ');
  const verMatch = /Genshin\s+Impact\s+(\d+\.\d+)\s+Livestream/i.exec(plain);
  const versionStr = verMatch ? verMatch[1] : '';

  const validMatch = new RegExp(`Valid\\s+until:\\s*([^<\\n|]{6,72}?\\b${TZ_PAT}\\b)`, 'i').exec(plain);
  const codesExpiresISO = validMatch ? parseHumanDateToISO(validMatch[1], now) : '';

  const airedMatch = new RegExp(`Release\\s+Date\\s*&\\s*Time:\\s*([^<\\n|]{6,72}?\\b${TZ_PAT}\\b)`, 'i').exec(plain);
  const livestreamISO = airedMatch ? parseHumanDateToISO(airedMatch[1], now) : '';
  const statusExpired = /Status:\s*(?:Expired|Ended)/i.test(plain);
  const expiryMs = Date.parse(codesExpiresISO || '');
  const expiryPassed = Number.isFinite(expiryMs) && expiryMs <= now.getTime();
  const explicitlyExpired = statusExpired || expiryPassed;
  const communityListedActive = codes.length > 0 && !explicitlyExpired
    && Number.isFinite(expiryMs) && expiryMs > now.getTime();
  const activeCodes = communityListedActive ? codes.slice(0, 6) : [];
  const codesObserved = codes.length > 0 || Boolean(versionStr);
  const codesStatus = explicitlyExpired ? 'expired' : communityListedActive ? 'active' : codesObserved ? 'unverified' : '';

  if (!codesObserved && !livestreamISO && !explicitlyExpired) return null;

  let totalPrimos = 0;
  for (const c of activeCodes) {
    const pm = /(?:([0-9]+)\s*(?:[×x]\s*)?Primogems?|Primogems?\s*[×x]\s*([0-9]+)|[×x]\s*([0-9]+)\s*Primogems?)/i.exec(c.rewards);
    if (pm) totalPrimos += Number(pm[1] || pm[2] || pm[3] || 0);
  }

  return {
    livestreamLabel: versionStr
      ? `Genshin Impact ${versionStr} Special Program Livestream`
      : 'Genshin Impact Special Program Livestream',
    livestreamISO,
    livestreamDurationMin: 90,
    livestreamNote: 'Date listed by Gengamer; awaiting official HoYoverse confirmation.',
    codesHeading: versionStr
      ? `Version ${versionStr} Livestream Codes`
      : 'Livestream Redemption Codes',
    codesTotalReward: totalPrimos > 0 ? `${totalPrimos} Primogems` : (activeCodes.length ? `${activeCodes.length} Codes` : (codesStatus === 'expired' ? 'No active codes' : 'No active community listing')),
    codesStatus,
    codesObserved,
    codesAiredISO: livestreamISO,
    codesExpiresISO: Number.isFinite(expiryMs) && (communityListedActive || expiryPassed) ? codesExpiresISO : '',
    livestreamCodes: activeCodes
  };
}

export function buildLivestreamBlock(data) {
  return [
    `  ${LIVESTREAM_START}`,
    `  livestreamISO:         ${safeJsString(data.livestreamISO)},`,
    `  livestreamDurationMin: ${Number(data.livestreamDurationMin) || 90},`,
    `  livestreamLabel:       ${safeJsString(data.livestreamLabel)},`,
    `  livestreamNote:        ${safeJsString(data.livestreamNote || 'Date listed by Gengamer; awaiting official HoYoverse confirmation.')},`,
    `  ${LIVESTREAM_END}`
  ].join('\n');
}

export function buildCodesBlock(data, now = new Date()) {
  const expiryMs = Date.parse(data?.codesExpiresISO || '');
  const listedCodes = Array.isArray(data?.livestreamCodes) ? data.livestreamCodes : [];
  const activeCodes = String(data?.codesStatus || '').toLowerCase() === 'active'
    && Number.isFinite(expiryMs) && expiryMs > now.getTime()
    ? listedCodes.filter((code) => /^[A-Z0-9]{6,24}$/.test(String(code?.code || '').toUpperCase()))
    : [];
  const codesTotalReward = activeCodes.length
    ? data.codesTotalReward || `${activeCodes.length} Codes`
    : String(data?.codesStatus || '').toLowerCase() === 'expired' ? 'No active codes' : 'No active community listing';
  const items = activeCodes.map((c) => [
    '    {',
    `      code: ${safeJsString(String(c.code).toUpperCase())},`,
    `      rewards: ${safeJsString(c.rewards)}`,
    '    }'
  ].join('\n')).join(',\n');

  return [
    `  ${CODES_START}`,
    `  codesHeading:          ${safeJsString(data.codesHeading)},`,
    `  codesTotalReward:      ${safeJsString(codesTotalReward)},`,
    `  codesStatus:           ${safeJsString(data.codesStatus || 'unverified')},`,
    `  codesAiredISO:         ${safeJsString(data.codesAiredISO)},`,
    `  codesExpiresISO:       ${safeJsString(data.codesExpiresISO)},`,
    items ? '  livestreamCodes: [\n' + items + '\n  ],' : '  livestreamCodes: [],',
    `  ${CODES_END}`
  ].join('\n');
}

function timestampToIso(value) {
  if (typeof value === 'number' || (typeof value === 'string' && /^[0-9]+([.][0-9]+)?$/.test(value.trim()))) {
    const numeric = Number(value);
    const ms = Math.abs(numeric) < 100_000_000_000 ? numeric * 1000 : numeric;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().replace('.000Z', 'Z');
  }
  const date = new Date(String(value || ''));
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().replace('.000Z', 'Z');
}

export function isValidBannerData(data, now = new Date()) {
  if (!data || !/genshin/i.test(String(data.bannerTitle || '')) || !data.bannerTimesISO) return false;
  const values = ['america', 'europe', 'asia'].map((region) => Date.parse(data.bannerTimesISO[region] || ''));
  return values.every((value) => Number.isFinite(value)
    && value >= now.getTime() - 60 * 86400000
    && value <= now.getTime() + 180 * 86400000);
}

export function isValidMaintenanceData(data, now = new Date()) {
  if (!data || !/genshin|maintenance|update/i.test(String(data.maintenanceTitle || ''))) return false;
  const start = Date.parse(data.maintenanceStartISO || '');
  const rawEnd = String(data.maintenanceEndISO || '').trim();
  const end = Date.parse(rawEnd);
  const duration = Number(data.maintenanceDurationMin);
  const validStart = Number.isFinite(start)
    && start >= now.getTime() - 30 * 86400000 && start <= now.getTime() + 365 * 86400000;
  if (!validStart) return false;
  if (!rawEnd) return data.maintenanceDurationMin === undefined || duration === 0;
  return Number.isFinite(end) && end > start
    && end - start >= 60 * 60000 && end - start <= 12 * 3600000
    && Number.isFinite(duration) && duration >= 60 && duration <= 720;
}

export function isValidCodesData(data, now = new Date()) {
  if (!data || !Array.isArray(data.livestreamCodes) || data.livestreamCodes.length > 6) return false;
  if (!data.livestreamCodes.every((item) => /^[A-Z0-9]{6,24}$/.test(String(item?.code || '').toUpperCase())
    && typeof item?.rewards === 'string' && item.rewards.length <= 160)) return false;

  const status = String(data.codesStatus || '').toLowerCase();
  if (status === 'expired') return data.livestreamCodes.length === 0;
  if (status === 'unverified') return data.livestreamCodes.length === 0 && data.codesObserved === true;
  if (status !== 'active' || data.livestreamCodes.length === 0) return false;

  const expiresMs = Date.parse(data.codesExpiresISO || '');
  if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) return false;
  if (data.codesAiredISO) {
    const airedMs = Date.parse(data.codesAiredISO);
    if (!Number.isFinite(airedMs) || airedMs > now.getTime() + 30 * 86400000
      || now.getTime() - airedMs > 14 * 86400000) return false;
  }
  return true;
}

export function isValidLivestreamDate(data, now = new Date()) {
  const livestreamMs = Date.parse(data?.livestreamISO || '');
  return Number.isFinite(livestreamMs)
    && livestreamMs >= now.getTime() - 365 * 86400000
    && livestreamMs <= now.getTime() + 365 * 86400000;
}

export function isValidLivestreamData(data, now = new Date()) {
  return isValidLivestreamDate(data, now) || isValidCodesData(data, now);
}

export function parseGunsViews(html) {
  const text = String(html || '').slice(0, 4_000_000);
  if (!text.trim()) return null;
  const patterns = [
    /\\"views\\"\s*:\s*\\?"?([\d,]{1,12})/i,
    /"views"\s*:\s*\\?"?([\d,]{1,12})/i,
    /\\"profileViews\\"\s*:\s*\\?"?([\d,]{1,12})/i,
    /"profileViews"\s*:\s*\\?"?([\d,]{1,12})/i,
    /aria-label="Profile Views"[^>]*>\s*([\d,]{1,12})/i,
    /([\d,]{1,12})\s*(?:<[^>]+>\s*)*Profile\s*Views/i
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match?.[1]) continue;
    const views = Number(match[1].replace(/,/g, ''));
    if (Number.isSafeInteger(views) && views >= 0 && views <= 9_999_999_999) return views;
  }
  return null;
}

export function isValidGunsViews(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 9_999_999_999;
}

export function hasGunsViewsMarkers(html) {
  const dateStart = '/* GUNS_VIEWS_SYNC:START */';
  const dateEnd = '/* GUNS_VIEWS_SYNC:END */';
  if (typeof html !== 'string'
    || !hasMarkerPair(html, '/*GUNS_VIEWS_START*/', '/*GUNS_VIEWS_END*/')
    || !hasMarkerPair(html, '<!--GUNS_VIEWS_TEXT_START-->', '<!--GUNS_VIEWS_TEXT_END-->')
    || !hasMarkerPair(html, dateStart, dateEnd)) return false;
  const countBlocks = html.match(/\/\*GUNS_VIEWS_START\*\/\d{1,10}\/\*GUNS_VIEWS_END\*\//g) || [];
  const textBlocks = html.match(/<!--GUNS_VIEWS_TEXT_START-->[^<]*<!--GUNS_VIEWS_TEXT_END-->/g) || [];
  const syncDates = html.match(/gunsViewsSyncedAt:\s*'[^']*'/g) || [];
  const dateValueIndex = html.indexOf('gunsViewsSyncedAt:');
  const dateStartIndex = html.indexOf(dateStart);
  const dateEndIndex = html.indexOf(dateEnd, dateStartIndex + dateStart.length);
  return countBlocks.length === 1 && textBlocks.length === 1 && syncDates.length === 1
    && dateValueIndex > dateStartIndex && dateValueIndex < dateEndIndex;
}

export function replaceGunsViews(html, views, syncedAt, { force = false } = {}) {
  if (!hasGunsViewsMarkers(html) || !isValidGunsViews(views) || toEventIsoDay(syncedAt) !== syncedAt) {
    return { html, updated: false };
  }
  const previous = Number(/\/\*GUNS_VIEWS_START\*\/(\d{1,10})\/\*GUNS_VIEWS_END\*\//.exec(html)?.[1]);
  if (previous === views && !force) return { html, updated: false };
  const next = html
    .replace(/\/\*GUNS_VIEWS_START\*\/\d{1,10}\/\*GUNS_VIEWS_END\*\//, `/*GUNS_VIEWS_START*/${views}/*GUNS_VIEWS_END*/`)
    .replace(/gunsViewsSyncedAt:\s*'[^']*'/, `gunsViewsSyncedAt: '${syncedAt}'`)
    .replace(/<!--GUNS_VIEWS_TEXT_START-->[^<]*<!--GUNS_VIEWS_TEXT_END-->/, `<!--GUNS_VIEWS_TEXT_START-->${views.toLocaleString('en-US')}<!--GUNS_VIEWS_TEXT_END-->`);
  return { html: next, updated: next !== html };
}

export function isValidEnkaPayload(payload) {
  const info = payload?.playerInfo;
  if (!info || typeof info !== 'object' || Array.isArray(info)) return false;
  const level = Number(info.level);
  const worldLevel = Number(info.worldLevel);
  const achievements = Number(info.finishAchievementNum);
  return Number.isFinite(level) && level >= 1 && level <= 60
    && Number.isFinite(worldLevel) && worldLevel >= 0 && worldLevel <= 9
    && Number.isFinite(achievements) && achievements >= 0 && achievements <= 5000;
}

export function normalizeEnneadCodes(payload, now = new Date()) {
  const active = Array.isArray(payload?.active) ? payload.active : payload?.data?.active;
  if (!Array.isArray(active)) return null;
  const codes = [];
  for (const item of active) {
    const code = String(item?.code || item?.cdkey || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6,24}$/.test(code) || codes.some((entry) => entry.code === code)) continue;
    const rawRewards = item?.rewards;
    const rewards = Array.isArray(rawRewards)
      ? rawRewards.map((reward) => String(reward || '').trim()).filter(Boolean).join(', ')
      : String(rawRewards || '').trim();
    const expiry = timestampToIso(item?.expires_at || item?.expiresAt || item?.expire_time || item?.expiration);
    const expiryMs = Date.parse(expiry || '');
    if (!Number.isFinite(expiryMs) || expiryMs <= now.getTime()) continue;
    codes.push({ code, rewards: rewards.slice(0, 120) || 'In-game rewards', expiry });
    if (codes.length >= 6) break;
  }
  if (!codes.length) {
    return {
      codesHeading: 'Genshin Impact Redemption Codes · Community Mirror',
      codesTotalReward: 'No active community listing',
      codesStatus: 'unverified',
      codesObserved: true,
      codesAiredISO: '',
      codesExpiresISO: '',
      livestreamCodes: []
    };
  }
  const expiries = codes.map((item) => Date.parse(item.expiry)).filter(Number.isFinite);
  const codesExpiresISO = expiries.length ? new Date(Math.min(...expiries)).toISOString().replace('.000Z', 'Z') : '';
  const totalPrimogems = codes.reduce((sum, item) => {
    const match = /(?:([0-9]+)\s*(?:[×x]\s*)?Primogems?|Primogems?\s*[×x]\s*([0-9]+)|[×x]\s*([0-9]+)\s*Primogems?)/i.exec(item.rewards);
    return sum + Number(match?.[1] || match?.[2] || match?.[3] || 0);
  }, 0);
  return {
    codesHeading: 'Genshin Impact Redemption Codes · Community Mirror',
    codesTotalReward: totalPrimogems ? `${totalPrimogems} Primogems` : `${codes.length} Codes`,
    codesStatus: 'active',
    codesAiredISO: '',
    codesExpiresISO,
    livestreamCodes: codes.map(({ code, rewards }) => ({ code, rewards }))
  };
}

// ── Marker replacement helpers ──
function stripTimestamp(block) {
  return block.replace(/^\s*genshinSyncedAt:.*$/m, '').trim();
}

export function hasMarkerPair(html, startMarker, endMarker) {
  if (typeof html !== 'string' || !startMarker || !endMarker) return false;
  const startIdx = html.indexOf(startMarker);
  if (startIdx < 0) return false;
  return html.indexOf(endMarker, startIdx + String(startMarker).length) >= 0;
}

function replaceMarkerBlock(html, startMarker, endMarker, nextBlock, { ignoreTimestamp = false, force = false } = {}) {
  if (!hasMarkerPair(html, startMarker, endMarker)) {
    throw new Error(`Could not locate ${startMarker} ... ${endMarker} in index.html.`);
  }
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker, startIdx + startMarker.length);
  const lineStart = html.lastIndexOf('\n', startIdx) + 1;
  const lineEnd = endIdx + endMarker.length;
  const currentBlock = html.slice(lineStart, lineEnd);

  const same = ignoreTimestamp
    ? stripTimestamp(currentBlock) === stripTimestamp(nextBlock)
    : currentBlock.trim() === nextBlock.trim();

  if (same && !force) return { updated: false, html, block: currentBlock };
  return {
    updated: true,
    html: html.slice(0, lineStart) + nextBlock + html.slice(lineEnd),
    block: nextBlock
  };
}

export function replaceEnkaBlock(html, stats, opts = {}) {
  return replaceMarkerBlock(html, ENKA_START, ENKA_END, buildEnkaBlock(stats), { ignoreTimestamp: true, ...opts });
}
export function replaceShowcaseBlock(html, avatars, opts = {}) {
  return replaceMarkerBlock(html, SHOWCASE_START, SHOWCASE_END, buildShowcaseBlock(avatars), opts);
}
function buildAvatarSignature(av) {
  if (!av) return '';
  const w = String(av.weapon || av.weaponName || '');
  const arts = Array.isArray(av.artifacts)
    ? av.artifacts.map((a) => [a.slot || '', a.set || '', a.mainStat || a.main || '', a.mainVal || '', a.cv || ''].join(':')).join('|')
    : '';
  return w + '##' + arts;
}

function inferArchiveSubtitle(av) {
  const arts = Array.isArray(av && av.artifacts) ? av.artifacts : [];
  const circ = arts.find((a) => /circlet|crown|hat/i.test(String(a.slot || a.name || ''))) || arts[4];
  const ms = circ ? String(circ.mainStat || circ.main || '').trim() : '';
  if (ms) {
    return ms
      .replace(/CRIT DMG/i, 'CD')
      .replace(/CRIT Rate/i, 'CR')
      .replace(/Healing Bonus/i, 'HB')
      .replace(/Elemental Mastery/i, 'EM') + ' Circlet';
  }
  return String((av && av.weapon) || 'Saved Build').split(/[:—-]/)[0].trim();
}

export function archivePreviousBuildsBlock(html, incomingAvatars, opts = {}) {
  if (!html.includes(BUILD_HISTORY_START) || !html.includes(BUILD_HISTORY_END)) {
    return { html, updated: false };
  }
  const sIdx = html.indexOf(SHOWCASE_START);
  const eIdx = html.indexOf(SHOWCASE_END);
  if (sIdx === -1 || eIdx === -1 || eIdx <= sIdx) return { html, updated: false };

  let prevList = [];
  try {
    const rawSlice = html.slice(sIdx + SHOWCASE_START.length, eIdx);
    const m = rawSlice.match(/enkaShowcase\s*:\s*(\[[\s\S]*\])/);
    if (m) prevList = JSON.parse(m[1]);
  } catch {
    return { html, updated: false };
  }

  const hsIdx = html.indexOf(BUILD_HISTORY_START);
  const heIdx = html.indexOf(BUILD_HISTORY_END);
  let history = {};
  try {
    const rawH = html.slice(hsIdx + BUILD_HISTORY_START.length, heIdx);
    const hm = rawH.match(/enkaBuildHistory\s*:\s*(\{[\s\S]*\})/);
    if (hm) history = JSON.parse(hm[1]);
  } catch {
    history = {};
  }

  const prevByName = new Map(prevList.map((a) => [String(a.name || ''), a]));
  const stamp = new Date().toISOString().slice(0, 10);
  let dirty = false;

  for (const cur of (incomingAvatars || [])) {
    const name = String((cur && cur.name) || '');
    const prev = prevByName.get(name);
    if (!name || !prev) continue;
    const prevSig = buildAvatarSignature(prev);
    const curSig = buildAvatarSignature(cur);
    if (!prevSig || !curSig || prevSig === curSig) continue;

    if (!Array.isArray(history[name])) history[name] = [];
    if (history[name].some((e) => e && e.sig === prevSig)) continue;

    const wIcon = String(prev.weaponIcon || prev.weaponIconUrl || 'UI_EquipIcon_Sword_Blunt')
      .replace(/^.*\/ui\//, '')
      .replace(/\.png$/i, '');
    history[name].unshift({
      sig: prevSig,
      label: `${stamp} Build (${inferArchiveSubtitle(prev)})`,
      weaponIcon: wIcon,
      override: {
        weapon: prev.weapon,
        weaponIcon: prev.weaponIcon,
        weaponLevel: prev.weaponLevel,
        weaponRefine: prev.weaponRefine,
        weaponAtk: prev.weaponAtk,
        weaponSub: prev.weaponSub,
        stats: prev.stats,
        cv: prev.cv,
        sets: prev.sets,
        artifacts: prev.artifacts
      }
    });
    history[name] = history[name].slice(0, 6);
    dirty = true;
  }

  if (!dirty && !opts.force) return { html, updated: false };
  const safeHist = JSON.stringify(history, null, 2)
    .split('\n')
    .map((line, i) => (i === 0 ? line : '  ' + line))
    .join('\n');
  const block = [
    `  ${BUILD_HISTORY_START}`,
    `  enkaBuildHistory: ${safeHist},`,
    `  ${BUILD_HISTORY_END}`
  ].join('\n');
  return replaceMarkerBlock(html, BUILD_HISTORY_START, BUILD_HISTORY_END, block, opts);
}

export function replaceAkashaBlock(html, rankings, opts = {}) {
  return replaceMarkerBlock(html, AKASHA_START, AKASHA_END, buildAkashaBlock(rankings), opts);
}
export function replaceBannerBlock(html, data, opts = {}) {
  return replaceMarkerBlock(html, BANNER_START, BANNER_END, buildBannerBlock(data), opts);
}
export function replaceMaintenanceBlock(html, data, opts = {}) {
  return replaceMarkerBlock(html, MAINT_START, MAINT_END, buildMaintenanceBlock(data), opts);
}
export function replaceLivestreamBlock(html, data, opts = {}) {
  return replaceMarkerBlock(html, LIVESTREAM_START, LIVESTREAM_END, buildLivestreamBlock(data), opts);
}
function toEventIsoDay(value) {
  if (typeof value === 'number' || (typeof value === 'string' && /^[0-9]+([.][0-9]+)?$/.test(value.trim()))) {
    const numeric = Number(value);
    const ms = Math.abs(numeric) < 100_000_000_000 ? numeric * 1000 : numeric;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
  }
  const text = String(value || '').trim();
  const dayMatch = /^([0-9]{4})-([0-9]{2})-([0-9]{2})/.exec(text);
  if (dayMatch) {
    const year = Number(dayMatch[1]);
    const month = Number(dayMatch[2]) - 1;
    const day = Number(dayMatch[3]);
    const date = new Date(Date.UTC(year, month, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day
      ? `${dayMatch[1]}-${dayMatch[2]}-${dayMatch[3]}`
      : '';
  }
  const timestamp = Date.parse(text);
  return Number.isNaN(timestamp) ? '' : new Date(timestamp).toISOString().slice(0, 10);
}

function eventKey(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function mergeEventRecord(events, incoming) {
  const key = eventKey(incoming.name);
  if (!key) return;
  const idx = events.findIndex((event) => {
    const existingKey = eventKey(event.name);
    const shorterLength = Math.min(existingKey.length, key.length);
    return existingKey === key || (shorterLength >= 16
      && (existingKey.includes(key.slice(0, 16)) || key.includes(existingKey.slice(0, 16))));
  });
  if (idx < 0) {
    events.push(incoming);
    return;
  }
  const existing = events[idx];
  if (existing.start !== incoming.start || existing.end !== incoming.end) {
    events[idx] = { ...existing, ...incoming, name: existing.name || incoming.name };
  }
}

function classifyEvent(name) {
  if (/event wish|epitome invocation|chronicled wish|banner/i.test(name)) return 'wish';
  if (/spiral abyss|imaginarium theater|stygian onslaught/i.test(name)) return 'endgame';
  if (/maintenance|update/i.test(name)) return 'system';
  if (/flagship|festival/i.test(name)) return 'flagship';
  return 'event';
}

function rewardLabel(item, fallback) {
  const reward = item?.special_reward;
  const amount = Number(reward?.amount);
  const name = String(reward?.name || '');
  if (Number.isFinite(amount) && amount > 0 && /primogem/i.test(name)) return `${amount} Primo`;
  if (Number.isFinite(amount) && amount > 0 && name) return `${amount} ${name}`;
  return fallback;
}

export function normalizeHoyolabEvents(payload, existingEvents = []) {
  const base = Array.isArray(existingEvents) ? existingEvents.map((event) => ({ ...event })) : [];
  if (payload?.retcode !== undefined && Number(payload.retcode) !== 0) return base;
  const rawLists = payload?.data?.list;
  if (!Array.isArray(rawLists)) return base;
  for (const group of rawLists) {
    if (!Array.isArray(group?.list)) continue;
    for (const item of group.list) {
      if (Number(item?.type) !== 1) continue;
      const title = stripTags(item.title || item.subtitle || '').replace(/\s+/g, ' ').trim();
      if (title.length < 4 || /survey|check-in|top-up|feedback|issue|known|hoyolab|privacy|update details|version highlights/i.test(title)) continue;
      const start = toEventIsoDay(item.start_time);
      const end = toEventIsoDay(item.end_time);
      if (!start || !end || end < start) continue;
      const spanDays = (Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000;
      if (spanDays > 60) continue;
      const category = classifyEvent(title);
      mergeEventRecord(base, {
        name: title.slice(0, 68),
        start,
        end,
        category,
        reward: category === 'wish' ? '5★ Wishes' : (category === 'system' ? '300 Primogems' : 'In-Game Rewards'),
        primos: category === 'system' ? 300 : 0,
        desc: 'Auto-synced from official HoYoLAB Global in-game announcements (' + start + ' to ' + end + ').'
      });
    }
  }
  return base.sort((a, b) => String(a.start).localeCompare(String(b.start))).slice(-18);
}

export function normalizeEnneadEvents(payload, existingEvents = []) {
  const base = Array.isArray(existingEvents) ? existingEvents.map((event) => ({ ...event })) : [];
  if (!Array.isArray(payload?.events)) return base;
  for (const item of payload.events) {
    const title = stripTags(item?.name || item?.title || '').replace(/\s+/g, ' ').trim();
    const start = toEventIsoDay(item?.start_time ?? item?.startTime ?? item?.start);
    const end = toEventIsoDay(item?.end_time ?? item?.endTime ?? item?.end);
    if (title.length < 4 || !start || !end || end < start) continue;
    const spanDays = (Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000;
    if (spanDays > 90) continue;
    const category = classifyEvent(`${title} ${item?.type_name || ''}`);
    const desc = stripTags(item?.description || '').replace(/\s+/g, ' ').slice(0, 240);
    mergeEventRecord(base, {
      name: title.slice(0, 68),
      start,
      end,
      category,
      reward: rewardLabel(item, category === 'wish' ? '5★ Wishes' : 'In-Game Rewards'),
      primos: Number(item?.special_reward?.amount) || 0,
      desc: desc || `Calendar entry synchronized from the Ennead Genshin calendar (${start} to ${end}).`
    });
  }
  return base.sort((a, b) => String(a.start).localeCompare(String(b.start))).slice(-18);
}

export function hasValidHoyolabEvents(payload) {
  return normalizeHoyolabEvents(payload, []).length > 0;
}

export function hasValidEnneadCalendar(payload) {
  return Array.isArray(payload?.events) && normalizeEnneadEvents(payload, []).length > 0;
}

export function replaceEventsBlock(html, events, { now = new Date(), source = 'HoYoLAB Global Announcements', force = false } = {}) {
  if (!hasMarkerPair(html, EVENTS_START, EVENTS_END) || !Array.isArray(events) || !events.length) {
    return { updated: false, html };
  }
  const s = html.indexOf(EVENTS_START);
  const e = html.indexOf(EVENTS_END, s + EVENTS_START.length);
  const cur = html.slice(s, e + EVENTS_END.length);
  const stripTs = (t) => t.replace(/eventsSyncedAt:\s*"[^"]*"/, 'eventsSyncedAt: ""');
  const safeEventsJson = JSON.stringify(events, null, 2)
    .replace(/<\//g, '<\\/')
    .replace(/<!--/g, '<\\!--')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const next = [
    EVENTS_START,
    `  eventsSyncedAt: ${safeJsString(now.toISOString().replace(/\.\d{3}Z$/, 'Z'))},`,
    `  eventsSource: ${safeJsString(source)},`,
    `  versionEvents: ${safeEventsJson.split('\n').map((l, i) => (i === 0 ? l : '  ' + l)).join('\n')},`,
    `  ${EVENTS_END}`
  ].join('\n');
  if (!force && stripTs(cur) === stripTs(next)) return { updated: false, html };
  return { updated: true, html: html.slice(0, s) + next + html.slice(e + EVENTS_END.length) };
}

export function replaceCodesBlock(html, data, opts = {}) {
  return replaceMarkerBlock(html, CODES_START, CODES_END, buildCodesBlock(data), opts);
}

// ── 5. Strict-layout SVG generators for GitHub Profile README (.github/assets/*.svg) ──
// Contract: never place two independent <text x="..."> adjacent on the same row
// assuming fixed glyph widths. Always use single <text> + <tspan dx="...">,
// explicit left/right text-anchor with generous buffer, clipPaths, and clipText().

const FONT_SERIF = "Georgia, 'Times New Roman', serif";
const FONT_SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

// Official Genshin Impact elemental paths (MIT-licensed via frzyc/genshin-optimizer, viewBox 0 0 24 24)
export const ELEMENT_SVG_PATHS = {"Pyro":"M 12.195312 24 C 9.550781 21.480469 6.230469 20.144531 3.347656 18.039062 C 0.824219 16.152344 2.886719 12.816406 4.351562 10.902344 C 5.472656 9.550781 6.480469 8.105469 7.355469 6.578125 C 7.34375 9.324219 10.03125 10.269531 12.125 11.222656 C 8.175781 10.992188 4.8125 15.601562 7.960938 18.71875 C 4.753906 17.394531 3.335938 14.511719 5.734375 11.570312 C 4.5 12.035156 3.613281 13.132812 3.421875 14.4375 C 3.230469 15.746094 3.765625 17.050781 4.816406 17.847656 C 7.101562 19.390625 9.730469 20.390625 11.9375 22.066406 C 12.03125 22.132812 12.152344 22.144531 12.257812 22.101562 C 14.382812 20.570312 16.730469 19.398438 18.980469 18.074219 C 21.8125 16.554688 21.5 13.320312 18.714844 11.929688 C 21.210938 16.765625 16.636719 20.402344 12.027344 20.066406 C 7.015625 19.699219 6.75 14.625 10.957031 15.429688 C 10.046875 15.9375 9.570312 16.980469 9.785156 18 C 10.6875 20.5625 14.851562 19.667969 16.316406 18.054688 C 18.195312 16.292969 16.878906 12.855469 14.640625 11.882812 C 12.082031 10.683594 7.023438 9.265625 8.984375 5.476562 C 10.175781 3.617188 11.570312 2.375 11.789062 0 C 12.53125 0.996094 14.261719 2.945312 13.914062 4.203125 C 13.503906 5.4375 12.054688 5.886719 11.605469 7.136719 C 11.3125 7.679688 11.253906 8.320312 11.4375 8.90625 C 11.625 9.496094 12.042969 9.984375 12.59375 10.261719 C 10.851562 8.394531 12.75 6.132812 14.566406 5.152344 C 13.460938 7.636719 14.277344 10.554688 16.515625 12.105469 C 15.269531 9.363281 14.203125 9.292969 16.292969 6.261719 C 16.699219 8.171875 17.804688 9.863281 19.390625 11.003906 C 22.917969 14.101562 22.648438 17.398438 18.5 19.691406 C 16.214844 20.839844 14.09375 22.289062 12.191406 24 Z M 13.121094 18 C 19.621094 15.558594 11.484375 9.144531 9.070312 14.558594 C 11.496094 13.171875 14.824219 15.292969 13.121094 18 Z M 13.121094 18 ","Hydro":"M 5.011719 20.992188 L 5.445312 21.214844 C 7.488281 22.324219 9.785156 22.894531 12.113281 22.863281 C 15.457031 22.804688 18.199219 20.191406 18.414062 16.851562 C 18.632812 13.511719 16.257812 10.566406 12.949219 10.070312 C 11.976562 9.914062 10.984375 9.992188 10.050781 10.296875 C 9.242188 10.589844 8.34375 10.195312 8.015625 9.398438 C 7.6875 8.601562 8.042969 7.691406 8.820312 7.328125 C 9.625 6.96875 10.484375 6.753906 11.359375 6.699219 C 15.265625 6.414062 18.855469 8.863281 20.015625 12.605469 C 21.132812 16.507812 19.324219 20.65625 15.699219 22.488281 C 22.929688 19.84375 23.796875 9.101562 17.089844 5.316406 C 15.34375 4.1875 13.269531 3.6875 11.199219 3.894531 C 8.800781 4.074219 6.5625 5.164062 4.941406 6.9375 C 4.691406 7.226562 4.453125 7.523438 4.230469 7.835938 C 3.871094 8.339844 3.238281 8.566406 2.640625 8.414062 C 2.015625 8.34375 1.492188 7.917969 1.300781 7.320312 C 1.195312 6.921875 1.257812 6.5 1.472656 6.148438 C 2.070312 5.03125 2.859375 4.03125 3.808594 3.195312 C 5.675781 1.507812 8.019531 0.4375 10.519531 0.140625 C 15.230469 -0.460938 19.847656 1.804688 22.257812 5.898438 C 26.859375 12.925781 21.808594 23.019531 13.527344 23.847656 C 11.652344 24.105469 9.746094 23.902344 7.96875 23.261719 C 6.792969 22.792969 5.769531 22.007812 5.011719 20.992188 Z M 14.46875 20.789062 C 13.28125 21.667969 11.671875 21.714844 10.4375 20.898438 C 9.628906 20.445312 9.125 19.589844 9.125 18.660156 C 9.121094 17.734375 9.621094 16.875 10.425781 16.417969 C 10.851562 16.132812 11.386719 16.066406 11.871094 16.234375 C 12.355469 16.40625 12.730469 16.792969 12.882812 17.285156 C 14.203125 20.816406 17.402344 17.535156 15.324219 15.148438 C 14.460938 13.984375 13.046875 13.363281 11.605469 13.519531 C 9.996094 13.636719 8.59375 14.648438 7.976562 16.136719 C 7.359375 17.621094 7.632812 19.332031 8.683594 20.550781 C 9.734375 21.773438 11.386719 22.292969 12.949219 21.902344 C 14.050781 21.636719 14.996094 20.921875 15.554688 19.929688 C 15.195312 20.214844 14.851562 20.53125 14.46875 20.789062 Z M 3.789062 16.320312 C 3.160156 16.320312 2.652344 16.832031 2.652344 17.457031 C 2.652344 18.085938 3.160156 18.59375 3.789062 18.59375 C 4.417969 18.59375 4.925781 18.085938 4.925781 17.457031 C 4.925781 16.832031 4.417969 16.320312 3.789062 16.320312 Z M 1.644531 10.515625 C 0.738281 10.511719 0 11.246094 0 12.15625 C 0 13.0625 0.734375 13.796875 1.644531 13.796875 C 2.550781 13.796875 3.285156 13.0625 3.285156 12.152344 C 3.285156 11.25 2.550781 10.515625 1.644531 10.515625 Z M 1.644531 10.515625 ","Anemo":"M 0.34375 8.410156 C 1.652344 10.464844 3.449219 12.652344 6.105469 12.582031 C 7.863281 12.464844 10.175781 12.964844 10.699219 14.914062 C 11.234375 16.394531 9.285156 18.308594 8.105469 16.835938 C 7.921875 16.519531 8.035156 16.324219 8.402344 16.28125 C 10.117188 16.316406 10.710938 14.359375 9.085938 13.683594 C 7.695312 13.515625 6.433594 14.589844 5.09375 14.898438 C 1.359375 15.976562 -0.898438 11.535156 0.34375 8.410156 Z M 17.335938 12.574219 C 15.523438 12.449219 13.136719 13.539062 13.261719 15.632812 C 13.253906 16.121094 13.457031 16.585938 13.816406 16.910156 C 14.179688 17.238281 14.667969 17.386719 15.148438 17.324219 C 15.691406 17.34375 16.390625 16.386719 15.652344 16.273438 C 12.875 16.273438 13.902344 12.671875 16.246094 13.871094 C 17.472656 14.578125 18.851562 14.980469 20.261719 15.050781 C 23.347656 14.746094 24.671875 11.105469 23.671875 8.433594 C 22.179688 10.667969 20.316406 12.886719 17.335938 12.574219 Z M 13.1875 11.25 C 14.527344 10.964844 15.816406 10.46875 17.003906 9.773438 C 18.839844 8.738281 19.882812 6.703125 19.644531 4.605469 C 19.410156 2.507812 17.941406 0.753906 15.917969 0.152344 C 17.851562 4.023438 16.695312 8.722656 13.1875 11.25 Z M 10.882812 11.226562 C 7.308594 8.742188 6.125 3.992188 8.117188 0.121094 C 6.261719 0.667969 4.859375 2.1875 4.457031 4.078125 C 4.054688 5.96875 4.722656 7.929688 6.191406 9.183594 C 7.589844 10.171875 9.160156 10.890625 10.820312 11.300781 Z M 20.042969 11.074219 C 18.082031 12.195312 15.59375 11.695312 13.78125 13.160156 C 12.90625 13.640625 12.371094 14.570312 12.394531 15.566406 C 12.421875 16.566406 13.003906 17.46875 13.902344 17.902344 C 14.304688 18.074219 14.695312 18.257812 15.085938 17.929688 C 15.464844 17.640625 15.769531 17.648438 16.316406 17.90625 C 14.425781 19.523438 12.949219 21.570312 12.011719 23.875 C 11.058594 21.574219 9.578125 19.535156 7.6875 17.914062 C 8.054688 17.636719 8.5625 17.636719 8.929688 17.914062 C 9.960938 18.507812 11.40625 17.230469 11.597656 16.199219 C 12.019531 14.179688 9.992188 12.589844 8.199219 12.207031 C 7.320312 12 6.421875 11.894531 5.542969 11.691406 C 1.484375 10.863281 0.875 6.753906 2.859375 3.609375 C 4.007812 12.007812 9.71875 9.703125 12 14.339844 C 14.265625 9.761719 20.019531 11.972656 21.164062 3.609375 C 22.554688 6.035156 22.972656 9.644531 20.042969 11.074219 Z M 12.976562 19.972656 L 12 19.320312 L 11.019531 19.980469 L 12.015625 21.648438 Z M 12 17.378906 C 11.6875 18.128906 11.0625 18.699219 10.285156 18.9375 C 10.894531 19.140625 11.5625 18.957031 11.984375 18.472656 C 12.714844 19.035156 13.347656 19.1875 13.777344 18.910156 C 12.980469 18.699219 12.324219 18.136719 12 17.378906 Z M 12 17.378906 ","Electro":"M 7.765625 23.171875 C 9.53125 23.296875 11.304688 23.019531 12.953125 22.371094 C 12.546875 22.246094 12.164062 22.140625 11.792969 22.007812 C 11.421875 21.882812 11.054688 21.738281 10.691406 21.578125 C 8.925781 20.898438 7.53125 19.5 6.851562 17.734375 C 6.5 16.734375 6.425781 15.65625 6.632812 14.613281 C 6.835938 14.851562 7.015625 15.089844 7.21875 15.300781 C 7.652344 15.785156 8.316406 15.992188 8.949219 15.847656 C 10.109375 15.636719 10.996094 14.695312 11.140625 13.527344 C 11.328125 12.414062 11.050781 11.273438 10.375 10.367188 C 9.703125 9.460938 8.691406 8.867188 7.570312 8.726562 C 5.078125 8.441406 2.746094 10.003906 2.054688 12.414062 C 1.675781 13.628906 1.484375 14.890625 1.496094 16.164062 C 1.488281 16.691406 1.496094 17.222656 1.496094 17.707031 C 0.425781 15.746094 -0.0859375 13.53125 0.015625 11.300781 C 0.21875 7.871094 1.894531 4.695312 4.609375 2.59375 C 4.164062 3.402344 3.71875 4.164062 3.320312 4.949219 C 2.898438 5.753906 2.65625 6.644531 2.613281 7.554688 C 2.96875 7.222656 3.273438 6.9375 3.585938 6.65625 C 4.617188 5.675781 5.890625 4.988281 7.277344 4.667969 C 9.152344 4.269531 11.101562 4.769531 12.550781 6.019531 L 11.792969 6.175781 C 11.164062 6.292969 10.625 6.691406 10.332031 7.257812 C 10.035156 7.824219 10.019531 8.496094 10.28125 9.078125 C 10.726562 10.355469 11.878906 11.253906 13.230469 11.375 C 14.480469 11.519531 15.734375 11.125 16.675781 10.285156 C 17.617188 9.445312 18.15625 8.246094 18.152344 6.984375 C 18.171875 5.347656 17.484375 3.78125 16.269531 2.6875 C 15.164062 1.640625 13.886719 0.789062 12.492188 0.175781 C 12.402344 0.132812 12.3125 0.0859375 12.183594 0.0195312 C 18.074219 0.0390625 23.082031 4.335938 23.996094 10.160156 C 23.511719 9.390625 23.0625 8.617188 22.5625 7.882812 C 22.066406 7.136719 21.417969 6.5 20.660156 6.019531 C 20.796875 6.65625 20.957031 7.253906 21.050781 7.867188 C 21.472656 9.894531 20.976562 12.007812 19.691406 13.632812 C 18.996094 14.429688 18.101562 15.03125 17.101562 15.378906 C 17.078125 15.382812 17.046875 15.382812 17.019531 15.378906 C 17.128906 15.035156 17.25 14.707031 17.335938 14.371094 C 17.558594 13.542969 17.1875 12.667969 16.4375 12.253906 C 15.523438 11.65625 14.351562 11.625 13.410156 12.171875 C 11.53125 13.089844 10.660156 15.289062 11.410156 17.246094 C 11.996094 19.039062 13.601562 20.308594 15.484375 20.46875 C 16.945312 20.601562 18.410156 20.300781 19.703125 19.609375 C 20.5 19.242188 21.246094 18.753906 22.007812 18.308594 C 22.105469 18.253906 22.191406 18.1875 22.316406 18.105469 C 19.371094 23.140625 13.203125 25.289062 7.765625 23.171875 Z M 7.765625 23.171875 ","Dendro":"M 12 1.730469 L 10.679688 3.820312 C 10.25 4.5 10.316406 5.382812 10.839844 5.992188 L 12 7.34375 L 13.160156 5.992188 C 13.683594 5.382812 13.75 4.5 13.320312 3.820312 Z M 1.878906 5.910156 L 2.242188 7.191406 C 2.433594 7.859375 3.082031 8.285156 3.769531 8.191406 L 4.773438 8.050781 L 4.652344 7.089844 C 4.570312 6.46875 4.054688 6 3.433594 5.972656 Z M 22.121094 5.910156 L 20.566406 5.972656 C 19.941406 6 19.425781 6.46875 19.347656 7.089844 L 19.226562 8.050781 L 20.230469 8.191406 C 20.917969 8.285156 21.566406 7.859375 21.757812 7.191406 Z M 8.453125 6.414062 C 6.515625 6.414062 3.421875 8.128906 3.421875 12.027344 C 3.421875 12.417969 3.453125 12.808594 3.515625 13.195312 L 2.9375 12.78125 C 2.613281 12.542969 2.175781 12.542969 1.851562 12.78125 L 1.050781 13.371094 L 1.816406 13.871094 C 2.15625 14.101562 2.613281 14.070312 2.921875 13.800781 L 3.527344 13.277344 C 4.058594 16.273438 6.449219 17.589844 7.808594 18.242188 C 9.34375 18.976562 12 20.492188 12 22.273438 C 12 20.492188 14.65625 18.976562 16.191406 18.242188 C 17.550781 17.589844 19.9375 16.277344 20.472656 13.285156 L 21.070312 13.804688 C 21.382812 14.078125 21.839844 14.105469 22.183594 13.875 L 22.945312 13.371094 L 22.140625 12.78125 C 21.816406 12.542969 21.378906 12.542969 21.054688 12.78125 L 20.484375 13.199219 L 20.425781 13.238281 L 20.484375 13.195312 C 20.546875 12.808594 20.578125 12.421875 20.578125 12.03125 C 20.578125 8.132812 17.484375 6.417969 15.546875 6.417969 C 14.085938 6.417969 13.027344 7.289062 12.597656 7.722656 C 12.464844 7.851562 12.445312 8.054688 12.546875 8.207031 L 12.855469 8.683594 C 12.890625 8.734375 12.945312 8.765625 13.003906 8.769531 C 13.0625 8.773438 13.121094 8.746094 13.160156 8.699219 C 13.5625 8.191406 14.777344 7.007812 16.894531 7.796875 C 18.472656 8.386719 19.464844 9.859375 19.464844 11.613281 C 19.464844 13.371094 18.382812 15.925781 15.539062 16.980469 C 12.695312 18.03125 12 19.734375 12 19.734375 C 12 19.734375 11.304688 18.03125 8.460938 16.980469 C 5.617188 15.925781 4.535156 13.371094 4.535156 11.613281 C 4.535156 9.859375 5.523438 8.386719 7.105469 7.792969 C 9.222656 7.003906 10.4375 8.1875 10.839844 8.695312 C 10.878906 8.742188 10.9375 8.769531 10.996094 8.765625 C 11.054688 8.765625 11.109375 8.730469 11.144531 8.683594 L 11.453125 8.203125 C 11.554688 8.050781 11.535156 7.847656 11.402344 7.71875 C 10.976562 7.289062 9.917969 6.414062 8.453125 6.414062 Z M 15.367188 9.179688 C 14.851562 9.242188 14.253906 9.519531 13.601562 10.195312 C 13.601562 10.195312 15.128906 9.6875 15.675781 10.957031 C 16.226562 12.230469 15.664062 13.644531 13.246094 15.769531 C 13.246094 15.769531 14.730469 15.078125 15.972656 14.023438 C 16.351562 13.71875 16.835938 13.746094 17.320312 13.808594 C 17.804688 13.871094 18.160156 14.238281 18.160156 14.238281 C 17.816406 13.535156 17.21875 13.324219 16.738281 13.285156 C 17.503906 12.421875 17.953125 11.40625 17.457031 10.355469 C 17.28125 9.96875 16.984375 9.648438 16.617188 9.4375 C 16.3125 9.265625 15.882812 9.117188 15.367188 9.179688 Z M 8.628906 9.183594 C 8.113281 9.121094 7.683594 9.269531 7.378906 9.441406 C 7.011719 9.652344 6.71875 9.972656 6.539062 10.359375 C 6.042969 11.410156 6.492188 12.425781 7.257812 13.289062 C 6.777344 13.328125 6.179688 13.535156 5.835938 14.238281 C 5.835938 14.238281 6.191406 13.875 6.675781 13.8125 C 7.160156 13.746094 7.644531 13.722656 8.023438 14.027344 C 9.269531 15.078125 10.753906 15.769531 10.753906 15.769531 C 8.335938 13.644531 7.773438 12.230469 8.324219 10.957031 C 8.871094 9.6875 10.394531 10.199219 10.394531 10.199219 C 9.742188 9.523438 9.144531 9.246094 8.628906 9.183594 Z M 8.628906 9.183594 ","Cryo":"M 2.007812 6.246094 C 2.007812 6.246094 4.292969 9.765625 5.167969 11.667969 C 5.257812 11.328125 5.328125 10.984375 5.378906 10.636719 C 7.332031 10.394531 9.3125 10.695312 11.101562 11.503906 C 9.503906 10.355469 8.257812 8.785156 7.492188 6.972656 C 7.765625 6.753906 8.03125 6.519531 8.28125 6.273438 C 6.195312 6.464844 2.007812 6.246094 2.007812 6.246094 Z M 9.300781 10.457031 C 8.039062 9.925781 6.699219 9.605469 5.335938 9.511719 C 5.292969 8.984375 5.183594 8.464844 5.003906 7.96875 C 5.523438 7.875 6.027344 7.714844 6.507812 7.488281 C 7.265625 8.628906 8.210938 9.628906 9.300781 10.457031 Z M 2.007812 17.753906 C 2.007812 17.753906 4.292969 14.234375 5.167969 12.332031 C 5.257812 12.671875 5.328125 13.015625 5.378906 13.363281 C 7.332031 13.605469 9.3125 13.304688 11.101562 12.496094 C 9.503906 13.644531 8.257812 15.214844 7.492188 17.027344 C 7.765625 17.246094 8.03125 17.480469 8.28125 17.726562 C 6.195312 17.535156 2.007812 17.753906 2.007812 17.753906 Z M 9.300781 13.542969 C 8.039062 14.074219 6.699219 14.394531 5.335938 14.488281 C 5.292969 15.015625 5.183594 15.535156 5.003906 16.03125 C 5.523438 16.125 6.027344 16.285156 6.507812 16.511719 C 7.265625 15.371094 8.210938 14.371094 9.300781 13.542969 Z M 12 23.574219 C 12 23.574219 10.097656 19.839844 8.886719 18.128906 C 9.226562 18.222656 9.5625 18.332031 9.890625 18.460938 C 11.074219 16.890625 11.804688 15.027344 12 13.074219 C 12.195312 15.027344 12.925781 16.894531 14.109375 18.460938 C 14.4375 18.332031 14.765625 18.222656 15.101562 18.128906 C 13.898438 19.839844 12 23.574219 12 23.574219 Z M 12 15.152344 C 11.835938 16.511719 11.441406 17.835938 10.84375 19.066406 C 11.277344 19.367188 11.667969 19.722656 12.007812 20.128906 C 12.347656 19.722656 12.742188 19.367188 13.175781 19.066406 C 12.570312 17.835938 12.171875 16.511719 12 15.152344 Z M 21.992188 17.753906 C 21.992188 17.753906 19.707031 14.234375 18.832031 12.332031 C 18.742188 12.671875 18.671875 13.015625 18.621094 13.363281 C 16.671875 13.605469 14.691406 13.304688 12.898438 12.496094 C 14.496094 13.644531 15.746094 15.214844 16.511719 17.027344 C 16.234375 17.246094 15.972656 17.476562 15.722656 17.726562 C 17.808594 17.535156 21.992188 17.753906 21.992188 17.753906 Z M 14.699219 13.542969 C 15.960938 14.074219 17.300781 14.394531 18.664062 14.488281 C 18.707031 15.015625 18.816406 15.535156 18.996094 16.03125 C 18.476562 16.125 17.96875 16.285156 17.492188 16.511719 C 16.730469 15.375 15.789062 14.371094 14.699219 13.542969 Z M 21.992188 6.246094 C 21.992188 6.246094 19.707031 9.765625 18.832031 11.667969 C 18.742188 11.328125 18.671875 10.984375 18.621094 10.636719 C 16.671875 10.394531 14.691406 10.695312 12.898438 11.503906 C 14.496094 10.355469 15.746094 8.785156 16.511719 6.972656 C 16.234375 6.753906 15.972656 6.523438 15.722656 6.273438 C 17.808594 6.464844 21.992188 6.246094 21.992188 6.246094 Z M 14.699219 10.457031 C 15.960938 9.925781 17.300781 9.605469 18.664062 9.511719 C 18.707031 8.984375 18.816406 8.464844 18.996094 7.96875 C 18.476562 7.875 17.96875 7.714844 17.492188 7.488281 C 16.730469 8.625 15.789062 9.628906 14.699219 10.457031 Z M 12 0.425781 C 12 0.425781 10.097656 4.160156 8.886719 5.871094 C 9.226562 5.777344 9.5625 5.667969 9.890625 5.539062 C 11.074219 7.109375 11.804688 8.972656 12 10.925781 C 12.195312 8.972656 12.925781 7.105469 14.109375 5.539062 C 14.4375 5.667969 14.765625 5.777344 15.101562 5.871094 C 13.898438 4.160156 12 0.425781 12 0.425781 Z M 12 8.847656 C 11.835938 7.488281 11.441406 6.164062 10.84375 4.933594 C 11.277344 4.632812 11.667969 4.277344 12.007812 3.871094 C 12.347656 4.277344 12.742188 4.632812 13.175781 4.933594 C 12.570312 6.164062 12.171875 7.488281 12 8.847656 Z M 13.890625 13.738281 L 13.773438 15.089844 L 12.542969 14.515625 L 11.449219 14.515625 L 10.222656 15.089844 L 10.109375 13.738281 L 9.5625 12.785156 L 8.449219 12.007812 L 9.5625 11.230469 L 10.109375 10.28125 L 10.226562 8.929688 L 11.457031 9.503906 L 12.554688 9.503906 L 13.785156 8.929688 L 13.902344 10.28125 L 14.449219 11.226562 L 15.5625 12.003906 L 14.449219 12.78125 Z M 13.890625 13.738281 ","Geo":"M 12.203125 10.300781 C 11.347656 11.222656 10.570312 12.085938 9.769531 12.9375 C 9.621094 13.054688 9.578125 13.257812 9.664062 13.425781 C 10.183594 14.585938 10.984375 15.597656 11.988281 16.375 C 12.078125 16.414062 12.183594 16.40625 12.269531 16.359375 C 12.933594 15.917969 13.613281 15.5 14.242188 15.007812 C 15.566406 13.980469 16.796875 12.839844 17.914062 11.589844 C 18.222656 12.21875 18.566406 12.789062 18.800781 13.414062 C 19.144531 14.328125 19.410156 15.277344 19.71875 16.210938 C 19.773438 16.378906 19.734375 16.566406 19.613281 16.699219 C 18.730469 17.941406 17.710938 19.082031 16.582031 20.101562 C 15.140625 21.398438 13.644531 22.625 12.167969 23.875 C 12.109375 23.921875 12.046875 23.960938 11.984375 24 C 11.125 23.296875 10.234375 22.597656 9.378906 21.871094 C 7.644531 20.398438 6.015625 18.808594 4.496094 17.113281 C 3.132812 15.617188 1.929688 13.984375 0.90625 12.234375 C 0.808594 12.089844 0.808594 11.902344 0.90625 11.757812 C 1.5625 10.671875 2.335938 9.660156 3.214844 8.742188 C 5.21875 13.980469 8.222656 18.777344 12.054688 22.871094 C 14.332031 20.648438 16.078125 17.945312 17.164062 14.957031 L 17.101562 14.902344 L 12.074219 19.125 C 12.007812 19.070312 11.9375 19.023438 11.875 18.953125 C 10.117188 17.273438 8.636719 15.328125 7.484375 13.1875 C 7.410156 13.097656 7.378906 12.980469 7.394531 12.863281 C 7.410156 12.75 7.472656 12.644531 7.570312 12.578125 C 8.425781 11.820312 9.28125 11.050781 10.140625 10.304688 C 10.527344 9.972656 10.953125 9.679688 11.402344 9.335938 Z M 12.59375 14.664062 C 13.046875 14.320312 13.46875 14.027344 13.855469 13.695312 C 14.722656 12.949219 15.570312 12.179688 16.429688 11.421875 C 16.523438 11.355469 16.582031 11.25 16.597656 11.136719 C 16.617188 11.019531 16.585938 10.902344 16.515625 10.8125 C 15.363281 8.667969 13.882812 6.71875 12.125 5.035156 C 12.066406 4.976562 11.996094 4.929688 11.929688 4.863281 L 6.898438 9.097656 L 6.832031 9.042969 C 7.921875 6.054688 9.667969 3.351562 11.949219 1.128906 C 15.78125 5.222656 18.785156 10.019531 20.789062 15.257812 C 21.664062 14.339844 22.4375 13.328125 23.09375 12.242188 C 23.191406 12.101562 23.191406 11.910156 23.09375 11.765625 C 22.070312 10.015625 20.863281 8.378906 19.492188 6.886719 C 17.980469 5.191406 16.351562 3.601562 14.621094 2.128906 C 13.765625 1.402344 12.882812 0.703125 12.015625 0 C 11.929688 0.0546875 11.875 0.0859375 11.832031 0.121094 C 10.359375 1.375 8.859375 2.601562 7.421875 3.894531 C 6.289062 4.914062 5.273438 6.058594 4.386719 7.300781 C 4.269531 7.433594 4.226562 7.617188 4.28125 7.789062 C 4.589844 8.722656 4.855469 9.675781 5.199219 10.585938 C 5.433594 11.207031 5.777344 11.789062 6.085938 12.410156 C 7.203125 11.164062 8.433594 10.019531 9.757812 8.992188 C 10.386719 8.503906 11.066406 8.082031 11.730469 7.640625 C 11.816406 7.59375 11.921875 7.585938 12.011719 7.625 C 13.015625 8.402344 13.816406 9.414062 14.335938 10.574219 C 14.421875 10.742188 14.378906 10.945312 14.230469 11.0625 C 13.429688 11.921875 12.644531 12.777344 11.796875 13.699219 Z M 12.59375 14.664062 "};

function svgElemIcon(element, x, y, size, color) {
  const d = ELEMENT_SVG_PATHS[element];
  if (!d) return '';
  const s = +(size / 24).toFixed(4);
  return '<g transform="translate(' + x + ',' + y + ') scale(' + s + ')"><path d="' + d + '" fill="' + color + '"/></g>';
}

function genshinCorners(w, h, color = '#d3bc8e', inset = 9) {
  const x2 = w - inset;
  const y2 = h - inset;
  const L = 12;
  return [
    '<path d="M' + inset + ',' + (inset + L) + ' L' + inset + ',' + inset + ' L' + (inset + L) + ',' + inset + '" fill="none" stroke="' + color + '" stroke-width="1.2" stroke-opacity="0.78"/>',
    '<path d="M' + (x2 - L) + ',' + inset + ' L' + x2 + ',' + inset + ' L' + x2 + ',' + (inset + L) + '" fill="none" stroke="' + color + '" stroke-width="1.2" stroke-opacity="0.78"/>',
    '<path d="M' + inset + ',' + (y2 - L) + ' L' + inset + ',' + y2 + ' L' + (inset + L) + ',' + y2 + '" fill="none" stroke="' + color + '" stroke-width="1.2" stroke-opacity="0.78"/>',
    '<path d="M' + (x2 - L) + ',' + y2 + ' L' + x2 + ',' + y2 + ' L' + x2 + ',' + (y2 - L) + '" fill="none" stroke="' + color + '" stroke-width="1.2" stroke-opacity="0.78"/>'
  ].join('\n  ');
}

export function buildTravelerStatsSvg(stats) {
  const nick = escapeXml(clipText(stats.genshinNickname || 'Traveler', 22));
  const sig = stats.genshinSignature ? escapeXml(clipText(`"${stats.genshinSignature}"`, 44)) : '';
  const region = escapeXml(REGION_LABELS[stats.genshinRegion] || stats.genshinRegion || 'Teyvat');
  const uid = escapeXml(stats.genshinUID || '675891424');
  const synced = escapeXml(fmtUtcShort(stats.genshinSyncedAt));
  const stygian = stats.genshinStygian ? ` · Stygian Onslaught ${escapeXml(clipText(stats.genshinStygian, 20))}` : '';

  const tiles = [
    { label: 'ADV. RANK', value: `AR ${stats.genshinAR || '—'}`, accent: '#f2ece1' },
    { label: 'WORLD LEVEL', value: `WL ${stats.genshinWorldLevel || '—'}`, accent: '#f2ece1' },
    { label: 'ACHIEVEMENTS', value: fmtComma(stats.genshinAchievements), accent: '#cde4ff' },
    { label: 'SPIRAL ABYSS', value: clipText(stats.genshinAbyss || '—', 14), accent: '#d8c394' },
    { label: 'IMAGINARIUM', value: clipText(stats.genshinTheater || '—', 14), accent: '#d8c394' },
    { label: 'FRIENDSHIP', value: fmtComma(stats.genshinFriendship), accent: '#f2ece1' }
  ];

  const tileW = 142;
  const tileGap = 11;
  const startX = 26;
  const tilesXml = tiles.map((t, i) => {
    const x = startX + i * (tileW + tileGap);
    const cx = x + tileW / 2;
    const isLong = String(t.value).length > 8;
    const fsize = isLong ? '16.5' : '21';
    return [
      `  <rect x="${x}" y="70" width="${tileW}" height="74" rx="8" fill="#141d30" stroke="#314466" stroke-width="1"/>`,
      `  <text x="${cx}" y="94" text-anchor="middle" fill="#8f9fb8" font-family="${FONT_SANS}" font-size="9.2" font-weight="700" letter-spacing="1.1">${escapeXml(t.label)}</text>`,
      `  <text x="${cx}" y="126" text-anchor="middle" fill="${t.accent}" font-family="${FONT_SERIF}" font-size="${fsize}" font-weight="700">${escapeXml(t.value)}</text>`
    ].join('\n');
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 180" width="960" height="180" role="img" aria-label="Genshin Impact Adventure Record for ${nick}">
  <defs>
    <clipPath id="ts-id-clip">
      <rect x="26" y="12" width="560" height="48"/>
    </clipPath>
  </defs>
  <rect x="1" y="1" width="958" height="178" rx="12" fill="#232b3e" stroke="#8c7a5b" stroke-width="1.35"/>
  <rect x="5" y="5" width="950" height="170" rx="9" fill="none" stroke="#d3bc8e" stroke-opacity="0.22" stroke-width="0.85"/>
  <rect x="26" y="1" width="144" height="3" rx="1.5" fill="#d3bc8e"/>
  ${genshinCorners(960, 180, '#d3bc8e', 9)}

  <!-- Single <text>+<tspan> identity row clipped strictly to x<=586 -->
  <g clip-path="url(#ts-id-clip)">
    <text x="26" y="42">
      <tspan fill="#f2ece1" font-family="${FONT_SERIF}" font-size="22" font-weight="700">${nick}</tspan>${sig ? `\n      <tspan dx="14" fill="#9fb0ca" font-family="${FONT_SANS}" font-size="12.5" font-style="italic">${sig}</tspan>` : ''}
    </text>
  </g>

  <!-- Right-aligned server + UID pill (x=662..934) -->
  <rect x="662" y="21" width="272" height="28" rx="14" fill="#141d30" stroke="#5e5647" stroke-width="0.9"/>
  <text x="798" y="38.8" text-anchor="middle" fill="#d8c394" font-family="${FONT_MONO}" font-size="10.6">${region} · UID ${uid}</text>

  <line x1="26" y1="58" x2="934" y2="58" stroke="#2f4162" stroke-width="1"/>

${tilesXml}

  <text x="26" y="164" fill="#8f9fb8" font-family="${FONT_SANS}" font-size="10.2">Enka.Network Public Record${stygian}</text>
  <text x="934" y="164" text-anchor="end" fill="#8f9fb8" font-family="${FONT_MONO}" font-size="9.8">Synced ${synced}</text>
</svg>
`;
}

export function buildShowcasePartySvg(avatars) {
  const list = (Array.isArray(avatars) ? avatars : []).slice(0, 4);
  const cardW = 218;
  const gap = 12;
  const startX = 26;

  const cardsXml = list.map((av, i) => {
    const x = startX + i * (cardW + gap);
    const col = ELEMENT_COLORS[av.element] || '#9ad8ff';
    const name = escapeXml(clipText(av.name || 'Character', 14));
    const cTag = `C${Number(av.constellation || 0)}`;
    const metaLine = escapeXml(clipText(`${av.element} · ${av.weaponType} · Lv.${av.level || 90}`, 26));
    const isHpScaler = Number(av.hp) >= 35000 && Number(av.cd) < 100;
    const statLabel1 = isHpScaler ? 'MAX HP' : 'CRIT RATIO';
    const statVal1 = isHpScaler ? fmtComma(av.hp) : `${av.cr}% / ${av.cd}%`;
    const statLabel2 = 'TALENTS';
    const statVal2 = av.talents || '—';
    const wName = escapeXml(clipText(av.weapon?.name || 'Weapon', 21));
    const wRef = `R${Number(av.weapon?.refinement || 1)}`;
    const setLine = escapeXml(clipText(av.artifactSet || '', 26));

    const wGlyph = ({
      Sword: 'M18 4 L9 13 L7 11.5 L6 12.5 L8.4 14.5 L5 18.5 L6 19.5 L10 16 L12 18.5 L13 17.5 L11.5 15 L20 6 Z',
      Claymore: 'M19.5 3 L15 4.8 L8.4 11.6 L6 10 L5 11.2 L8 14.4 L4 19 L5.2 20 L9.8 16 L13 19 L14 17.8 L12.5 15.6 L19 8.8 Z',
      Catalyst: 'M12 3 L14.2 9.8 L21 12 L14.2 14.2 L12 21 L9.8 14.2 L3 12 L9.8 9.8 Z',
      Polearm: 'M19.5 4 L13.8 7 L15 8.2 L4.5 18.8 L5.6 19.8 L16.2 9.4 L17.4 10.6 Z',
      Bow: 'M6 6.5 C12 5 19 12 17.5 18 M5 19 L19 5'
    })[av.weaponType] || 'M12 3 L14.2 9.8 L21 12 L14.2 14.2 L12 21 L9.8 14.2 L3 12 L9.8 9.8 Z';
    const hpPct = Math.min(100, Math.max(18, Math.round((Number(av.hp || 18000) / 65000) * 100)));
    const critScore = isHpScaler ? Math.min(100, Math.round((Number(av.er || 120) / 220) * 100)) : Math.min(100, Math.max(22, Math.round(((Number(av.cr || 50) * 2 + Number(av.cd || 120)) / 380) * 100)));
    const barW = cardW - 76;
    const setShort = escapeXml(clipText((av.artifactSet || '4pc Set').replace(/ of the /gi, ' · '), 24));

    return [
      `  <g>`,
      `    <rect x="${x}" y="42" width="${cardW}" height="142" rx="8" fill="#101726" stroke="#3c4f72" stroke-width="1"/>`,
      `    <rect x="${x}" y="42" width="${cardW}" height="3" rx="1.5" fill="${col}"/>`,
      `    <circle cx="${x + 23}" cy="62" r="10.5" fill="#1b2436" stroke="${col}" stroke-opacity="0.86" stroke-width="1"/>`,
      `    <circle cx="${x + 23}" cy="62" r="13" fill="none" stroke="#d3bc8e" stroke-opacity="0.34" stroke-width="0.65" stroke-dasharray="2 2"/>`,
      `    ${svgElemIcon(av.element, x + 15.5, 54.5, 15, col)}`,
      `    <text x="${x + 40}" y="66.5" fill="#f5efe3" font-family="${FONT_SERIF}" font-size="14.2" font-weight="700">${name}</text>`,
      `    <rect x="${x + cardW - 42}" y="52.5" width="30" height="17" rx="4" fill="#1e2d48" stroke="${col}" stroke-opacity="0.65" stroke-width="0.8"/>`,
      `    <text x="${x + cardW - 27}" y="64" text-anchor="middle" fill="${col}" font-family="${FONT_MONO}" font-size="9.2" font-weight="700">${cTag}</text>`,
      `    <text x="${x + 13}" y="82.5" fill="#9fb0ca" font-family="${FONT_SANS}" font-size="9.6">${metaLine} · ${escapeXml(statVal2)}</text>`,
      `    <line x1="${x + 12}" y1="89.5" x2="${x + cardW - 12}" y2="89.5" stroke="#253552" stroke-width="0.85"/>`,
      `    <!-- Image-42 Build Sheet horizontal gold stat bars -->`,
      `    <text x="${x + 13}" y="103" fill="#8e9fb8" font-family="${FONT_MONO}" font-size="7.9" font-weight="700">${isHpScaler ? 'HP' : 'CV'}</text>`,
      `    <rect x="${x + 31}" y="97.5" width="${barW}" height="5" rx="2.5" fill="#233049"/>`,
      `    <rect x="${x + 31}" y="97.5" width="${Math.round(barW * (isHpScaler ? hpPct : critScore) / 100)}" height="5" rx="2.5" fill="#e6cfa0"/>`,
      `    <text x="${x + cardW - 12}" y="103" text-anchor="end" fill="#f2ece1" font-family="${FONT_MONO}" font-size="8.4" font-weight="700">${escapeXml(isHpScaler ? fmtComma(av.hp) : (av.cr + '/' + av.cd))}</text>`,
      `    <text x="${x + 13}" y="117" fill="#8e9fb8" font-family="${FONT_MONO}" font-size="7.9" font-weight="700">ER</text>`,
      `    <rect x="${x + 31}" y="111.5" width="${barW}" height="5" rx="2.5" fill="#233049"/>`,
      `    <rect x="${x + 31}" y="111.5" width="${Math.min(barW, Math.round(barW * Number(av.er || 100) / 220))}" height="5" rx="2.5" fill="${col}"/>`,
      `    <text x="${x + cardW - 12}" y="117" text-anchor="end" fill="#d8c394" font-family="${FONT_MONO}" font-size="8.4">${escapeXml((av.er || 100) + '%')}</text>`,
      `    <!-- Artifact Set pill -->`,
      `    <rect x="${x + 12}" y="126" width="${cardW - 24}" height="19" rx="4.5" fill="#172236" stroke="#2c3e5e" stroke-width="0.75"/>`,
      `    <polygon points="${x + 21},132 ${x + 24.5},135.5 ${x + 21},139 ${x + 17.5},135.5" fill="#d8c394"/>`,
      `    <text x="${x + 29}" y="138.6" fill="#d8c394" font-family="${FONT_SANS}" font-size="8.6" font-weight="600">${setShort}</text>`,
      `    <!-- Weapon pill w/ official Weapon Type glyph (image-41) -->`,
      `    <rect x="${x + 12}" y="149" width="${cardW - 24}" height="24" rx="5" fill="#1c273e" stroke="#465878" stroke-width="0.8"/>`,
      `    <g transform="translate(${x + 17} 154) scale(0.58)"><path d="${wGlyph}" fill="${av.weaponType === 'Bow' ? 'none' : '#cde4ff'}" stroke="#cde4ff" stroke-width="${av.weaponType === 'Bow' ? '2.2' : '0'}"/></g>`,
      `    <text x="${x + 33}" y="164.2" fill="#e6f0ff" font-family="${FONT_SANS}" font-size="9.3" font-weight="600">${wName}</text>`,
      `    <text x="${x + cardW - 18}" y="164.2" text-anchor="end" fill="#f3cf7a" font-family="${FONT_MONO}" font-size="8.9" font-weight="700">${wRef}</text>`,
      `  </g>`
    ].join('\n');
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 198" width="960" height="198" role="img" aria-label="Equipped Character and Weapon Showcase">
  <rect x="1" y="1" width="958" height="196" rx="12" fill="#1d2538" stroke="#8c7a5b" stroke-width="1.35"/>
  <rect x="5" y="5" width="950" height="188" rx="9" fill="none" stroke="#d3bc8e" stroke-opacity="0.22" stroke-width="0.8"/>
  ${genshinCorners(960, 198, '#d3bc8e', 9)}
  <rect x="26" y="1" width="120" height="2.5" fill="#7eb8f7"/>
  <polygon points="26,23 30,19 34,23 30,27" fill="#7eb8f7"/>
  <text x="42" y="26.8" fill="#cde4ff" font-family="${FONT_SANS}" font-size="10.2" font-weight="700" letter-spacing="1.4">CHARACTER · WEAPON SHOWCASE (LIVE ENKA PARTY)</text>
  <text x="934" y="26.8" text-anchor="end" fill="#9fb0ca" font-family="${FONT_SANS}" font-size="10.4">Open interactive viewer on site &gt;</text>

${cardsXml}
</svg>
`;
}

export function buildCountdownsBoardSvg({ banner, maintenance, livestream, currentVersion = '', nextVersion = '', nextVersionName = '', nextVersionDate = '', nextVersionDateStatus = '' } = {}, now = new Date()) {
  const nowMs = now.getTime();
  const hasNextVersion = Boolean(nextVersion && nextVersion !== 'TBA');
  const patchLabel = hasNextVersion
    ? `v${currentVersion || '—'} → v${nextVersion}`
    : (currentVersion ? `v${currentVersion} → TBA` : 'Version schedule pending');
  const patchSub = hasNextVersion ? (nextVersionName || 'Next version details pending') : 'Next version not announced';
  const formattedPatchDate = hasNextVersion ? fmtDateOnlyShort(nextVersionDate) : 'TBA';
  const patchDate = hasNextVersion && nextVersionDateStatus === 'expected'
    ? `Expected ${formattedPatchDate}`
    : formattedPatchDate;
  const boardVersion = hasNextVersion ? nextVersion : (currentVersion || '');
  const boardAriaLabel = boardVersion ? `Genshin Impact Version ${boardVersion} Countdowns Board` : 'Genshin Impact Countdowns Board';

  // Banner card state
  let bBadge = 'UPCOMING', bBadgeBg = '#2c2a29', bBadgeStroke = '#7d7058', bBadgeInk = '#d8c394';
  let bTitle = 'Genshin Impact Banner', bLine = 'Schedule pending', bTime = 'TBA';
  if (banner?.bannerTimesISO) {
    const t = banner.bannerTimesISO;
    bTitle = clipText((banner.bannerSubtitle || banner.bannerTitle || 'Event Wish').replace(/\s*\(Tsaritsa\)/i, ''), 20);
    const unique = new Set([t.america, t.europe, t.asia].filter(Boolean));
    const latestMs = Math.max(...[t.america, t.europe, t.asia].map((iso) => (iso ? new Date(iso).getTime() : 0)).filter(Number.isFinite));
    const unconfirmed = /unconfirm|unofficial|estimate|expected|awaiting official|community/i.test(String(banner.bannerReleaseNote || ''));
    bTime = fmtUtcShort(t.america || t.europe || t.asia);
    if (!latestMs || latestMs <= nowMs) {
      if (unconfirmed && latestMs) {
        bBadge = 'EXPECTED'; bBadgeBg = '#1b2f4b'; bBadgeStroke = '#4a70a8'; bBadgeInk = '#cde4ff';
        bLine = 'Awaiting official notice';
      } else {
        bBadge = 'ENDED'; bBadgeBg = '#36222c'; bBadgeStroke = '#784548'; bBadgeInk = '#f7c5c0';
        bLine = 'Awaiting next banner';
      }
    } else {
      if (unconfirmed) {
        bBadge = 'EXPECTED'; bBadgeBg = '#1b2f4b'; bBadgeStroke = '#4a70a8'; bBadgeInk = '#cde4ff';
      }
      bLine = unconfirmed ? 'Community estimate' : banner.bannerVersion ? `Version ${banner.bannerVersion} · Event Wish` : 'Scheduled Event Wish';
    }
  }

  // Maintenance card state
  let mBadge = 'UPCOMING', mBadgeBg = '#1b2f4b', mBadgeStroke = '#4a70a8', mBadgeInk = '#cde4ff';
  let mTitle = nextVersion && nextVersion !== 'TBA' ? `Version ${nextVersion} Update` : 'Update Maintenance';
  let mLine = 'Maintenance schedule pending', mTime = 'TBA';
  if (maintenance?.maintenanceStartISO) {
    const sMs = Date.parse(maintenance.maintenanceStartISO);
    const eMs = Date.parse(maintenance.maintenanceEndISO || '');
    const hasEnd = Number.isFinite(eMs) && eMs > sMs;
    const verM = /(\d+\.\d+)/.exec(maintenance.maintenanceTitle || '');
    const maintenanceNote = String(maintenance.maintenanceNote || '');
    const startUnconfirmed = /estimated start|community estimate|start[^.]{0,50}(?:unconfirmed|not confirmed)/i.test(maintenanceNote);
    mTitle = verM ? `Version ${verM[1]} Update` : 'Update Maintenance';
    mLine = hasEnd
      ? clipText(`${+((eMs - sMs) / 3_600_000).toFixed(1).replace(/\.0$/, '')}h · ${maintenance.maintenanceRewards || 'Primogems ×300'}`, 24)
      : clipText(`End time TBA · ${maintenance.maintenanceRewards || 'Primogems ×300'}`, 24);
    mTime = fmtUtcShort(maintenance.maintenanceStartISO);
    if (nowMs >= sMs && startUnconfirmed) {
      mBadge = 'EXPECTED'; mBadgeBg = '#1b2f4b'; mBadgeStroke = '#4a70a8'; mBadgeInk = '#cde4ff';
      mLine = 'Schedule confirmation pending';
      mTime = 'Expected start passed';
    } else if (nowMs >= sMs && hasEnd && nowMs >= eMs) {
      mBadge = 'ENDED'; mBadgeBg = '#36222c'; mBadgeStroke = '#784548'; mBadgeInk = '#f7c5c0';
      mLine = 'Servers back online';
    } else if (nowMs >= sMs) {
      mBadge = 'IN MAINT'; mBadgeBg = '#382c1e'; mBadgeStroke = '#a68246'; mBadgeInk = '#f5d284';
      mTime = hasEnd ? 'Ends ' + fmtUtcShort(new Date(eMs).toISOString()).slice(11) : 'End time TBA';
    } else if (startUnconfirmed) {
      mBadge = 'EXPECTED'; mBadgeBg = '#1b2f4b'; mBadgeStroke = '#4a70a8'; mBadgeInk = '#cde4ff';
    }
  }

  // Livestream card state
  let lBadge = 'ENDED', lBadgeBg = '#36222c', lBadgeStroke = '#784548', lBadgeInk = '#f7c5c0';
  let lTitle = nextVersion && nextVersion !== 'TBA' ? `${nextVersion} Special Program` : 'Special Program';
  let lLine = 'Schedule pending', lTime = 'TBA';
  if (livestream?.livestreamISO) {
    const sMs = new Date(livestream.livestreamISO).getTime();
    const durMs = (Number(livestream.livestreamDurationMin) || 90) * 60_000;
    const verM = /(\d+\.\d+)/.exec(livestream.livestreamLabel || '');
    lTitle = verM ? `${verM[1]} Special Program` : 'Special Program';
    lTime = fmtUtcShort(livestream.livestreamISO);
    const livestreamNote = String(livestream.livestreamNote || '');
    const unconfirmed = /unconfirm|estimate|awaiting official|confirmation pending|community/i.test(livestreamNote);
    if (sMs > nowMs) {
      lBadge = unconfirmed ? 'EXPECTED' : 'UPCOMING'; lBadgeBg = '#1b2f4b'; lBadgeStroke = '#4a70a8'; lBadgeInk = '#cde4ff';
      lLine = unconfirmed ? 'Date unconfirmed' : 'Twitch & YouTube';
    } else if (unconfirmed) {
      lBadge = 'EXPECTED'; lBadgeBg = '#1b2f4b'; lBadgeStroke = '#4a70a8'; lBadgeInk = '#cde4ff';
      lLine = 'Awaiting confirmation';
    } else if (nowMs - sMs < durMs) {
      lBadge = 'LIVE NOW'; lBadgeBg = '#3b2128'; lBadgeStroke = '#9e4c53'; lBadgeInk = '#ffccd0';
      lLine = 'Streaming now';
    } else {
      lBadge = 'ENDED'; lBadgeBg = '#36222c'; lBadgeStroke = '#784548'; lBadgeInk = '#f7c5c0';
      lLine = 'Broadcast ended';
    }
  }

  const cards = [
    {
      cat: 'PATCH CYCLE', topColor: '#d8c394',
      badge: 'LIVE', bBg: '#2c2a29', bSt: '#7d7058', bInk: '#d8c394',
      title: patchLabel, sub: clipText(patchSub, 24), time: `Next: ${patchDate}`
    },
    {
      cat: 'EVENT WISH BANNER', topColor: '#d8c394',
      badge: bBadge, bBg: bBadgeBg, bSt: bBadgeStroke, bInk: bBadgeInk,
      title: bTitle, sub: bLine, time: bTime
    },
    {
      cat: 'MAINTENANCE', topColor: '#7eb8f7',
      badge: mBadge, bBg: mBadgeBg, bSt: mBadgeStroke, bInk: mBadgeInk,
      title: mTitle, sub: mLine, time: mTime
    },
    {
      cat: 'SPECIAL PROGRAM', topColor: '#9fb0ca',
      badge: lBadge, bBg: lBadgeBg, bSt: lBadgeStroke, bInk: lBadgeInk,
      title: lTitle, sub: lLine, time: lTime
    }
  ];

  const cardW = 218;
  const gap = 12;
  const startX = 26;
  const cardsXml = cards.map((c, i) => {
    const x = startX + i * (cardW + gap);
    return [
      `  <g>`,
      `    <rect x="${x}" y="46" width="${cardW}" height="142" rx="8" fill="#141d30" stroke="#314466" stroke-width="1"/>`,
      `    <rect x="${x}" y="46" width="${cardW}" height="3" rx="1.5" fill="${c.topColor}"/>`,
      `    <text x="${x + 14}" y="68" fill="#8f9fb8" font-family="${FONT_SANS}" font-size="8.8" font-weight="700" letter-spacing="1.0">${escapeXml(c.cat)}</text>`,
      `    <rect x="${x + 14}" y="77" width="76" height="19" rx="4" fill="${c.bBg}" stroke="${c.bSt}" stroke-width="0.8"/>`,
      `    <text x="${x + 52}" y="89.8" text-anchor="middle" fill="${c.bInk}" font-family="${FONT_SANS}" font-size="8.6" font-weight="700" letter-spacing="0.9">${escapeXml(c.badge)}</text>`,
      `    <text x="${x + 14}" y="122" fill="#f2ece1" font-family="${FONT_SERIF}" font-size="15.5" font-weight="700">${escapeXml(clipText(c.title, 20))}</text>`,
      `    <text x="${x + 14}" y="142" fill="#aebed6" font-family="${FONT_SANS}" font-size="11">${escapeXml(clipText(c.sub, 25))}</text>`,
      `    <line x1="${x + 14}" y1="157" x2="${x + cardW - 14}" y2="157" stroke="#253552" stroke-width="0.9"/>`,
      `    <text x="${x + 14}" y="175" fill="#9bc5f7" font-family="${FONT_MONO}" font-size="9.5">${escapeXml(clipText(c.time, 25))}</text>`,
      `  </g>`
    ].join('\n');
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 218" width="960" height="218" role="img" aria-label="${escapeXml(boardAriaLabel)}">
  <rect x="1" y="1" width="958" height="216" rx="12" fill="#232b3e" stroke="#8c7a5b" stroke-width="1.3"/>
  <rect x="5" y="5" width="950" height="208" rx="9" fill="none" stroke="#d3bc8e" stroke-opacity="0.2" stroke-width="0.8"/>
  ${genshinCorners(960, 218, '#d3bc8e', 9)}
  <rect x="26" y="1" width="144" height="2.5" fill="#d8c394"/>
  <polygon points="26,24 30,20 34,24 30,28" fill="#d8c394"/>
  <text x="42" y="27.8" fill="#d8c394" font-family="${FONT_SANS}" font-size="10.2" font-weight="700" letter-spacing="1.4">BANNERS, MAINTENANCE &amp; LIVESTREAM TIMERS</text>
  <text x="934" y="27.8" text-anchor="end" fill="#9fb0ca" font-family="${FONT_SANS}" font-size="10.4">Live 1-second countdowns &amp; .ics on site &gt;</text>

${cardsXml}

  <text x="480" y="205" text-anchor="middle" fill="#8898b2" font-family="${FONT_SANS}" font-size="9.8">Gengamer community timing estimates await official HoYoverse confirmation · Finished timers automatically switch to Ended</text>
</svg>
`;
}

export function buildEventCalendarSvg(events = DEFAULT_VERSION_EVENTS, now = new Date(), { version = '', source = 'Auto-synced Event Calendar' } = {}) {
  events = Array.isArray(events) ? events : [];
  const dayMs = 86400000;
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const eventTimes = events.flatMap((event) => [event.start, event.end]
    .map((value) => {
      const day = toEventIsoDay(value);
      return day ? Date.parse(day + 'T00:00:00Z') : NaN;
    })
    .filter(Number.isFinite));
  const rangeStart = Math.min(todayMs, ...(eventTimes.length ? eventTimes : [todayMs]));
  const rangeEnd = Math.max(todayMs, ...(eventTimes.length ? eventTimes : [todayMs]));
  const padding = Math.max(2 * dayMs, Math.round((rangeEnd - rangeStart) * 0.06));
  const winStart = Math.floor((rangeStart - padding) / dayMs) * dayMs;
  let winEnd = Math.ceil((rangeEnd + padding) / dayMs) * dayMs;
  if (winEnd - winStart < 6 * dayMs) winEnd = winStart + 6 * dayMs;
  const span = winEnd - winStart;

  const trackX = 282;
  const trackW = 556;
  const rowStartY = 66;
  const rowH = 22;
  const height = rowStartY + events.length * rowH + 34;
  const toX = (isoDate) => {
    const day = toEventIsoDay(isoDate);
    const ms = day ? Date.parse(day + 'T00:00:00Z') : winStart;
    const ratio = Math.max(0, Math.min(1, (ms - winStart) / span));
    return +(trackX + ratio * trackW).toFixed(1);
  };
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ticks = Array.from({ length: 7 }, (_, index) => {
    const tickDate = new Date(winStart + span * index / 6);
    const yearSuffix = tickDate.getUTCFullYear() === now.getUTCFullYear() ? '' : ` '${String(tickDate.getUTCFullYear()).slice(-2)}`;
    return { d: tickDate.getTime(), label: `${months[tickDate.getUTCMonth()]} ${tickDate.getUTCDate()}${yearSuffix}` };
  });
  const gridXml = ticks.map((tick) => {
    const x = +(trackX + ((tick.d - winStart) / span) * trackW).toFixed(1);
    return [
      `  <line x1="${x}" y1="54" x2="${x}" y2="${rowStartY + events.length * rowH - 2}" stroke="#283856" stroke-width="0.9" stroke-dasharray="2 3"/>`,
      `  <text x="${x}" y="48" text-anchor="middle" fill="#8898b2" font-family="${FONT_MONO}" font-size="8.8">${escapeXml(tick.label)}</text>`
    ].join('\n');
  }).join('\n');
  const showToday = todayMs >= winStart && todayMs <= winEnd;
  const todayX = showToday ? +(trackX + ((todayMs - winStart) / span) * trackW).toFixed(1) : -1;

  const catColors = {
    wish: '#d8c394',
    flagship: '#7eb8f7',
    endgame: '#c9a6ff',
    system: '#f0a695',
    event: '#79d4bc'
  };

  const nowMs = now.getTime();

  const rowsXml = events.map((ev, i) => {
    const y = rowStartY + i * rowH;
    const x1 = toX(ev.start);
    const x2 = Math.max(x1 + 10, toX(ev.end));
    const endDay = toEventIsoDay(ev.end);
    const endMs = endDay ? Date.parse(endDay + 'T23:59:59Z') : 0;
    const isEnded = nowMs > endMs;
    const fill = isEnded ? '#3b4559' : (catColors[ev.category] || '#7eb8f7');
    const barOp = isEnded ? '0.55' : '0.9';
    const textInk = isEnded ? '#73829c' : '#dde4f0';
    const rewInk = isEnded ? '#73829c' : (ev.category === 'flagship' || ev.category === 'wish' ? '#f2ece1' : '#b8c8df');
    const rowBg = i % 2 === 0 ? '#162035' : '#19243b';
    const rawRew = String(ev.reward || 'Rewards').replace(/\s*Primogems?/i, ' Primo').replace(/\s*\+\s*Crown/i, ' + Cr');
    return [
      `  <rect x="20" y="${y}" width="920" height="${rowH - 2}" rx="3" fill="${rowBg}"/>`,
      `  <text x="30" y="${y + 13.5}" fill="${textInk}" font-family="${FONT_SANS}" font-size="10.4" font-weight="${ev.category === 'flagship' || ev.category === 'wish' ? '600' : '400'}">${escapeXml(clipText(ev.name, 31))}</text>`,
      `  <rect x="${x1}" y="${y + 5}" width="${+(x2 - x1).toFixed(1)}" height="10" rx="5" fill="${fill}" fill-opacity="${barOp}"/>`,
      `  <text x="930" y="${y + 13.5}" text-anchor="end" fill="${rewInk}" font-family="${FONT_MONO}" font-size="9.4">${escapeXml(clipText(isEnded ? 'Ended' : rawRew, 13))}</text>`
    ].join('\n');
  }).join('\n');

  const todayXml = showToday
    ? [
        `  <line x1="${todayX}" y1="53" x2="${todayX}" y2="${rowStartY + events.length * rowH}" stroke="#f2ece1" stroke-width="1.4"/>`,
        `  <polygon points="${todayX - 4},52 ${todayX + 4},52 ${todayX},57" fill="#f2ece1"/>`
      ].join('\n')
    : '';

  const legY = height - 13;
  const eventVersionLabel = version ? `VERSION ${escapeXml(version)} EVENT CALENDAR` : 'LIVE EVENT CALENDAR';
  const accessibleLabel = version ? `Genshin Impact Version ${version} Event Calendar Timeline` : 'Genshin Impact Event Calendar Timeline';
  const eventSourceLabel = escapeXml(clipText(source || 'Auto-synced Event Calendar', 42));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ${height}" width="960" height="${height}" role="img" aria-label="${escapeXml(accessibleLabel)}">
  <!-- Adventurer's Handbook Leather Cover + Brass Corner Mounts (image-35.png) -->
  <rect x="1" y="1" width="958" height="${height - 2}" rx="13" fill="#261f19" stroke="#9d814f" stroke-width="1.6"/>
  <rect x="7" y="7" width="946" height="${height - 14}" rx="9" fill="#1c2538" stroke="#c7a96c" stroke-opacity="0.46" stroke-width="1"/>
  <line x1="480" y1="8" x2="480" y2="${height - 8}" stroke="#0b101b" stroke-opacity="0.28" stroke-width="2"/>
  <path d="M2 20 V5 Q2 2 5 2 H20 L15 7 H7 V15 Z" fill="#c7a25c"/><path d="M958 20 V5 Q958 2 955 2 H940 L945 7 H953 V15 Z" fill="#c7a25c"/>
  <path d="M2 ${height - 20} V${height - 5} Q2 ${height - 2} 5 ${height - 2} H20 L15 ${height - 7} H7 V${height - 15} Z" fill="#c7a25c"/>
  <path d="M958 ${height - 20} V${height - 5} Q958 ${height - 2} 955 ${height - 2} H940 L945 ${height - 7} H953 V${height - 15} Z" fill="#c7a25c"/>
  <!-- Primogem Crystal & Handbook Header -->
  <path d="M31 15 L33.6 20.4 L39 23 L33.6 25.6 L31 31 L28.4 25.6 L23 23 L28.4 20.4 Z" fill="#a8e4ff" stroke="#537ab0" stroke-width="0.7"/>
  <text x="46" y="26.8" fill="#f3e6c8" font-family="${FONT_SERIF}" font-size="11.2" font-weight="700" letter-spacing="1.2">ADVENTURER&#39;S HANDBOOK · ${eventVersionLabel}</text>
  <text x="934" y="26.8" text-anchor="end" fill="#d8c394" font-family="${FONT_MONO}" font-size="9.8">${eventSourceLabel} · ${events.length} Scheduled Entries</text>

${rowsXml}
${gridXml}
${todayXml}

  <!-- Legend row (generously spaced fixed centers) -->
  <rect x="28" y="${legY - 8}" width="12" height="7" rx="3.5" fill="#d8c394"/>
  <text x="46" y="${legY - 1}" fill="#9fb0ca" font-family="${FONT_SANS}" font-size="9.4">Event Wishes</text>
  <rect x="136" y="${legY - 8}" width="12" height="7" rx="3.5" fill="#7eb8f7"/>
  <text x="154" y="${legY - 1}" fill="#9fb0ca" font-family="${FONT_SANS}" font-size="9.4">Flagship Event</text>
  <rect x="252" y="${legY - 8}" width="12" height="7" rx="3.5" fill="#79d4bc"/>
  <text x="270" y="${legY - 1}" fill="#9fb0ca" font-family="${FONT_SANS}" font-size="9.4">Events</text>
  <rect x="328" y="${legY - 8}" width="12" height="7" rx="3.5" fill="#c9a6ff"/>
  <text x="346" y="${legY - 1}" fill="#9fb0ca" font-family="${FONT_SANS}" font-size="9.4">Endgame</text>
  <rect x="416" y="${legY - 8}" width="12" height="7" rx="3.5" fill="#f0a695"/>
  <text x="434" y="${legY - 1}" fill="#9fb0ca" font-family="${FONT_SANS}" font-size="9.4">Maintenance</text>
  <text x="930" y="${legY - 1}" text-anchor="end" fill="#8898b2" font-family="${FONT_MONO}" font-size="9.0">White marker = Today (${now.toISOString().slice(0, 10)})</text>
</svg>
`;
}


export function buildResetsBannersSvg(events = [], now = new Date(), { currentVersion = '', nextVersion = '' } = {}) {
  const safeEvents = Array.isArray(events) ? events : [];
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString().slice(0, 10);
  const dateLabel = (value) => {
    const day = toEventIsoDay(value);
    return day ? `${day.slice(5, 7)}/${day.slice(8, 10)}` : 'TBA';
  };
  const wishes = safeEvents.filter((event) => (event.category === 'wish' || /wish|banner/i.test(String(event.name || '')))
      && !/epitome invocation|chronicled wish/i.test(String(event.name || '')))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const activeWish = wishes.find((event) => event.start <= today && event.end >= today);
  const nextWish = wishes.find((event) => event.start > today);
  const selectedWish = activeWish || nextWish;
  const chronicledWishes = safeEvents.filter((event) => /chronicled wish/i.test(String(event.name || '')))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const activeChronicledWish = chronicledWishes.find((event) => event.start <= today && event.end >= today);
  const nextChronicledWish = chronicledWishes.find((event) => event.start > today);
  const chronFromEvents = activeChronicledWish || nextChronicledWish;
  const wishTitle = escapeXml(clipText(selectedWish?.name || 'No scheduled Event Wish', 32));
  const selectedWishUnconfirmed = /community estimate|unconfirm|awaiting official|expected|pending notice|exact times pending/i.test(String(selectedWish?.desc || ''));
  const wishDateLine = selectedWish
    ? `${selectedWishUnconfirmed ? 'Expected · ' : ''}${currentVersion ? `v${currentVersion} · ` : ''}${dateLabel(selectedWish.start)}–${dateLabel(selectedWish.end)}`
    : 'No confirmed wish schedule';
  const wishRewardLine = escapeXml(clipText(selectedWish?.reward || 'Banner details pending', 32));
  const nextScheduledWish = nextWish || nextChronicledWish;
  const nextWishLine = escapeXml(clipText(nextScheduledWish
    ? `Next: ${nextScheduledWish.name}`
    : (nextVersion && nextVersion !== 'TBA' ? `Next patch: ${nextVersion}` : 'Next schedule TBA'), 34));
  const chronTitle = escapeXml(clipText(chronFromEvents?.name || 'No Chronicled Wish scheduled', 38));
  const chronDates = chronFromEvents ? `${dateLabel(chronFromEvents.start)} -> ${dateLabel(chronFromEvents.end)}` : 'Dates TBA';
  const activeWishUnconfirmed = /community estimate|unconfirm|awaiting official|expected|pending notice|exact times pending/i.test(String(activeWish?.desc || ''));
  const isWishLive = Boolean((activeWish || activeChronicledWish) && !activeWishUnconfirmed);
  const awaitingWishConfirmation = Boolean(activeWish && activeWishUnconfirmed);
  const badgeTxt = awaitingWishConfirmation ? 'EXPECTED' : isWishLive ? 'LIVE NOW' : (nextWish || nextChronicledWish ? 'NEXT CYCLE' : 'SCHEDULE TBA');
  const badgeBg = isWishLive ? '#143c35' : '#2a2836';
  const badgeInk = isWishLive ? '#8cf4dc' : '#d8c394';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 138" width="960" height="138" role="img" aria-label="Daily and Weekly Server Resets plus Active and Chronicled Wish Banners">
  <rect x="1" y="1" width="958" height="136" rx="12" fill="#1e273a" stroke="#8c7a5b" stroke-width="1.3"/>
  <rect x="5" y="5" width="950" height="128" rx="9" fill="none" stroke="#d3bc8e" stroke-opacity="0.2" stroke-width="0.8"/>
  ${genshinCorners(960, 138, '#d3bc8e', 9)}
  <rect x="24" y="1" width="136" height="2.4" fill="#b990f7"/>
  <rect x="492" y="1" width="154" height="2.4" fill="#f3cf7a"/>

  <!-- LEFT PANEL: Daily / Weekly / Monthly Server Resets -->
  <rect x="18" y="16" width="454" height="106" rx="9" fill="#141d30" stroke="#314466" stroke-width="1"/>
  <!-- Official Daily Commission Star Icon (image-44) -->
  <path d="M36 26 L38.5 30 L43 33 L38.5 36 L36 40 L33.5 36 L29 33 L33.5 30 Z" fill="#b990f7" stroke="#d7ddeb" stroke-width="0.7"/>
  <path d="M36 29.5 L39.5 33 L36 36.5 L32.5 33 Z" fill="#593c8a"/>
  <text x="50" y="36.5" fill="#f2ece1" font-family="${FONT_SERIF}" font-size="11.2" font-weight="700" letter-spacing="0.8">DAILY · WEEKLY · MONTHLY RESETS</text>
  <text x="458" y="36.2" text-anchor="end" fill="#9fb0ca" font-family="${FONT_MONO}" font-size="8.2">NA -5 · EU +1 · ASIA +8</text>
  <line x1="28" y1="45" x2="462" y2="45" stroke="#263654" stroke-width="0.85"/>

  <rect x="28" y="52" width="138" height="60" rx="6" fill="#1a253b" stroke="#475878" stroke-width="0.8"/>
  <text x="37" y="66" fill="#d3b4ff" font-family="${FONT_MONO}" font-size="8.2" font-weight="700">DAILY · 04:00</text>
  <text x="37" y="80" fill="#f2ece1" font-family="${FONT_SANS}" font-size="9.1" font-weight="600">4x Commissions</text>
  <text x="37" y="93" fill="#9eb0cb" font-family="${FONT_SANS}" font-size="8.1">60 Primo + Welkin</text>
  <text x="37" y="104" fill="#9eb0cb" font-family="${FONT_SANS}" font-size="8.1">Domains + 180 Resin</text>

  <rect x="176" y="52" width="138" height="60" rx="6" fill="#1a253b" stroke="#475878" stroke-width="0.8"/>
  <text x="185" y="66" fill="#8fd0ff" font-family="${FONT_MONO}" font-size="8.2" font-weight="700">WEEKLY · MON</text>
  <text x="185" y="80" fill="#f2ece1" font-family="${FONT_SANS}" font-size="9.1" font-weight="600">3x Trounce Bosses</text>
  <text x="185" y="93" fill="#9eb0cb" font-family="${FONT_SANS}" font-size="8.1">30 Resin discount</text>
  <text x="185" y="104" fill="#9eb0cb" font-family="${FONT_SANS}" font-size="8.1">BP + Rep + Teapot</text>

  <rect x="324" y="52" width="138" height="60" rx="6" fill="#1a253b" stroke="#475878" stroke-width="0.8"/>
  <text x="333" y="66" fill="#f3cf7a" font-family="${FONT_MONO}" font-size="8.2" font-weight="700">1ST &amp; 16TH</text>
  <text x="333" y="80" fill="#f2ece1" font-family="${FONT_SANS}" font-size="9.1" font-weight="600">Theater &amp; Abyss</text>
  <text x="333" y="93" fill="#9eb0cb" font-family="${FONT_SANS}" font-size="8.1">1st: 5 IF + 5 AF Shop</text>
  <text x="333" y="104" fill="#9eb0cb" font-family="${FONT_SANS}" font-size="8.1">16th: Abyss 800 Primo</text>

  <!-- RIGHT PANEL: Active Banners & Chronicled Wish (image-45 Intertwined Fate) -->
  <rect x="488" y="16" width="454" height="106" rx="9" fill="#141d30" stroke="#7c6844" stroke-width="1"/>
  <circle cx="506" cy="33" r="6.8" fill="none" stroke="#f0b5f2" stroke-width="1.3"/>
  <path d="M506 27.6 L507.8 31.4 L511.6 33 L507.8 34.6 L506 38.4 L504.2 34.6 L500.4 33 L504.2 31.4 Z" fill="#9fd0ff"/>
  <text x="520" y="36.5" fill="#f5e6c4" font-family="${FONT_SERIF}" font-size="11.2" font-weight="700" letter-spacing="0.7">ACTIVE &amp; CHRONICLED WISH RUNS</text>
  <rect x="866" y="24.5" width="64" height="16" rx="8" fill="${badgeBg}" stroke="${badgeInk}" stroke-width="0.75"/>
  <text x="898" y="35.3" text-anchor="middle" fill="${badgeInk}" font-family="${FONT_MONO}" font-size="7.7" font-weight="700">${badgeTxt}</text>
  <line x1="498" y1="45" x2="932" y2="45" stroke="#36322b" stroke-width="0.85"/>

  <rect x="498" y="52" width="194" height="60" rx="6" fill="#1a243a" stroke="#475878" stroke-width="0.8"/>
  <text x="508" y="65.5" fill="#9cc6f8" font-family="${FONT_MONO}" font-size="7.9" font-weight="700">${escapeXml(clipText(wishDateLine.toUpperCase(), 30))}</text>
  <text x="508" y="79.5" fill="#f2ece1" font-family="${FONT_SANS}" font-size="9.4" font-weight="700">${wishTitle}</text>
  <text x="508" y="92.5" fill="#a8b8d0" font-family="${FONT_SANS}" font-size="8.0">${wishRewardLine}</text>
  <text x="508" y="104" fill="#d8c394" font-family="${FONT_MONO}" font-size="7.6">${nextWishLine}</text>
  ${awaitingWishConfirmation ? `<text x="508" y="111" fill="#cde4ff" font-family="${FONT_SANS}" font-size="6.5">Community estimate · awaiting official notice</text>` : ''}

  <rect x="702" y="52" width="230" height="60" rx="6" fill="#221d24" stroke="#a68a52" stroke-width="0.9"/>
  <text x="712" y="65.5" fill="#f3cf7a" font-family="${FONT_MONO}" font-size="7.8" font-weight="700">CHRONICLED WISH</text>
  <text x="712" y="79.5" fill="#f8efe0" font-family="${FONT_SANS}" font-size="8.8" font-weight="700">${chronTitle}</text>
  <text x="712" y="92.5" fill="#e0d0b4" font-family="${FONT_SANS}" font-size="7.9">Synced event window</text>
  <text x="712" y="104" fill="#9eb0cb" font-family="${FONT_MONO}" font-size="7.4">${escapeXml(chronDates)}</text>
</svg>
`;
}

export function buildAkashaTopsSvg(rankings = []) {
  const rows = (Array.isArray(rankings) ? rankings : []).slice(0, 8);
  const tierColor = (pct) => {
    if (pct <= 1.5) return { stroke: '#68f0df', pillBg: '#123e46', pillInk: '#9bfcf0', bar: '#68f0df', bg: '#132b38' };
    if (pct <= 5)   return { stroke: '#f3cf7a', pillBg: '#3b321d', pillInk: '#fce3a0', bar: '#f3cf7a', bg: '#162035' };
    if (pct <= 15)  return { stroke: '#c9a6ff', pillBg: '#2e2444', pillInk: '#e2cfff', bar: '#c9a6ff', bg: '#162035' };
    if (pct <= 35)  return { stroke: '#7eb8f7', pillBg: '#1b2f4d', pillInk: '#cde4ff', bar: '#7eb8f7', bg: '#162035' };
    if (pct <= 60)  return { stroke: '#79d4bc', pillBg: '#193734', pillInk: '#b7f2e2', bar: '#79d4bc', bg: '#162035' };
    return { stroke: '#4a5a75', pillBg: '#1d2638', pillInk: '#c4d0e3', bar: '#8e9eb8', bg: '#141d30' };
  };

  const best = rows[0];
  const bestTxt = best ? ('BEST: ' + best.name.toUpperCase() + ' TOP ' + Number(best.topPct).toFixed(1) + '%') : 'AKASHA.CV LEADERBOARD';

  const cardW = 224;
  const cardH = 54;
  const gapX = 10;
  const gapY = 8;
  const startX = 17;
  const startY = 38;
  const gridRows = Math.max(1, Math.ceil(rows.length / 4));
  const height = startY + gridRows * cardH + (gridRows - 1) * gapY + 14;

  const cardsXml = rows.map((r, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);
    const pct = Number(r.topPct || 99);
    const tc = tierColor(pct);
    const barW = Math.max(8, Math.round(((100 - Math.min(99, pct)) / 100) * (cardW - 20)));
    const rawName = String(r.name || 'Unit').replace(/^Yumemizuki\s+Mizuki$/i, 'Mizuki').replace(/^Kaedehara\s+Kazuha$/i, 'Kazuha').replace(/^Kamisato\s+/i, '').replace(/^Sangonomiya\s+/i, '').replace(/^Shikanoin\s+/i, '').replace(/^Arataki\s+/i, '');
    const nm = escapeXml(clipText(rawName, 14) + ' · C' + Number(r.constellation || 0));
    const bd = escapeXml(clipText(String(r.board || 'Combo') + (r.variant ? ' (' + r.variant + ')' : ''), 26));
    const rk = '#' + Number(r.ranking || 0).toLocaleString('en-US') + ' / ' + Number(r.outOf || 0).toLocaleString('en-US');
    const rightFoot = r.nicheLabel ? escapeXml(clipText(r.nicheLabel, 14)) : (Number(r.result || 0).toLocaleString('en-US') + ' avg');
    const pillTxt = 'Top ' + pct.toFixed(1) + '%';
    return [
      `  <g>`,
      `    <rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="7" fill="${tc.bg}" stroke="${tc.stroke}" stroke-opacity="${i === 0 ? '0.95' : '0.52'}" stroke-width="${i === 0 ? '1.3' : '0.95'}"/>`,
      `    <rect x="${x}" y="${y}" width="3.2" height="${cardH}" rx="1.6" fill="${tc.bar}"/>`,
      `    <text x="${x + 11}" y="${y + 17.5}" fill="#f5efe3" font-family="${FONT_SERIF}" font-size="11.2" font-weight="700">${nm}</text>`,
      `    <rect x="${x + cardW - 64}" y="${y + 6.5}" width="56" height="16" rx="8" fill="${tc.pillBg}" stroke="${tc.stroke}" stroke-width="0.8"/>`,
      `    <text x="${x + cardW - 36}" y="${y + 17.4}" text-anchor="middle" fill="${tc.pillInk}" font-family="${FONT_MONO}" font-size="8.4" font-weight="700">${pillTxt}</text>`,
      `    <text x="${x + 11}" y="${y + 30.5}" fill="#9eb0cb" font-family="${FONT_SANS}" font-size="8.4">${bd}</text>`,
      `    <rect x="${x + 10}" y="${y + 36}" width="${cardW - 20}" height="3.2" rx="1.6" fill="#26334c"/>`,
      `    <rect x="${x + 10}" y="${y + 36}" width="${barW}" height="3.2" rx="1.6" fill="${tc.bar}"/>`,
      `    <text x="${x + 11}" y="${y + 49}" fill="#8e9fb8" font-family="${FONT_MONO}" font-size="7.7">${escapeXml(rk)}</text>`,
      `    <text x="${x + cardW - 9}" y="${y + 49}" text-anchor="end" fill="#d3bc8e" font-family="${FONT_MONO}" font-size="7.7" font-weight="600">${rightFoot}</text>`,
      `  </g>`
    ].join('\n');
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ${height}" width="960" height="${height}" role="img" aria-label="Akasha.cv Character Tops and Global Leaderboard Rankings">
  <rect x="1" y="1" width="958" height="${height - 2}" rx="12" fill="#232b3e" stroke="#8c7a5b" stroke-width="1.3"/>
  <rect x="5" y="5" width="950" height="${height - 10}" rx="9" fill="none" stroke="#d3bc8e" stroke-opacity="0.2" stroke-width="0.8"/>
  ${genshinCorners(960, height, '#d3bc8e', 9)}
  <rect x="26" y="1" width="140" height="2.5" fill="#68f0df"/>
  <polygon points="26,21 30,17 34,21 30,25" fill="#68f0df"/>
  <text x="42" y="24.5" fill="#d8faf5" font-family="${FONT_SANS}" font-size="10.1" font-weight="700" letter-spacing="1.35">AKASHA.CV GLOBAL CHARACTER TOPS · AUTO-SYNCED 2H</text>
  <rect x="652" y="11" width="212" height="19" rx="9.5" fill="#123e46" stroke="#68f0df" stroke-width="0.85"/>
  <text x="758" y="23.6" text-anchor="middle" fill="#9bfcf0" font-family="${FONT_MONO}" font-size="8.6" font-weight="700">${escapeXml(bestTxt)}</text>
  <text x="942" y="24.2" text-anchor="end" fill="#d3bc8e" font-family="${FONT_SANS}" font-size="9.6" font-weight="600">akasha.cv &gt;</text>
${cardsXml}
</svg>
`;
}

// ── 6. Pure-HTML README.md auto-sync blocks (zero Markdown tables, zero emojis) ──
export function buildReadmeProfileBlock(stats) {
  const uid = escapeXml(stats.genshinUID);
  const nick = escapeXml(stats.genshinNickname || 'Traveler');
  const card = /^https:\/\/enka\.network\/ui\/[A-Za-z0-9_]+\.png$/.test(stats.genshinNamecardUrl || '')
    ? stats.genshinNamecardUrl
    : '';

  const lines = [README_PROFILE_START, '<div align="center">'];
  if (card) {
    lines.push(
      `  <a href="https://enka.network/u/${encodeURIComponent(stats.genshinUID)}/"><img src="${card}" alt="Equipped Genshin Impact Namecard for ${nick}" width="100%" /></a>`
    );
  }
  lines.push(
    `  <a href="https://loxdpsy.github.io/loxdpsy/#genshin"><img src=".github/assets/traveler-stats.svg" alt="Genshin Impact Adventure Record for ${nick} (UID ${uid})" width="100%" /></a>`,
    '  <a href="https://loxdpsy.github.io/loxdpsy/#showcase"><img src=".github/assets/showcase-party.svg" alt="Equipped Character and Weapon Showcase" width="100%" /></a>',
    `  <a href="https://akasha.cv/profile/${encodeURIComponent(stats.akashaProfile || 'loxd_psy')}"><img src=".github/assets/akasha-tops.svg" alt="Akasha.cv Global Character Tops and Leaderboard Rankings" width="100%" /></a>`,
    '</div>',
    README_PROFILE_END
  );
  return lines.join('\n');
}

export function buildLivestreamCodesHeaderSvg(codes, now = new Date()) {
  const nowMs = now.getTime();
  const heading = escapeXml(clipText((codes?.codesHeading || 'Genshin Impact Redemption Codes').toUpperCase(), 38));
  const expMs = codes?.codesExpiresISO ? new Date(codes.codesExpiresISO).getTime() : NaN;
  const listedCodes = Array.isArray(codes?.livestreamCodes) ? codes.livestreamCodes : [];
  const validCodes = listedCodes.filter((item) => /^[A-Z0-9]{6,24}$/.test(String(item?.code || '').toUpperCase()));
  const status = String(codes?.codesStatus || '').toLowerCase();
  const isExpired = status === 'expired' || (Number.isFinite(expMs) && expMs <= nowMs);
  const isCommunityListedActive = status === 'active' && validCodes.length > 0 && Number.isFinite(expMs) && expMs > nowMs;
  const totalText = isCommunityListedActive
    ? codes?.codesTotalReward || `${validCodes.length} Codes`
    : isExpired ? 'No active codes' : 'Unverified listing';
  const total = escapeXml(clipText(totalText.toUpperCase(), 20));
  const validLabel = isExpired
    ? (Number.isFinite(expMs) && expMs > 0 && expMs <= nowMs ? 'EXPIRED · ' + fmtUtcShort(codes.codesExpiresISO) : 'NO ACTIVE CODES')
    : isCommunityListedActive ? 'VALID UNTIL ' + fmtUtcShort(codes.codesExpiresISO) : 'NOT VERIFIED';
  const pillFill = isExpired ? '#3a242c' : isCommunityListedActive ? '#182338' : '#352d1f';
  const pillStroke = isExpired ? '#8a5258' : isCommunityListedActive ? '#8c7a5b' : '#9b8350';
  const pillInk = isExpired ? '#f4c0bb' : isCommunityListedActive ? '#d3bc8e' : '#f0d27a';

  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 62" width="960" height="62" role="img" aria-label="' + heading + ' - ' + total + ' · Community listing; not independently verified by HoYoverse">',
    '  <rect x="1" y="1" width="958" height="60" rx="10" fill="#232b3e" stroke="#8c7a5b" stroke-width="1.3"/>',
    '  <rect x="5" y="5" width="950" height="52" rx="7" fill="none" stroke="#d3bc8e" stroke-opacity="0.18" stroke-width="0.75"/>',
    '  <rect x="26" y="1" width="164" height="2.6" rx="1.3" fill="#d3bc8e"/>',
    '  <path d="M9,19 L9,9 L19,9 M941,9 L951,9 L951,19" fill="none" stroke="#d3bc8e" stroke-width="1.15" stroke-opacity="0.8"/>',
    '  <path d="M31 14.5 L33.5 19.8 L38.8 22.2 L33.5 24.6 L31 29.9 L28.5 24.6 L23.2 22.2 L28.5 19.8 Z" fill="#a8e4ff" stroke="#537ab0" stroke-width="0.7"/>',
    '  <text x="46" y="26.2">',
    '    <tspan fill="#f2ece1" font-family="' + FONT_SERIF + '" font-size="13" font-weight="700" letter-spacing="0.8">' + heading + '</tspan>',
    '    <tspan dx="12" fill="#d3bc8e" font-family="' + FONT_MONO + '" font-size="10.4" font-weight="700">· ' + total + '</tspan>',
    '  </text>',
    '  <rect x="668" y="11" width="266" height="22" rx="11" fill="' + pillFill + '" stroke="' + pillStroke + '" stroke-width="0.9"/>',
    '  <text x="801" y="25.2" text-anchor="middle" fill="' + pillInk + '" font-family="' + FONT_MONO + '" font-size="9.4" font-weight="700">' + escapeXml(validLabel) + '</text>',
    '  <line x1="16" y1="39" x2="944" y2="39" stroke="#5b5241" stroke-width="0.85"/>',
    '  <text x="36" y="53" fill="#d3bc8e" font-family="' + FONT_SANS + '" font-size="8.9" font-weight="700" letter-spacing="1.45">COMMUNITY LISTING · NOT OFFICIAL</text>',
    '  <text x="286" y="53" fill="#d3bc8e" font-family="' + FONT_SANS + '" font-size="8.9" font-weight="700" letter-spacing="1.45">REWARDS</text>',
    '  <text x="856" y="53" text-anchor="middle" fill="#d3bc8e" font-family="' + FONT_SANS + '" font-size="8.9" font-weight="700" letter-spacing="1.45">HOYOVERSE GIFT LINK</text>',
    '</svg>',
    ''
  ].join('\n');
}

export function buildLivestreamCodeRowSvg(item, idx, total, isExpired = false) {
  const code = escapeXml(String(item?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 22) || 'CODE');
  // Preserve numeric thousands commas like 50,000 — only split list separators ", "
  const rawRew = String(item?.rewards || '×100 Primogems').replace(/,\s+/g, ' · ').replace(/\s+/g, ' ').trim();
  const rewards = escapeXml(clipText(rawRew, 58));
  const bg = idx % 2 === 0 ? '#1d2538' : '#222b40';
  const accent = isExpired ? '#6e7b91' : '#d3bc8e';
  const h = 48;
  const btn = isExpired
    ? '<rect x="786" y="10" width="142" height="28" rx="14" fill="#35232a" stroke="#784a50" stroke-width="1"/><text x="857" y="27.8" text-anchor="middle" fill="#e8b8b3" font-family="' + FONT_SANS + '" font-size="11" font-weight="700" letter-spacing="0.6">Ended</text>'
    : '<rect x="786" y="9.5" width="142" height="29" rx="14.5" fill="#ece5d8" stroke="#d3bc8e" stroke-width="1.2"/><circle cx="803.5" cy="24" r="8" fill="#3b4255"/><polygon points="801.5,20.5 807.5,24 801.5,27.5" fill="#ece5d8"/><text x="864" y="28" text-anchor="middle" fill="#2d3240" font-family="' + FONT_SANS + '" font-size="11.6" font-weight="700" letter-spacing="0.3">Redeem</text>';
  const strike = isExpired ? ' text-decoration="line-through"' : '';
  const codeColor = isExpired ? '#939fb4' : '#f4e4bd';
  const rewColor = isExpired ? '#8a96ac' : '#e6ebf4';

  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ' + h + '" width="960" height="' + h + '" role="img" aria-label="Redeem code ' + code + ': ' + rewards + '">',
    '  <defs>',
    '    <clipPath id="cr-rew-' + idx + '"><rect x="282" y="4" width="490" height="40"/></clipPath>',
    '  </defs>',
    '  <rect x="1" y="1" width="958" height="' + (h - 2) + '" rx="9" fill="' + bg + '" stroke="#7d6e54" stroke-width="1.2"/>',
    '  <rect x="4.5" y="4.5" width="951" height="' + (h - 9) + '" rx="6.5" fill="none" stroke="#d3bc8e" stroke-opacity="0.14" stroke-width="0.7"/>',
    '  <rect x="1" y="9" width="3.5" height="' + (h - 18) + '" rx="1.75" fill="' + accent + '"/>',
    '  <rect x="24" y="9.5" width="236" height="29" rx="6" fill="#131b2c" stroke="#6c614c" stroke-width="0.95"/>',
    '  <polygon points="39,24 43,20 47,24 43,28" fill="' + accent + '"/>',
    '  <text x="57" y="28.2" fill="' + codeColor + '" font-family="' + FONT_MONO + '" font-size="12.4" font-weight="700" letter-spacing="0.6"' + strike + '>' + code + '</text>',
    '  <g clip-path="url(#cr-rew-' + idx + ')">',
    '    <text x="286" y="28.2" fill="' + rewColor + '" font-family="' + FONT_SANS + '" font-size="12" font-weight="500">' + rewards + '</text>',
    '  </g>',
    '  ' + btn,
    '</svg>',
    ''
  ].join('\n');
}

export function buildLivestreamCodesEmptySvg(codes, now = new Date()) {
  const expiryMs = Date.parse(codes?.codesExpiresISO || '');
  const status = String(codes?.codesStatus || '').toLowerCase();
  const exp = Number.isFinite(expiryMs) && expiryMs <= now.getTime() && expiryMs > 0
    ? 'Expired ' + fmtUtcShort(codes.codesExpiresISO) + ' · ' : '';
  const isUnverified = status !== 'active' && status !== 'expired';
  const aria = isUnverified ? 'No active community-listed livestream codes' : 'No active livestream codes';
  const message = isUnverified
    ? 'Codes stay hidden until a community source lists active status and a future expiry; HoYoverse redemption is not verified.'
    : 'Codes refresh automatically on the next Special Program Livestream.';
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 48" width="960" height="48" role="img" aria-label="' + aria + '">',
    '  <rect x="1" y="1" width="958" height="46" rx="9" fill="#1d2538" stroke="#7d6e54" stroke-width="1.2"/>',
    '  <text x="480" y="28" text-anchor="middle" fill="#a9b6cb" font-family="' + FONT_SANS + '" font-size="11.8">' + escapeXml(exp) + escapeXml(message) + '</text>',
    '</svg>',
    ''
  ].join('\n');
}

export function buildReadmeCodesHtml(codes, now = new Date()) {
  if (!codes) return '';
  const nowMs = now.getTime();
  const heading = escapeXml(codes.codesHeading || 'Livestream Redemption Codes');
  const expMs = codes.codesExpiresISO ? new Date(codes.codesExpiresISO).getTime() : NaN;
  const list = (Array.isArray(codes.livestreamCodes) ? codes.livestreamCodes : []).slice(0, 6)
    .filter((item) => /^[A-Z0-9]{6,24}$/.test(String(item?.code || '').toUpperCase()));
  const status = String(codes.codesStatus || '').toLowerCase();
  const isCommunityListedActive = status === 'active' && list.length > 0
    && Number.isFinite(expMs) && expMs > nowMs;
  const displayList = isCommunityListedActive ? list : [];

  const lines = [
    '<div align="center">',
    '  <a href="https://loxdpsy.github.io/loxdpsy/#codes-panel"><img src=".github/assets/livestream-codes-header.svg" alt="' + heading + '" width="100%" /></a>',
    '  <p><em>Community listing; active status and expiry are not independently verified by HoYoverse.</em></p>'
  ];

  if (!displayList.length) {
    const alt = status === 'unverified' ? 'No active community-listed livestream codes' : 'No active livestream codes';
    lines.push(
      '  <a href="https://loxdpsy.github.io/loxdpsy/#codes-panel"><img src=".github/assets/code-row-empty.svg" alt="' + alt + '" width="100%" /></a>'
    );
  } else {
    displayList.forEach((c, i) => {
      const clean = String(c.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!clean) return;
      const href = 'https://genshin.hoyoverse.com/en/gift?code=' + encodeURIComponent(clean);
      lines.push(
        '  <a href="' + href + '"><img src=".github/assets/code-row-' + i + '.svg" alt="' + clean + ' - ' + escapeXml(c.rewards || 'In-game rewards') + '" width="100%" /></a>'
      );
    });
  }
  lines.push('</div>');
  return lines.join('\n');
}

export function buildReadmeCountdownsBlock({ codes }, now = new Date()) {
  const codesHtml = buildReadmeCodesHtml(codes, now);
  return [
    README_COUNTDOWNS_START,
    '<div align="center">',
    '  <a href="https://loxdpsy.github.io/loxdpsy/#livestream"><img src=".github/assets/countdowns-board.svg" alt="Genshin Impact Banners, Maintenance and Livestream Timers" width="100%" /></a>',
    '  <a href="https://loxdpsy.github.io/loxdpsy/#v73-phase-banners"><img src=".github/assets/resets-banners.svg" alt="Daily, Weekly and Monthly Resets plus Active and Chronicled Wish Banners" width="100%" /></a>',
    '  <a href="https://loxdpsy.github.io/loxdpsy/#calendar"><img src=".github/assets/event-calendar.svg" alt="Version 7.3 Event Calendar Timeline" width="100%" /></a>',
    '</div>',
    ...(codesHtml ? [codesHtml] : []),
    README_COUNTDOWNS_END
  ].join('\n');
}

export function replaceReadmeProfileBlock(readme, stats, { force = false } = {}) {
  const s = readme.indexOf(README_PROFILE_START);
  const e = readme.indexOf(README_PROFILE_END);
  if (s === -1 || e === -1 || e < s) return { updated: false, readme };
  const next = buildReadmeProfileBlock(stats);
  const cur = readme.slice(s, e + README_PROFILE_END.length);
  if (!force && cur.trim() === next.trim()) return { updated: false, readme };
  return { updated: true, readme: readme.slice(0, s) + next + readme.slice(e + README_PROFILE_END.length) };
}

export function replaceReadmeCountdownsBlock(readme, data, { now = new Date(), force = false } = {}) {
  const s = readme.indexOf(README_COUNTDOWNS_START);
  const e = readme.indexOf(README_COUNTDOWNS_END);
  if (s === -1 || e === -1 || e < s) return { updated: false, readme };
  const cur = readme.slice(s, e + README_COUNTDOWNS_END.length);
  let next = buildReadmeCountdownsBlock(data, now);

  // Partial-outage preservation: keep previous HTML codes table if codes fetch returned null
  if (!data.codes) {
    const prevCodes = /\n(<div align="center">\s*<a[^>]*>\s*<img src="\.github\/assets\/livestream-codes-header\.svg"[\s\S]*?<\/div>)\n<!-- GENSHIN-COUNTDOWNS:END -->/.exec(cur);
    if (prevCodes) {
      next = next.replace(README_COUNTDOWNS_END, `${prevCodes[1]}\n${README_COUNTDOWNS_END}`);
    }
  }
  if (!force && cur.trim() === next.trim()) return { updated: false, readme };
  return { updated: true, readme: readme.slice(0, s) + next + readme.slice(e + README_COUNTDOWNS_END.length) };
}

function stripSvgSyncStamp(svg) {
  return String(svg || '').replace(/Synced [^<]+UTC/g, '').trim();
}

async function writeSvgIfChanged(filename, content, { ignoreStamp = false, dryRun = false, force = false } = {}) {
  // Profile README removed — skip regenerating unused .github/assets/*.svg cards when README.md is absent.
  try { await fs.access(README_PATH); } catch { return false; }
  const target = path.join(ASSETS_DIR, filename);
  let prev = '';
  try { prev = await fs.readFile(target, 'utf8'); } catch { prev = ''; }
  const same = ignoreStamp
    ? stripSvgSyncStamp(prev) === stripSvgSyncStamp(content)
    : prev.trim() === content.trim();
  if (same && !force) return false;
  if (!dryRun) {
    await fs.mkdir(ASSETS_DIR, { recursive: true });
    await fs.writeFile(target, content, 'utf8');
  }
  return true;
}

// Extract existing fallback fields from index.html for partial-outage SVG rebuilds
function readConfigString(html, key) {
  const m = new RegExp(`${key}:\\s*(['"\`])((?:\\\\.|(?!\\1).)*)\\1`).exec(html);
  if (!m) return '';
  try { return m[1] === '"' ? JSON.parse(`"${m[2]}"`) : m[2]; } catch { return m[2]; }
}

function syncGenshinDocumentTitle(html) {
  const version = readConfigString(html, 'currentVersion').trim();
  if (!version) return html;
  const title = `Хайтэм? · Genshin Impact Live Station (v${version})`;
  const titleTag = /<title\b[^>]*>[\s\S]*?<\/title>/i.exec(html);
  return titleTag ? html.replace(titleTag[0], `<title>${escapeXml(title)}</title>`) : html;
}

function readConfigNumber(html, key) {
  const match = new RegExp(`\\b${key}\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`).exec(html);
  return match ? Number(match[1]) : NaN;
}

function readConfigCodes(html) {
  const start = html.indexOf(CODES_START);
  const end = html.indexOf(CODES_END, start);
  if (start < 0 || end < 0) return [];
  const section = html.slice(start, end);
  const codes = [];
  const pattern = /\bcode:\s*"([A-Z0-9]{6,24})"/g;
  let match;
  while ((match = pattern.exec(section)) !== null) codes.push(match[1]);
  return codes;
}

function preserveCodeDatesWhenUnchanged(html, data, now = new Date()) {
  const incoming = (data?.livestreamCodes || []).map((item) => String(item?.code || '').toUpperCase()).sort();
  const existing = readConfigCodes(html).sort();
  if (!incoming.length || incoming.length !== existing.length || incoming.some((code, index) => code !== existing[index])) return data;
  if (!data.codesExpiresISO) {
    const previousExpiry = readConfigString(html, 'codesExpiresISO');
    const expiryMs = Date.parse(previousExpiry);
    if (Number.isFinite(expiryMs) && expiryMs > now.getTime()) data.codesExpiresISO = previousExpiry;
  }
  if (!data.codesAiredISO) {
    const previousAired = readConfigString(html, 'codesAiredISO');
    const airedMs = Date.parse(previousAired);
    if (Number.isFinite(airedMs) && airedMs <= now.getTime() && now.getTime() - airedMs <= 14 * 86400000) data.codesAiredISO = previousAired;
  }
  return data;
}

function configSegment(html) {
  const start = html.indexOf('const CONFIG = {');
  const end = html.indexOf(ENKA_START, start);
  return start >= 0 && end > start ? { start, end, text: html.slice(start, end) } : null;
}

function replaceConfigString(html, key, value) {
  const config = configSegment(html);
  if (!config) return html;
  const propertyIndex = config.text.indexOf(`${key}:`);
  if (propertyIndex < 0) return html;
  const newline = String.fromCharCode(10);
  const lineStart = config.text.lastIndexOf(newline, propertyIndex) + 1;
  const nextNewline = config.text.indexOf(newline, propertyIndex);
  const lineEnd = nextNewline < 0 ? config.text.length : nextNewline;
  const line = config.text.slice(lineStart, lineEnd);
  const colon = line.indexOf(':');
  if (colon < 0) return html;
  const comma = line.trimEnd().endsWith(',') ? ',' : '';
  const replacement = `${line.slice(0, colon + 1)} ${JSON.stringify(String(value ?? ''))}${comma}`;
  const nextConfig = config.text.slice(0, lineStart) + replacement + config.text.slice(lineEnd);
  return html.slice(0, config.start) + nextConfig + html.slice(config.end);
}

function replaceConfigArray(html, key, values) {
  const config = configSegment(html);
  if (!config) return html;
  const property = `${key}:`;
  const propertyIndex = config.text.indexOf(property);
  if (propertyIndex < 0) return html;
  const open = config.text.indexOf('[', propertyIndex + property.length);
  const close = config.text.indexOf('],', open);
  if (open < 0 || close < 0) return html;
  const newline = String.fromCharCode(10);
  const lineStart = config.text.lastIndexOf(newline, propertyIndex) + 1;
  const replacement = `${config.text.slice(lineStart, propertyIndex)}${key}: ${JSON.stringify(values)},`;
  const nextConfig = config.text.slice(0, lineStart) + replacement + config.text.slice(close + 2);
  return html.slice(0, config.start) + nextConfig + html.slice(config.end);
}

function comparePatchVersions(a, b) {
  const parse = (value) => {
    const parts = String(value || '').split('.');
    if (parts.length !== 2 || parts.some((part) => !/^[0-9]+$/.test(part))) return null;
    return parts.map(Number);
  };
  const left = parse(a);
  const right = parse(b);
  if (!left) return right ? -1 : 0;
  if (!right) return 1;
  return left[0] - right[0] || left[1] - right[1];
}

export function syncVersionMetadata(html, banner, now = new Date()) {
  // Version fields are security/release-sensitive; only an explicitly marked official announcement may update them.
  if (banner?.authoritative !== true) return { html, updated: false };
  const version = String(banner?.bannerVersion || '').trim();
  const releaseDate = String(banner?.versionReleaseDate || '').trim();
  if (version.split('.').length !== 2 || version.split('.').some((part) => !/^[0-9]+$/.test(part))
    || !/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(releaseDate)) {
    return { html, updated: false };
  }
  const releaseMs = Date.parse(`${releaseDate}T00:00:00Z`);
  const releaseDay = new Date(releaseMs);
  if (!Number.isFinite(releaseMs) || releaseDay.toISOString().slice(0, 10) !== releaseDate) return { html, updated: false };
  const currentVersion = readConfigString(html, 'currentVersion');
  const nextVersion = readConfigString(html, 'nextVersion');
  if (comparePatchVersions(version, currentVersion) <= 0) return { html, updated: false };

  let next = html;
  const utcToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (releaseMs > utcToday) {
    next = replaceConfigString(next, 'nextVersion', version);
    next = replaceConfigString(next, 'nextVersionDate', releaseDate);
    next = replaceConfigString(next, 'nextVersionDateStatus', 'confirmed');
    if (nextVersion !== version) {
      next = replaceConfigString(next, 'nextVersionName', `Version ${version} — Details pending`);
      next = replaceConfigArray(next, 'nextVersionNotes', []);
    }
  } else if (utcToday >= releaseMs && nextVersion === version) {
    const nextName = readConfigString(html, 'nextVersionName');
    next = replaceConfigString(next, 'currentVersion', version);
    next = replaceConfigString(next, 'currentVersionName', nextName.startsWith(`Version ${version}`) ? nextName : `Version ${version}`);
    next = replaceConfigString(next, 'currentVersionDate', releaseDate);
    next = replaceConfigArray(next, 'currentVersionNotes', []);
    next = replaceConfigString(next, 'nextVersion', 'TBA');
    next = replaceConfigString(next, 'nextVersionName', 'Next version not announced');
    next = replaceConfigString(next, 'nextVersionDate', '');
    next = replaceConfigString(next, 'nextVersionDateStatus', 'unannounced');
    next = replaceConfigArray(next, 'nextVersionNotes', []);
  }
  next = syncGenshinDocumentTitle(next);
  return { html: next, updated: next !== html };
}

export function readVersionEvents(html) {
  const start = html.indexOf(EVENTS_START);
  const end = html.indexOf(EVENTS_END, start);
  if (start < 0 || end < 0) return null;
  const section = html.slice(start, end);
  const property = section.indexOf('versionEvents:');
  const open = section.indexOf('[', property);
  const close = section.lastIndexOf(']');
  if (property < 0 || open < 0 || close < open) return null;
  try {
    const events = JSON.parse(section.slice(open, close + 1));
    return Array.isArray(events) && events.every((event) => event && typeof event.name === 'string'
      && toEventIsoDay(event.start) && toEventIsoDay(event.end)) ? events : null;
  } catch {
    return null;
  }
}

// ── Network loaders ──
export function parseArgs(argv) {
  const opts = {
    uid: '', dryRun: false, force: false,
    skipEnka: false, skipEvents: false,
    skipBanner: false, skipMaintenance: false, skipCodes: false,
    mockFile: '', bannerMockFile: '', maintMockFile: '', codesMockFile: ''
  };
  for (const arg of argv) {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--skip-enka') opts.skipEnka = true;
    else if (arg === '--skip-events') opts.skipEvents = true;
    else if (arg === '--skip-banner') opts.skipBanner = true;
    else if (arg === '--skip-maintenance') opts.skipMaintenance = true;
    else if (arg === '--skip-codes') opts.skipCodes = true;
    else if (arg.startsWith('--uid=')) opts.uid = arg.slice(6).trim();
    else if (arg.startsWith('--mock-file=')) opts.mockFile = arg.slice(12).trim();
    else if (arg.startsWith('--banner-mock-file=')) opts.bannerMockFile = arg.slice(19).trim();
    else if (arg.startsWith('--maint-mock-file=')) opts.maintMockFile = arg.slice(18).trim();
    else if (arg.startsWith('--codes-mock-file=')) opts.codesMockFile = arg.slice(18).trim();
  }
  return opts;
}

function waitForRetry(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function retryDelay(response, attempt, baseMs) {
  const header = response?.headers?.get?.('retry-after');
  const seconds = Number(header);
  const retryAfterMs = Number.isFinite(seconds) && seconds > 0
    ? seconds * 1000
    : (header && Number.isFinite(Date.parse(header)) ? Math.max(0, Date.parse(header) - Date.now()) : 0);
  return Math.min(5000, Math.max(baseMs * (2 ** (attempt - 1)), retryAfterMs));
}

export async function fetchFirstValidated(providers, {
  fetchImpl = globalThis.fetch,
  maxAttempts = MAX_FETCH_ATTEMPTS,
  timeoutMs = TIMEOUT_MS,
  retryDelayMs = RETRY_BASE_MS,
  wait = waitForRetry
} = {}) {
  const history = [];
  const defaultAttempts = Math.max(1, Math.min(4, Math.floor(Number(maxAttempts) || MAX_FETCH_ATTEMPTS)));
  for (const provider of providers || []) {
    if (!provider?.url || typeof fetchImpl !== 'function') continue;
    const requestedAttempts = Number(provider.maxAttempts);
    const attempts = Number.isFinite(requestedAttempts) && requestedAttempts > 0
      ? Math.max(1, Math.min(4, Math.floor(requestedAttempts)))
      : defaultAttempts;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      let response = null;
      try {
        const format = provider.format || 'text';
        const headers = {
          'User-Agent': USER_AGENT,
          Accept: format === 'json' ? 'application/json' : 'text/html,application/xhtml+xml',
          ...(provider.headers || {})
        };
        response = await fetchImpl(provider.url, {
          headers,
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(timeoutMs)
            : undefined
        });
        if (!response?.ok) {
          const status = Number(response?.status) || 0;
          const transient = status === 408 || status === 424 || status === 425 || status === 429 || status >= 500 || status === 0;
          history.push({ provider: provider.name || provider.url, url: provider.url, attempt, status, valid: false });
          if (transient && attempt < attempts) {
            await wait(retryDelay(response, attempt, retryDelayMs));
            continue;
          }
          break;
        }
        const requestedLimit = Number(provider.maxBytes);
        const maxBytes = Number.isFinite(requestedLimit) && requestedLimit > 0
          ? Math.min(MAX_RESPONSE_BYTES, Math.floor(requestedLimit))
          : MAX_RESPONSE_BYTES;
        const declaredBytes = Number(response?.headers?.get?.('content-length'));
        if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
          throw new Error(`response body exceeds ${maxBytes}-byte limit`);
        }
        const body = await response.text();
        if (Buffer.byteLength(String(body || ''), 'utf8') > maxBytes) {
          throw new Error(`response body exceeds ${maxBytes}-byte limit`);
        }
        if (!String(body || '').trim()) throw new Error('empty response body');
        const payload = format === 'json' ? JSON.parse(body) : body;
        const value = provider.parse ? await provider.parse(payload, body) : payload;
        const valid = provider.validate ? await provider.validate(value, payload) : value !== null && value !== undefined;
        if (!valid) throw new Error('payload failed schema validation');
        history.push({ provider: provider.name || provider.url, url: provider.url, attempt, status: response.status, valid: true });
        return { source: provider.name || provider.url, url: provider.url, value, payload, attempts: history };
      } catch (error) {
        history.push({
          provider: provider.name || provider.url,
          url: provider.url,
          attempt,
          status: Number(response?.status) || 0,
          valid: false,
          error: String(error?.message || error)
        });
        if (attempt < attempts) await wait(retryDelay(response, attempt, retryDelayMs));
      }
    }
  }
  return { source: '', url: '', value: null, payload: null, attempts: history };
}

export function decodeGithubContentsPayload(payload) {
  if (payload?.encoding !== 'base64' || typeof payload.content !== 'string') return payload;
  try {
    const base64 = payload.content.split(String.fromCharCode(10)).join('').split(String.fromCharCode(13)).join('');
    return JSON.parse(Buffer.from(base64, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

export function enkaDocsFallbackProvider(url, validate) {
  const prefix = 'https://raw.githubusercontent.com/EnkaNetwork/API-docs/';
  if (!String(url).startsWith(prefix)) return null;
  const parts = String(url).slice(prefix.length).split('/');
  if (!['master', 'main'].includes(parts[0]) || parts.length < 2) return null;
  const ref = parts.shift();
  const relative = parts.map(encodeURIComponent).join('/');
  return {
    name: 'EnkaNetwork API docs via GitHub Contents API',
    url: `https://api.github.com/repos/EnkaNetwork/API-docs/contents/${relative}?ref=${encodeURIComponent(ref)}`,
    format: 'json',
    headers: { Accept: 'application/vnd.github+json' },
    parse: decodeGithubContentsPayload,
    validate
  };
}

async function fetchJsonSafe(url, { validate = (payload) => payload && typeof payload === 'object' && !Array.isArray(payload), fallbackProviders = [], fetchOptions = {} } = {}) {
  const primary = { name: url, url, format: 'json', validate };
  const providers = [primary, ...fallbackProviders];
  const githubFallback = enkaDocsFallbackProvider(url, validate);
  if (githubFallback && !providers.some((provider) => provider.url === githubFallback.url)) providers.push(githubFallback);
  const result = await fetchFirstValidated(providers, fetchOptions);
  return result.value;
}

async function fetchHtmlSource(url, mockFile, { name = url, parse, validate = (value) => value !== null && value !== undefined } = {}) {
  if (mockFile) {
    try {
      const payload = await fs.readFile(mockFile, 'utf8');
      const value = await parse(payload);
      const valid = await validate(value, payload);
      return valid
        ? { source: 'mock file', url: mockFile, value, payload, attempts: [] }
        : { source: '', url: '', value: null, payload, attempts: [{ provider: 'mock file', url: mockFile, valid: false, error: 'payload failed schema validation' }] };
    } catch (error) {
      return { source: '', url: '', value: null, payload: null, attempts: [{ provider: 'mock file', url: mockFile, valid: false, error: String(error?.message || error) }] };
    }
  }
  return fetchFirstValidated([{ name, url, format: 'text', parse, validate }]);
}

function fetchFailureDetail(result) {
  const last = result?.attempts?.at(-1);
  if (!last) return 'no valid response';
  return last.error || (last.status ? `HTTP ${last.status}` : 'request failed');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const now = new Date();
  const uid = (opts.uid || process.env.GENSHIN_UID || '').trim();
  let html = await fs.readFile(INDEX_PATH, 'utf8');
  let readme = null;
  try { readme = await fs.readFile(README_PATH, 'utf8'); } catch { readme = null; }

  const changed = [];
  let latestStats = null;
  let latestShowcase = null;
  let latestAkasha = null;
  let latestBanner = null;
  let latestMaint = null;
  let latestLivestream = null;
  let latestCodes = null;

  // ── 1. Enka.Network Profile + Full Showcase ──
  if (opts.skipEnka) {
    console.log('Enka.Network sync skipped by --skip-enka.');
  } else if (!uid) {
    console.log('GENSHIN_UID not set — skipping Enka.Network sync.');
  } else if (!/^\d{9,10}$/.test(uid)) {
    console.error(`Invalid GENSHIN_UID format ("${uid}"). Expected 9 or 10 digits.`);
    process.exit(1);
  } else {
    let enkaPayload = null;
    if (opts.mockFile) {
      try {
        const mockPayload = JSON.parse(await fs.readFile(opts.mockFile, 'utf8'));
        if (isValidEnkaPayload(mockPayload)) enkaPayload = mockPayload;
        else console.warn('Enka mock payload failed schema validation — keeping existing profile.');
      } catch (error) {
        console.warn(`Enka mock file could not be read (${error.message}) — keeping existing profile.`);
      }
    } else {
      const result = await fetchFirstValidated([{
        name: 'Enka.Network',
        url: `https://enka.network/api/uid/${encodeURIComponent(uid)}`,
        format: 'json',
        validate: isValidEnkaPayload
      }], { timeoutMs: TIMEOUT_MS });
      enkaPayload = result.value;
      if (!enkaPayload) {
        const lastAttempt = result.attempts.at(-1);
        const detail = lastAttempt?.error || (lastAttempt?.status ? `HTTP ${lastAttempt.status}` : 'no valid response');
        console.warn(`Enka.Network sync skipped (${detail}) — keeping existing profile.`);
      }
    }

    if (enkaPayload) {
      const prevCard = readConfigString(html, 'genshinNamecardUrl');
      let resolvedCard = '';
      if (!opts.mockFile && enkaPayload?.playerInfo?.nameCardId) {
        const ncMap = await fetchJsonSafe(NAMECARDS_URL, { validate: (payload) => payload && typeof payload === 'object' && !Array.isArray(payload) });
        const icon = ncMap?.[String(enkaPayload.playerInfo.nameCardId)]?.icon;
        if (typeof icon === 'string' && /^[A-Za-z0-9_]+$/.test(icon)) {
          resolvedCard = `https://enka.network/ui/${icon}.png`;
        }
      }
      const stats = normalizePlayerInfo(uid, enkaPayload, { namecardUrl: resolvedCard || prevCard, syncedAt: now.toISOString() });
      latestStats = stats;
      console.log(`Enka OK: ${stats.genshinNickname} (${stats.genshinRegion}) AR ${stats.genshinAR} · WL ${stats.genshinWorldLevel} · Ach ${stats.genshinAchievements}`);
      if (hasMarkerPair(html, ENKA_START, ENKA_END)) {
        const r = replaceEnkaBlock(html, stats, { force: opts.force });
        if (r.updated) { html = r.html; changed.push('index.html:ENKA'); }
      } else {
        console.warn('Enka profile markers are missing — leaving the saved profile untouched.');
      }

      if (Array.isArray(enkaPayload.avatarInfoList) && enkaPayload.avatarInfoList.length
        && hasMarkerPair(html, SHOWCASE_START, SHOWCASE_END)) {
        try {
          const [avatarsMeta, locs] = opts.mockFile
            ? [{}, {}]
            : await Promise.all([
                fetchJsonSafe(AVATARS_URL, { validate: (payload) => payload && typeof payload === 'object' && !Array.isArray(payload) }),
                fetchJsonSafe(LOCS_URL, { validate: (payload) => payload && typeof payload === 'object' && !Array.isArray(payload) })
              ]);
          const normalized = normalizeShowcaseAvatars(enkaPayload, avatarsMeta || {}, locs?.en || {});
          if (normalized.length) {
            latestShowcase = normalized;
            const hr = archivePreviousBuildsBlock(html, normalized, { force: opts.force });
            if (hr.updated) { html = hr.html; changed.push('index.html:BUILD_HISTORY'); }
            const sr = replaceShowcaseBlock(html, normalized, { force: opts.force });
            if (sr.updated) { html = sr.html; changed.push('index.html:SHOWCASE'); }
          }
        } catch (error) {
          console.warn(`Showcase sync skipped (${error.message}) — keeping saved showcase.`);
        }
      }
    }
  }

  // ── 1b. Akasha.cv Leaderboard Rankings (prefer Enka-linked alias e.g. loxd_psy, fall back to numeric UID) ──
  if (!opts.skipEnka && !opts.mockFile && hasMarkerPair(html, AKASHA_START, AKASHA_END)) {
    const akProfile = (process.env.AKASHA_PROFILE || readConfigString(html, 'akashaProfile') || uid).trim();
    const candidates = akProfile && akProfile !== uid ? [akProfile, uid] : [uid];
    for (const target of candidates) {
      try {
        const akData = await fetchJsonSafe(`${AKASHA_API_BASE}/${encodeURIComponent(target)}`, {
          validate: (payload) => Array.isArray(payload?.data)
        });
        const rankings = normalizeAkashaRankings(akData);
        if (rankings.length) {
          latestAkasha = rankings;
          console.log(`Akasha OK (${target}): ${rankings.length} ranked builds (best: ${rankings[0].name} Top ${rankings[0].topPct}%)`);
          if (hasMarkerPair(html, AKASHA_START, AKASHA_END)) {
            const ar = replaceAkashaBlock(html, rankings, { force: opts.force });
            if (ar.updated) { html = ar.html; changed.push('index.html:AKASHA'); }
          }
          break;
        }
      } catch (err) {
        console.warn(`Akasha sync attempt for "${target}" skipped (${err.message}).`);
      }
    }
  }

  // ── 2. Banner Countdown ──
  if (!opts.skipBanner) {
    const result = await fetchHtmlSource(GENGAMER_BANNER_URL, opts.bannerMockFile, {
      name: 'Gengamer banner countdown',
      parse: (payload) => parseGengamerBannerHtml(payload, now),
      validate: (value) => isValidBannerData(value, now)
    });
    const parsed = result.value;
    if (parsed) {
      latestBanner = parsed;
      console.log(`Banner OK: "${parsed.bannerTitle}" (${parsed.bannerSubtitle || '—'}) -> NA ${parsed.bannerTimesISO.america} via ${result.source}`);
      if (hasMarkerPair(html, BANNER_START, BANNER_END)) {
        const r = replaceBannerBlock(html, parsed, { force: opts.force });
        if (r.updated) { html = r.html; changed.push('index.html:BANNER'); }
      } else {
        console.warn('Banner markers are missing — leaving saved banner data untouched.');
      }
      // Version metadata is intentionally not changed from this community countdown feed.
    } else {
      console.warn(`Banner sync skipped (${fetchFailureDetail(result)}) — keeping saved banner data.`);
    }
  }

  // ── 3. Maintenance Countdown ──
  if (!opts.skipMaintenance) {
    const result = await fetchHtmlSource(GENGAMER_MAINT_URL, opts.maintMockFile, {
      name: 'Gengamer maintenance countdown',
      parse: (payload) => parseGengamerMaintenanceHtml(payload, now),
      validate: (value) => isValidMaintenanceData(value, now)
    });
    let parsed = result.value;
    if (parsed && latestBanner?.serversLive) parsed = applyEarlyReopenToMaintenance(parsed, now);
    if (parsed) {
      parsed = preserveEarlyMaintenanceEnd(parsed, {
        maintenanceStartISO: readConfigString(html, 'maintenanceStartISO'),
        maintenanceEndISO: readConfigString(html, 'maintenanceEndISO'),
        maintenanceNote: readConfigString(html, 'maintenanceNote')
      });
      latestMaint = parsed;
      if (hasMarkerPair(html, MAINT_START, MAINT_END)) {
        const mr = replaceMaintenanceBlock(html, parsed, { force: opts.force });
        console.log(`Maintenance OK: "${parsed.maintenanceTitle}" -> ${parsed.maintenanceStartISO} (${parsed.maintenanceRewards}) via ${result.source}`);
        if (mr.updated) { html = mr.html; changed.push('index.html:MAINTENANCE'); }
      }
    } else {
      console.warn(`Maintenance sync skipped (${fetchFailureDetail(result)}) — keeping saved maintenance data.`);
    }
  }

  // ── 4. Livestream Countdown & Redemption Codes ──
  if (!opts.skipCodes) {
    const result = await fetchHtmlSource(GENGAMER_LIVESTREAM_URL, opts.codesMockFile, {
      name: 'Gengamer livestream and codes',
      parse: (payload) => parseGengamerHtml(payload, now),
      validate: (value) => isValidLivestreamData(value, now)
    });
    const parsed = result.value;
    if (parsed) {
      if (isValidLivestreamDate(parsed, now)) {
        latestLivestream = parsed;
        console.log(`Livestream OK: "${parsed.livestreamLabel}" -> ${parsed.livestreamISO} via ${result.source}`);
        if (hasMarkerPair(html, LIVESTREAM_START, LIVESTREAM_END)) {
          const lr = replaceLivestreamBlock(html, parsed, { force: opts.force });
          if (lr.updated) { html = lr.html; changed.push('index.html:LIVESTREAM'); }
        }
      }
      if (isValidCodesData(parsed, now)) {
        const codeData = preserveCodeDatesWhenUnchanged(html, { ...parsed, livestreamCodes: parsed.livestreamCodes.map((item) => ({ ...item })) }, now);
        latestCodes = codeData;
        console.log(`Codes OK: ${codeData.livestreamCodes.map((item) => item.code).join(', ')} via ${result.source}`);
        if (hasMarkerPair(html, CODES_START, CODES_END)) {
          const cr = replaceCodesBlock(html, codeData, { force: opts.force });
          if (cr.updated) { html = cr.html; changed.push('index.html:CODES'); }
        }
      }
    } else {
      console.warn(`Livestream/codes sync skipped (${fetchFailureDetail(result)}) — keeping saved timer and codes.`);
    }

    // Community-maintained codes are a fallback only; their calendar data never drives version metadata.
    const shouldTryCommunityFallback = !latestCodes
      || (String(latestCodes.codesStatus || '').toLowerCase() === 'unverified'
        && (latestCodes.livestreamCodes || []).length === 0);
    if (shouldTryCommunityFallback && !opts.codesMockFile) {
      const codeResult = await fetchFirstValidated([{
        name: 'Ennead active codes (community fallback)',
        url: ENNEAD_CODES_URL,
        format: 'json',
        parse: (payload) => normalizeEnneadCodes(payload, now),
        validate: (value) => isValidCodesData(value, now)
      }], { timeoutMs: TIMEOUT_MS });
      if (codeResult.value) {
        const codeData = preserveCodeDatesWhenUnchanged(html, codeResult.value, now);
        latestCodes = codeData;
        console.log(`Codes OK: ${codeData.livestreamCodes.map((item) => item.code).join(', ')} via ${codeResult.source}`);
        if (hasMarkerPair(html, CODES_START, CODES_END)) {
          const cr = replaceCodesBlock(html, codeData, { force: opts.force });
          if (cr.updated) { html = cr.html; changed.push('index.html:CODES'); }
        }
      } else {
        console.warn(`Codes fallback skipped (${fetchFailureDetail(codeResult)}) — keeping saved codes.`);
      }
    }
  }

  // ── 5. Regenerate strict-layout SVG cards & pure-HTML README blocks ──
  if (latestStats) {
    if (await writeSvgIfChanged('traveler-stats.svg', buildTravelerStatsSvg(latestStats), { ignoreStamp: true, dryRun: opts.dryRun, force: opts.force })) {
      changed.push('traveler-stats.svg');
    }
  }
  if (latestShowcase?.length) {
    if (await writeSvgIfChanged('showcase-party.svg', buildShowcasePartySvg(latestShowcase), { dryRun: opts.dryRun, force: opts.force })) {
      changed.push('showcase-party.svg');
    }
  }
  if (latestAkasha?.length) {
    if (await writeSvgIfChanged('akasha-tops.svg', buildAkashaTopsSvg(latestAkasha), { dryRun: opts.dryRun, force: opts.force })) {
      changed.push('akasha-tops.svg');
    }
  }
  {
    const fallbackBanner = latestBanner || {
      bannerSubtitle: readConfigString(html, 'bannerSubtitle'),
      bannerTitle: readConfigString(html, 'bannerTitle'),
      bannerReleaseNote: readConfigString(html, 'bannerReleaseNote'),
      bannerTimesISO: {
        america: readConfigString(html, 'america'),
        europe: readConfigString(html, 'europe'),
        asia: readConfigString(html, 'asia')
      }
    };
    const fallbackMaint = latestMaint || {
      maintenanceTitle: readConfigString(html, 'maintenanceTitle'),
      maintenanceStartISO: readConfigString(html, 'maintenanceStartISO'),
      maintenanceEndISO: readConfigString(html, 'maintenanceEndISO'),
      maintenanceDurationMin: readConfigNumber(html, 'maintenanceDurationMin'),
      maintenanceRewards: readConfigString(html, 'maintenanceRewards'),
      maintenanceNote: readConfigString(html, 'maintenanceNote')
    };
    const fallbackStream = latestLivestream || {
      livestreamLabel: readConfigString(html, 'livestreamLabel'),
      livestreamISO: readConfigString(html, 'livestreamISO'),
      livestreamDurationMin: 90,
      livestreamNote: readConfigString(html, 'livestreamNote')
    };
    const boardSvg = buildCountdownsBoardSvg({
      banner: fallbackBanner,
      maintenance: fallbackMaint,
      livestream: fallbackStream,
      currentVersion: readConfigString(html, 'currentVersion'),
      nextVersion: readConfigString(html, 'nextVersion'),
      nextVersionName: readConfigString(html, 'nextVersionName'),
      nextVersionDate: readConfigString(html, 'nextVersionDate'),
      nextVersionDateStatus: readConfigString(html, 'nextVersionDateStatus')
    }, now);
    if (await writeSvgIfChanged('countdowns-board.svg', boardSvg, { dryRun: opts.dryRun, force: opts.force })) {
      changed.push('countdowns-board.svg');
    }
  }
  // ── 4b. Auto-sync exact Profile Views from guns.lol/loxdpsy (pure GitHub Actions) ──
  const gunsUser = String(process.env.GUNS_USERNAME || 'loxdpsy').trim();
  const validGunsUser = /^[A-Za-z0-9_.-]{2,32}$/.test(gunsUser);
  const hasValidGunsMarkers = hasGunsViewsMarkers(html);
  if (!opts.mockFile && validGunsUser && hasValidGunsMarkers) {
    const result = await fetchFirstValidated([{
      name: `guns.lol @${gunsUser}`,
      url: `https://guns.lol/${encodeURIComponent(gunsUser)}`,
      format: 'text',
      maxAttempts: MAX_FETCH_ATTEMPTS,
      parse: parseGunsViews,
      validate: isValidGunsViews,
      headers: { Accept: 'text/html,application/xhtml+xml' }
    }], { timeoutMs: 15000 });
    const gViews = result.value;
    if (isValidGunsViews(gViews)) {
      const updatedViews = replaceGunsViews(html, gViews, now.toISOString().slice(0, 10), { force: opts.force });
      if (updatedViews.updated) {
        html = updatedViews.html;
        changed.push('index.html:GUNS_VIEWS');
      }
      console.log(`guns.lol OK: @${gunsUser} = ${gViews} views`);
    } else {
      console.warn(`guns.lol sync skipped (${fetchFailureDetail(result)}) — keeping saved view count.`);
    }
  } else if (!opts.mockFile && validGunsUser && !hasValidGunsMarkers) {
    console.warn('guns.lol sync skipped (view markers are incomplete) — leaving saved count untouched.');
  }

  // ── 6. Auto-sync event entries: official HoYoLAB first, community mirror as failover.
  // The fallback only merges event rows; it never changes current/next version metadata. ──
  let latestEvents = readVersionEvents(html) || DEFAULT_VERSION_EVENTS;
  let latestEventSource = readConfigString(html, 'eventsSource') || 'Saved calendar data';
  if (!opts.skipEvents && !opts.mockFile && hasMarkerPair(html, EVENTS_START, EVENTS_END)) {
    const existing = latestEvents;
    const eventResult = await fetchFirstValidated([
      {
        name: 'HoYoLAB Global announcements',
        url: HOYOLAB_ANN_URL,
        format: 'json',
        validate: hasValidHoyolabEvents
      },
      {
        name: 'Ennead calendar (community fallback)',
        url: ENNEAD_CALENDAR_URL,
        format: 'json',
        validate: hasValidEnneadCalendar
      }
    ], { timeoutMs: TIMEOUT_MS });
    if (eventResult.value) {
      const fromHoyolab = eventResult.source === 'HoYoLAB Global announcements';
      const merged = fromHoyolab
        ? normalizeHoyolabEvents(eventResult.value, existing)
        : normalizeEnneadEvents(eventResult.value, existing);
      if (merged.length) {
        latestEvents = merged;
        latestEventSource = eventResult.source;
        const er = replaceEventsBlock(html, merged, { now, source: latestEventSource, force: opts.force });
        console.log(`Events OK: ${merged.length} calendar entries via ${latestEventSource}`);
        if (er.updated) { html = er.html; changed.push('index.html:EVENTS'); }
      } else {
        console.warn(`Events sync skipped (${eventResult.source} returned no usable entries) — keeping saved calendar data.`);
      }
    } else {
      console.warn(`Events sync skipped (${fetchFailureDetail(eventResult)}) — keeping saved calendar data.`);
    }
  } else if (!opts.skipEvents && !opts.mockFile && !hasMarkerPair(html, EVENTS_START, EVENTS_END)) {
    console.warn('Event markers are missing — keeping saved calendar data.');
  }

  const currentVersion = readConfigString(html, 'currentVersion');
  const nextVersion = readConfigString(html, 'nextVersion');
  const nextVersionName = readConfigString(html, 'nextVersionName');
  const nextVersionDate = readConfigString(html, 'nextVersionDate');
  const eventVersion = nextVersion && nextVersion !== 'TBA' ? nextVersion : currentVersion;
  if (await writeSvgIfChanged('event-calendar.svg', buildEventCalendarSvg(latestEvents, now, { version: eventVersion, source: latestEventSource }), { dryRun: opts.dryRun, force: opts.force })) {
    changed.push('event-calendar.svg');
  }
  if (await writeSvgIfChanged('resets-banners.svg', buildResetsBannersSvg(latestEvents, now, { currentVersion, nextVersion }), { dryRun: opts.dryRun, force: opts.force })) {
    changed.push('resets-banners.svg');
  }

  if (latestCodes) {
    const expMs = latestCodes.codesExpiresISO ? new Date(latestCodes.codesExpiresISO).getTime() : NaN;
    const codesStatus = String(latestCodes.codesStatus || '').toLowerCase();
    const isCommunityListedActive = codesStatus === 'active' && Number.isFinite(expMs) && expMs > now.getTime();
    const cList = isCommunityListedActive
      ? (latestCodes.livestreamCodes || []).filter((item) => /^[A-Z0-9]{6,24}$/.test(String(item?.code || '').toUpperCase())).slice(0, 6)
      : [];
    const isExp = codesStatus === 'expired' || (Number.isFinite(expMs) && expMs <= now.getTime());
    if (await writeSvgIfChanged('livestream-codes-header.svg', buildLivestreamCodesHeaderSvg(latestCodes, now), { dryRun: opts.dryRun, force: opts.force })) {
      changed.push('livestream-codes-header.svg');
    }
    if (!cList.length) {
      if (await writeSvgIfChanged('code-row-empty.svg', buildLivestreamCodesEmptySvg(latestCodes), { dryRun: opts.dryRun, force: opts.force })) {
        changed.push('code-row-empty.svg');
      }
    } else {
      for (let i = 0; i < cList.length; i++) {
        const fn = 'code-row-' + i + '.svg';
        if (await writeSvgIfChanged(fn, buildLivestreamCodeRowSvg(cList[i], i, cList.length, isExp), { dryRun: opts.dryRun, force: opts.force })) {
          changed.push(fn);
        }
      }
    }
  }

  let readmeChanged = false;
  if (readme !== null) {
    if (latestStats) {
      const rp = replaceReadmeProfileBlock(readme, latestStats, { force: opts.force });
      if (rp.updated) { readme = rp.readme; readmeChanged = true; changed.push('README.md:PROFILE'); }
    }
    if (latestBanner || latestMaint || latestLivestream || latestCodes) {
      const rc = replaceReadmeCountdownsBlock(readme, { codes: latestCodes }, { now, force: opts.force });
      if (rc.updated) { readme = rc.readme; readmeChanged = true; changed.push('README.md:COUNTDOWNS'); }
    }
  }

  if (!changed.length) {
    console.log('Everything is already up to date.');
    process.exit(0);
  }
  if (opts.dryRun) {
    console.log('[dry-run] Pending changes:', changed.join(', '));
    process.exit(0);
  }

  if (changed.some((c) => c.startsWith('index.html:'))) await fs.writeFile(INDEX_PATH, html, 'utf8');
  if (readmeChanged) await fs.writeFile(README_PATH, readme, 'utf8');
  console.log('Updated:', changed.join(', '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
