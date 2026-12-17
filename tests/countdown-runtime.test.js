const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const core = fs.readFileSync(path.join(__dirname, '..', 'js', 'core.js'), 'utf8');

function extractFunction(name) {
  let start = core.indexOf(`  function ${name}(`);
  if (start < 0) start = core.indexOf(`  async function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} in shared core`);
  const functionBoundaries = [
    core.indexOf('\n  function ', start + 1),
    core.indexOf('\n  async function ', start + 1)
  ].filter((index) => index >= 0);
  const nextFunction = functionBoundaries.length ? Math.min(...functionBoundaries) : -1;
  const nextCommentBlock = core.indexOf('\n  }\n\n  //', start);
  const commentBoundary = nextCommentBlock < 0 ? -1 : nextCommentBlock + '\n  }'.length;
  const end = commentBoundary >= 0 && (nextFunction < 0 || commentBoundary < nextFunction)
    ? commentBoundary
    : nextFunction;
  assert.notEqual(end, -1, `Missing function boundary after ${name}`);
  return core.slice(start, end);
}

const versionsSource = extractFunction('renderVersions');
const maintenanceSource = extractFunction('renderMaintenanceTick');
const communityActiveCodesSource = extractFunction('getCommunityActiveCodeEntries');
const renderCodesSource = extractFunction('renderCodes');
const codesTickSource = extractFunction('renderCodesTick');
const bannerTickSource = extractFunction('renderBannerTick');
const livestreamTickSource = extractFunction('renderLivestreamTick');
const heroCountdownSource = extractFunction('updateHeroNextCountdown');
const bannerHubSource = extractFunction('setupBannerRunsHub');
const downloadIcsSource = extractFunction('downloadIcs');
const reconcileMaintenanceSource = extractFunction('reconcileMaintenanceCountdown');
const hydrateCountdownsSource = extractFunction('hydrateCountdownsFromWorker');

class MockClassList {
  constructor() { this.values = new Set(); }
  add(...names) { names.forEach((name) => this.values.add(name)); }
  remove(...names) { names.forEach((name) => this.values.delete(name)); }
  contains(name) { return this.values.has(name); }
  toggle(name, force) {
    const shouldAdd = force === undefined ? !this.contains(name) : Boolean(force);
    if (shouldAdd) this.add(name); else this.remove(name);
    return shouldAdd;
  }
}

class MockElement {
  constructor() {
    this._textContent = '';
    this.children = [];
    this.className = '';
    this.classList = new MockClassList();
    this.style = {};
    this.hidden = false;
    this.attributes = new Map();
    this.eventListeners = new Map();
  }
  get textContent() {
    return this.children.length ? this.children.map((child) => child.textContent).join('') : this._textContent;
  }
  set textContent(value) {
    this._textContent = String(value ?? '');
    this.children = [];
  }
  appendChild(child) {
    this.children.push(child);
    this._textContent = '';
    return child;
  }
  addEventListener(type, listener) { this.eventListeners.set(type, listener); }
  replaceChildren(...children) {
    this.children = children;
    this._textContent = '';
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
}

function fixedDate(nowISO) {
  const timestamp = Date.parse(nowISO);
  return class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [timestamp])); }
    static now() { return timestamp; }
  };
}

function compactDelta(ms) {
  if (ms <= 0) return 'Ended';
  const mins = Math.floor(ms / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const minutes = mins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

function downloadCalendar(input) {
  let contents = '';
  const anchor = { click() {}, remove() {} };
  class MockBlob {
    constructor(parts) { contents = parts.join(''); }
  }
  const context = vm.createContext({
    Date: fixedDate('2026-12-16T00:00:00Z'),
    Blob: MockBlob,
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    document: { body: { appendChild() {} }, createElement: () => anchor },
    setTimeout(callback) { callback(); },
    showToast() {}
  });
  vm.runInContext(`${downloadIcsSource}\ndownloadIcs(${JSON.stringify(input)});`, context, { filename: 'downloadIcs.test.js' });
  return contents;
}

function reconcileMaintenance(current, incoming) {
  const context = vm.createContext({});
  const result = vm.runInContext(
    `${reconcileMaintenanceSource}\nJSON.stringify(reconcileMaintenanceCountdown(${JSON.stringify(current)}, ${JSON.stringify(incoming)}))`,
    context,
    { filename: 'reconcileMaintenanceCountdown.test.js' }
  );
  return JSON.parse(result);
}

async function hydrateWorkerCountdowns(CONFIG, data) {
  const stamp = new MockElement();
  const calls = { fetch: 0, renderCodes: 0, tick: 0 };
  const context = vm.createContext({
    CONFIG,
    fetch: async () => {
      calls.fetch++;
      return { ok: true, json: async () => data };
    },
    $: (id) => id === 'countdowns-sync-stamp' ? stamp : null,
    decodeHtmlEntities: (value) => String(value || ''),
    renderCodes: () => { calls.renderCodes++; },
    fmtUtcDateTime: (iso) => `UTC:${iso}`,
    tickAll: () => { calls.tick++; }
  });
  await vm.runInContext(
    `${reconcileMaintenanceSource}\n${communityActiveCodesSource}\n${hydrateCountdownsSource}\nhydrateCountdownsFromWorker();`,
    context,
    { filename: 'hydrateCountdownsFromWorker.test.js' }
  );
  return { CONFIG, stamp, calls };
}

function renderLivestream(nowISO, CONFIG) {
  const ids = [
    'stream-card', 'stream-title', 'stream-when', 'stream-utc', 'stream-status-text',
    'stream-ended-text', 'cd-days', 'cd-hours', 'cd-mins', 'cd-secs'
  ];
  const elements = new Map(ids.map((id) => [id, new MockElement()]));
  const context = vm.createContext({
    CONFIG,
    Date: fixedDate(nowISO),
    $: (id) => elements.get(id) || null,
    fmtLocalDateTime: (iso) => new Date(iso).toISOString(),
    fmtUtcDateTime: (iso) => new Date(iso).toISOString(),
    pad2: (value) => String(Math.floor(Number(value) || 0)).padStart(2, '0')
  });
  vm.runInContext(`${livestreamTickSource}\nrenderLivestreamTick();`, context, { filename: 'renderLivestreamTick.test.js' });
  return elements;
}

function renderBannerHubDateState(nowISO) {
  const ids = [
    'v72-tab-label', 'chron-tab-label', 'v72-phase-status', 'v72-live-cd',
    'v72-zibai-status', 'v72-linnea-status', 'v72-weapon-dates',
    'v72-chron-running-label', 'v72-chron-end-label', 'chron-wish-status'
  ];
  const elements = new Map(ids.map((id) => [id, new MockElement()]));
  const context = vm.createContext({
    Date: fixedDate(nowISO),
    $: (id) => elements.get(id) || null
  });
  vm.runInContext(`${bannerHubSource}\nsetupBannerRunsHub();`, context, { filename: 'setupBannerRunsHub.test.js' });
  return elements;
}

function nextVersionRelativeLabel(nowISO, CONFIG) {
  const relativeLabel = new MockElement();
  const context = vm.createContext({
    CONFIG,
    Date: fixedDate(nowISO),
    $: (id) => id === 'ver-next-rel' ? relativeLabel : null
  });
  vm.runInContext(`${versionsSource}\nrenderVersions();`, context, { filename: 'renderVersions.test.js' });
  return relativeLabel.textContent;
}

function renderMaintenance(nowISO, CONFIG) {
  const ids = [
    'maintenance-card', 'maint-title', 'maint-subtitle', 'maint-reward-badge', 'maint-status-text',
    'maint-when', 'maint-utc', 'mcd-days', 'mcd-hours', 'mcd-mins', 'mcd-secs',
    'maint-progress', 'maint-progress-pct', 'maint-progress-fill', 'maint-live-text',
    'maint-ended-text', 'meta-maint'
  ];
  const elements = new Map(ids.map((id) => [id, new MockElement()]));
  const context = vm.createContext({
    CONFIG,
    Date: fixedDate(nowISO),
    $: (id) => elements.get(id) || null,
    fmtLocalDateTime: (iso) => new Date(iso).toISOString(),
    fmtUtcDateTime: (iso) => new Date(iso).toISOString(),
    fmtCompactDelta: compactDelta,
    pad2: (value) => String(Math.floor(Number(value) || 0)).padStart(2, '0')
  });
  vm.runInContext(`${maintenanceSource}\nrenderMaintenanceTick();`, context, { filename: 'renderMaintenanceTick.test.js' });
  return elements;
}

function renderCodesTick(nowISO, CONFIG) {
  const ids = [
    'codes-panel', 'codes-status-badge', 'codes-status-text', 'codes-list', 'copy-all-codes-btn',
    'codes-valid-until', 'codes-timer', 'codes-ended-text'
  ];
  const elements = new Map(ids.map((id) => [id, new MockElement()]));
  const context = vm.createContext({
    CONFIG,
    Date: fixedDate(nowISO),
    $: (id) => elements.get(id) || null,
    document: {
      createElement: () => new MockElement(),
      createTextNode: (text) => { const node = new MockElement(); node.textContent = text; return node; }
    },
    fmtLocalDateTime: (iso) => new Date(iso).toISOString(),
    pad2: (value) => String(Math.floor(Number(value) || 0)).padStart(2, '0')
  });
  vm.runInContext(`${communityActiveCodesSource}\n${codesTickSource}\nrenderCodesTick();`, context, { filename: 'renderCodesTick.test.js' });
  return elements;
}

function renderCodesList(nowISO, CONFIG) {
  const ids = ['codes-list', 'codes-title', 'codes-reward-total', 'codes-aired'];
  const elements = new Map(ids.map((id) => [id, new MockElement()]));
  const copied = [];
  const toasts = [];
  let tickCalls = 0;
  const context = vm.createContext({
    CONFIG,
    Date: fixedDate(nowISO),
    $: (id) => elements.get(id) || null,
    document: { createElement: () => new MockElement() },
    fmtLocalDateTime: (iso) => new Date(iso).toISOString(),
    decodeHtmlEntities: (text) => String(text),
    copyTextSafe: async (text) => { copied.push(text); },
    showToast: (message) => { toasts.push(message); },
    renderCodesTick: () => { tickCalls++; },
    setTimeout: () => {}
  });
  vm.runInContext(`${communityActiveCodesSource}\n${renderCodesSource}\nrenderCodes();`, context, { filename: 'renderCodes.test.js' });
  elements.copied = copied;
  elements.toasts = toasts;
  elements.tickCalls = () => tickCalls;
  return elements;
}

function renderBanner(nowISO, CONFIG, selectedServer = 'america', hasActiveWishBanner = () => false) {
  const ids = [
    'banner-card', 'banner-title', 'banner-subtitle', 'banner-server-note', 'banner-status-text',
    'banner-when', 'banner-utc', 'banner-live-text', 'banner-ended-text', 'bcd-days', 'bcd-hours', 'bcd-mins', 'bcd-secs'
  ];
  const elements = new Map(ids.map((id) => [id, new MockElement()]));
  const context = vm.createContext({
    CONFIG,
    Date: fixedDate(nowISO),
    selectedServer,
    $: (id) => elements.get(id) || null,
    getBannerTargetMs: (server) => Date.parse(CONFIG.bannerTimesISO?.[server] || ''),
    hasActiveWishBanner,
    getLiveBannerNotice: () => '',
    fmtLocalDateTime: (iso) => new Date(iso).toISOString(),
    fmtUtcDateTime: (iso) => new Date(iso).toISOString(),
    pad2: (value) => String(Math.floor(Number(value) || 0)).padStart(2, '0')
  });
  vm.runInContext(`${bannerTickSource}\nrenderBannerTick();`, context, { filename: 'renderBannerTick.test.js' });
  return elements;
}

test('community-listed Phase II banner times are labeled as expected, not confirmed', () => {
  const elements = renderBanner('2026-12-16T00:00:00Z', {
    bannerTitle: 'Genshin Impact 7.3 Banner Countdown',
    bannerSubtitle: 'Nicole and Varka',
    bannerReleaseNote: 'Community estimate from Gengamer; awaiting official HoYoverse confirmation.',
    bannerTimesISO: {
      asia: '2027-01-05T10:00:00Z',
      europe: '2027-01-05T17:00:00Z',
      america: '2027-01-05T23:00:00Z'
    }
  }, 'asia');

  assert.equal(elements.get('banner-status-text').textContent, 'Expected Banner');
  assert.match(elements.get('banner-server-note').textContent, /Community estimate; official Phase II notice pending/);
});

test('a passed community Phase II start remains awaiting confirmation instead of ending or going live', () => {
  const elements = renderBanner('2027-01-06T00:00:00Z', {
    bannerTitle: 'Genshin Impact 7.3 Banner Countdown',
    bannerSubtitle: 'Nicole and Varka',
    bannerReleaseNote: 'Community estimate from Gengamer; awaiting official HoYoverse confirmation.',
    bannerTimesISO: {
      asia: '2027-01-05T10:00:00Z',
      europe: '2027-01-05T17:00:00Z',
      america: '2027-01-05T23:00:00Z'
    }
  }, 'america', () => true);

  assert.equal(elements.get('banner-status-text').textContent, 'Awaiting Confirmation');
  assert.equal(elements.get('banner-card').classList.contains('is-ended'), false);
  assert.match(elements.get('banner-utc').textContent, /community estimate; official Phase II notice pending/i);
  assert.match(elements.get('banner-server-note').textContent, /release time has passed/i);
  assert.equal(elements.get('bcd-days').textContent, '—');
});

test('a passed community livestream estimate is not shown as live or ended', () => {
  const elements = renderLivestream('2027-01-15T15:00:00Z', {
    livestreamLabel: 'Genshin Impact 7.4 Special Program Livestream',
    livestreamISO: '2027-01-15T12:00:00Z',
    livestreamDurationMin: 90,
    livestreamNote: 'Estimated community listing; awaiting official HoYoverse announcement.'
  });

  assert.equal(elements.get('stream-status-text').textContent, 'Awaiting Confirmation');
  assert.equal(elements.get('stream-card').classList.contains('is-live'), false);
  assert.equal(elements.get('stream-card').classList.contains('is-ended'), false);
  assert.equal(elements.get('cd-days').textContent, '—');
  assert.match(elements.get('stream-utc').textContent, /awaiting official HoYoverse announcement/i);
});

test('maintenance calendar reminders omit DTEND when no end or duration is confirmed', () => {
  const startOnly = downloadCalendar({
    filename: 'genshin-maintenance.ics', summary: 'Genshin Impact 7.4 Maintenance',
    description: 'Estimated start; no end time is confirmed.', startISO: '2027-01-26T22:00:00Z',
    endISO: '', durationMin: 0
  });
  assert.match(startOnly, /DTSTART:20270126T220000Z/);
  assert.doesNotMatch(startOnly, /^DTEND:/m);
  assert.match(startOnly, /DESCRIPTION:Estimated start\\; no end time is confirmed\./);

  const publishedDuration = downloadCalendar({
    filename: 'genshin-maintenance.ics', summary: 'Genshin Impact 7.4 Maintenance',
    description: 'A listed end time is available.', startISO: '2027-01-26T22:00:00Z',
    endISO: '', durationMin: 300
  });
  assert.match(publishedDuration, /DTEND:20270127T030000Z/);
});

test('worker countdown hydration clears previous maintenance ends for a new schedule and preserves observed early reopening', () => {
  const previous = {
    title: 'Genshin Impact 7.3 Maintenance', startISO: '2026-12-15T22:00:00Z',
    endISO: '2026-12-16T01:57:00Z', durationMin: 237,
    note: 'Maintenance ended early; servers are live across all regions.', rewards: 'Primogems ×300'
  };
  const nextSchedule = reconcileMaintenance(previous, {
    title: 'Genshin Impact 7.4 Maintenance', startISO: '2027-01-26T22:00:00Z',
    endISO: '', durationMin: 0, rewards: 'Primogems ×300'
  });
  assert.deepEqual(nextSchedule, {
    title: 'Genshin Impact 7.4 Maintenance', startISO: '2027-01-26T22:00:00Z',
    endISO: '', durationMin: 0, note: '', rewards: 'Primogems ×300'
  });

  const sameScheduleUnknownEnd = reconcileMaintenance({
    title: 'Genshin Impact 7.4 Maintenance', startISO: '2027-01-26T22:00:00Z',
    endISO: '2027-01-27T03:00:00Z', durationMin: 300,
    note: 'Estimated maintenance window from Gengamer; pending confirmation.'
  }, {
    title: 'Genshin Impact 7.4 Maintenance', startISO: '2027-01-26T22:00:00Z',
    endISO: '', durationMin: 0,
    note: 'Estimated start from Gengamer; end time is unpublished; no duration is assumed.'
  });
  assert.equal(sameScheduleUnknownEnd.endISO, '');
  assert.equal(sameScheduleUnknownEnd.durationMin, 0);
  assert.match(sameScheduleUnknownEnd.note, /end time is unpublished/);

  const reopening = reconcileMaintenance({
    ...previous, startISO: '2027-01-26T22:00:00Z', endISO: '2027-01-27T01:57:00Z'
  }, {
    title: 'Genshin Impact 7.4 Maintenance', startISO: '2027-01-26T22:00:00Z',
    endISO: '2027-01-27T03:00:00Z', durationMin: 300, rewards: 'Primogems ×300'
  });
  assert.equal(reopening.endISO, '2027-01-27T01:57:00Z');
  assert.equal(reopening.durationMin, 237);
});

test('worker API hydration maps raw countdown fields and confidence notes into the runtime config', async () => {
  const config = {
    enkaWorkerUrl: 'https://worker.example',
    bannerTitle: 'Old banner', bannerSubtitle: 'Old units', bannerReleaseNote: 'Old banner note',
    bannerTimesISO: { america: '2026-01-01T00:00:00Z', europe: '2026-01-01T00:00:00Z', asia: '2026-01-01T00:00:00Z' },
    maintenanceTitle: 'Genshin Impact 7.4 Maintenance Countdown',
    maintenanceStartISO: '2027-01-26T22:00:00Z', maintenanceEndISO: '2027-01-27T03:00:00Z',
    maintenanceDurationMin: 300, maintenanceRewards: 'Primogems ×300',
    maintenanceNote: 'Estimated maintenance window from Gengamer; pending confirmation.',
    livestreamISO: '', livestreamLabel: 'Old livestream', livestreamNote: 'Old livestream note',
    livestreamCodes: [], codesHeading: 'Old heading', codesTotalReward: 'Old total'
  };
  const data = {
    banner: {
      bannerTitle: 'Genshin Impact 7.3 Banner Countdown', bannerSubtitle: 'Nicole and Varka',
      bannerReleaseNote: 'Community estimate from Gengamer; awaiting official HoYoverse confirmation.',
      bannerTimesISO: {
        america: '2027-01-05T23:00:00Z', europe: '2027-01-05T17:00:00Z', asia: '2027-01-05T10:00:00Z'
      }
    },
    maintenance: {
      maintenanceTitle: 'Genshin Impact 7.4 Maintenance Countdown',
      maintenanceStartISO: '2027-01-26T22:00:00Z', maintenanceEndISO: '', maintenanceDurationMin: 0,
      maintenanceRewards: 'Primogems ×300',
      maintenanceNote: 'Estimated start from Gengamer; end time is unpublished; no duration is assumed.'
    },
    livestream: {
      livestreamLabel: 'Genshin Impact 7.4 Special Program Livestream',
      livestreamISO: '2027-01-15T12:00:00Z',
      livestreamNote: 'Estimated community listing; awaiting official HoYoverse announcement.'
    },
    codes: {
      codesHeading: 'Version 7.4 Livestream Codes', codesTotalReward: '300 Primogems',
      codesAiredISO: '2027-01-15T12:00:00Z', codesExpiresISO: '',
      livestreamCodes: [{ code: 'TESTCODE1', rewards: 'Primogems ×100' }]
    },
    updatedAt: '2026-12-16T12:00:00Z'
  };
  const { CONFIG, stamp, calls } = await hydrateWorkerCountdowns(config, data);

  assert.equal(CONFIG.bannerTitle, 'Genshin Impact 7.3 Banner Countdown');
  assert.equal(CONFIG.bannerReleaseNote, data.banner.bannerReleaseNote);
  assert.equal(CONFIG.bannerTimesISO.america, '2027-01-05T23:00:00Z');
  assert.equal(CONFIG.maintenanceEndISO, '');
  assert.equal(CONFIG.maintenanceDurationMin, 0);
  assert.match(CONFIG.maintenanceNote, /end time is unpublished; no duration is assumed/i);
  assert.equal(CONFIG.livestreamISO, '2027-01-15T12:00:00Z');
  assert.match(CONFIG.livestreamNote, /awaiting official HoYoverse announcement/i);
  assert.equal(CONFIG.livestreamCodes[0].code, 'TESTCODE1');
  assert.equal(CONFIG.codesHeading, 'Version 7.4 Livestream Codes');
  assert.equal(calls.fetch, 1);
  assert.equal(calls.renderCodes, 1);
  assert.equal(calls.tick, 1);
  assert.match(stamp.textContent, /Live \(UTC:/);
});

test('worker hydration clears stale code rows when an explicit expired state has an empty list', async () => {
  const config = {
    enkaWorkerUrl: 'https://worker.example',
    livestreamCodes: [{ code: 'STALECODE1', rewards: 'Primogem ×60' }],
    codesStatus: 'active', codesExpiresISO: '2026-12-30T00:00:00Z',
    codesAiredISO: '2026-12-01T00:00:00Z'
  };
  const data = {
    codes: {
      codesHeading: 'Version 7.3 Livestream Codes', codesTotalReward: 'No active codes',
      codesStatus: 'expired', codesExpiresISO: '', codesAiredISO: '', livestreamCodes: []
    },
    updatedAt: '2026-12-05T12:00:00Z'
  };
  const { CONFIG, calls } = await hydrateWorkerCountdowns(config, data);
  assert.deepEqual(CONFIG.livestreamCodes, []);
  assert.equal(CONFIG.codesStatus, 'expired');
  assert.equal(CONFIG.codesExpiresISO, '');
  assert.equal(CONFIG.codesAiredISO, '');
  assert.equal(calls.renderCodes, 1);
  assert.equal(calls.tick, 1);
});

test('worker hydration clears stale code rows when a refreshed listing is empty but has no status', async () => {
  const config = {
    enkaWorkerUrl: 'https://worker.example',
    livestreamCodes: [{ code: 'STALECODE1', rewards: 'Primogem ×60' }],
    codesStatus: 'active', codesTotalReward: '60 Primogems',
    codesExpiresISO: '2026-12-30T00:00:00Z'
  };
  const data = {
    codes: {
      codesHeading: 'Livestream Codes', codesTotalReward: '300 Primogems',
      codesExpiresISO: '2026-12-30T00:00:00Z', livestreamCodes: []
    },
    updatedAt: '2026-12-05T12:00:00Z'
  };
  const { CONFIG } = await hydrateWorkerCountdowns(config, data);
  assert.deepEqual(CONFIG.livestreamCodes, []);
  assert.equal(CONFIG.codesStatus, 'unverified');
  assert.equal(CONFIG.codesTotalReward, 'No active community listing');
});

test('code list renderer refuses to show, count, or copy without a valid active community listing and future expiry', async () => {
  const nowISO = '2026-12-05T12:00:00Z';
  const unverified = renderCodesList(nowISO, {
    codesStatus: 'unverified', codesExpiresISO: '', codesHeading: 'Community Codes', codesTotalReward: '300 Primogems',
    livestreamCodes: [{ code: 'STALECODE1', rewards: 'Primogem ×60' }]
  });
  assert.equal(unverified.get('codes-list').hidden, true);
  assert.equal(unverified.get('codes-list').children.length, 0);
  assert.equal(unverified.get('codes-reward-total').textContent, 'No active community listing');
  assert.match(unverified.get('codes-aired').textContent, /community listing/i);
  assert.match(unverified.get('codes-aired').textContent, /not independently verified/i);

  const missingStatus = renderCodesList(nowISO, {
    codesExpiresISO: '2026-12-08T12:00:00Z',
    livestreamCodes: [{ code: 'STALECODE1', rewards: 'Primogem ×60' }]
  });
  assert.equal(missingStatus.get('codes-list').hidden, true);
  assert.equal(missingStatus.get('codes-list').children.length, 0);

  const activeConfig = {
    codesStatus: 'active', codesExpiresISO: '2026-12-08T12:00:00Z', codesTotalReward: '60 Primogems',
    livestreamCodes: [{ code: 'FUTURE01', rewards: 'Primogem ×60' }]
  };
  const active = renderCodesList(nowISO, activeConfig);
  assert.equal(active.get('codes-list').hidden, false);
  assert.equal(active.get('codes-list').children.length, 1);
  assert.equal(active.get('codes-reward-total').textContent, '60 Primogems');
  assert.equal(active.get('codes-list').children[0].children[1].children[1].href,
    'https://genshin.hoyoverse.com/en/gift?code=FUTURE01');

  activeConfig.codesExpiresISO = '2026-12-05T11:59:00Z';
  await active.get('codes-list').children[0].children[1].children[0].eventListeners.get('click')();
  assert.deepEqual(active.copied, [], 'an item copy is blocked as soon as the listed expiry has passed');
  assert.match(active.toasts[0], /no longer has a community-listed active status/i);
  assert.equal(active.tickCalls(), 1);

  const invalid = renderCodesList(nowISO, {
    codesStatus: 'active', codesExpiresISO: '2026-12-08T12:00:00Z', codesTotalReward: '999 Primogems',
    livestreamCodes: [{ code: 'INVALID-CODE', rewards: '999 Primogems' }]
  });
  assert.equal(invalid.get('codes-list').hidden, true);
  assert.equal(invalid.get('codes-list').children.length, 0);
  assert.equal(invalid.get('codes-reward-total').textContent, 'No active community listing');
});

test('code countdown fails closed without community-listed active status and a future expiry', () => {
  const nowISO = '2026-12-05T12:00:00Z';
  const unknown = renderCodesTick(nowISO, {
    codesStatus: 'unverified', codesExpiresISO: '',
    livestreamCodes: [{ code: 'STALECODE1', rewards: 'Primogem ×60' }]
  });
  assert.equal(unknown.get('codes-panel').classList.contains('is-unverified'), true);
  assert.equal(unknown.get('codes-status-text').textContent, 'Unverified');
  assert.equal(unknown.get('codes-list').hidden, true);
  assert.equal(unknown.get('copy-all-codes-btn').hidden, true);
  assert.match(unknown.get('codes-ended-text').textContent, /validity could not be substantiated/i);

  const legacyUnknown = renderCodesTick(nowISO, {
    codesExpiresISO: '', livestreamCodes: [{ code: 'STALECODE1', rewards: 'Primogem ×60' }]
  });
  assert.equal(legacyUnknown.get('codes-status-text').textContent, 'Unverified');
  assert.equal(legacyUnknown.get('codes-list').hidden, true);

  const active = renderCodesTick(nowISO, {
    codesStatus: 'active', codesExpiresISO: '2026-12-08T12:00:00Z',
    livestreamCodes: [{ code: 'FUTURE01', rewards: 'Primogem ×60' }]
  });
  assert.equal(active.get('codes-panel').classList.contains('is-unverified'), false);
  assert.equal(active.get('codes-status-text').textContent, 'Community-listed · future expiry');
  assert.equal(active.get('codes-list').hidden, false);
  assert.equal(active.get('copy-all-codes-btn').hidden, false);
  assert.match(active.get('codes-valid-until').textContent, /2026-12-08/);

  const invalid = renderCodesTick(nowISO, {
    codesStatus: 'active', codesExpiresISO: '2026-12-08T12:00:00Z',
    livestreamCodes: [{ code: 'INVALID-CODE', rewards: 'Primogem ×60' }]
  });
  assert.equal(invalid.get('codes-status-text').textContent, 'Unverified');
  assert.equal(invalid.get('codes-list').hidden, true);
  assert.equal(invalid.get('copy-all-codes-btn').hidden, true);

  const expired = renderCodesTick(nowISO, {
    codesStatus: 'expired', codesExpiresISO: '', livestreamCodes: []
  });
  assert.equal(expired.get('codes-status-text').textContent, 'Ended');
  assert.equal(expired.get('codes-list').hidden, true);
  assert.equal(expired.get('copy-all-codes-btn').hidden, true);

  const contradictoryExpired = renderCodesTick(nowISO, {
    codesStatus: 'expired', codesExpiresISO: '2026-12-08T12:00:00Z', livestreamCodes: []
  });
  assert.match(contradictoryExpired.get('codes-ended-text').textContent, /source marks this batch as ended/i);
  assert.doesNotMatch(contradictoryExpired.get('codes-ended-text').textContent, /2026-12-08/);
});

test('unconfirmed maintenance shows a start countdown without inventing a five-hour end', () => {
  const CONFIG = {
    maintenanceTitle: 'Genshin Impact 7.4 Maintenance Countdown',
    maintenanceStartISO: '2027-01-26T22:00:00Z',
    maintenanceEndISO: '',
    maintenanceDurationMin: 0,
    maintenanceRewards: 'Primogems ×300',
    maintenanceNote: 'Estimated start from Gengamer; HoYoverse confirmation pending. End time is unpublished; no duration is assumed.'
  };
  const elements = renderMaintenance('2026-12-16T00:00:00Z', CONFIG);

  assert.equal(elements.get('maint-status-text').textContent, 'Estimated Maintenance');
  assert.match(elements.get('maint-utc').textContent, /End time not confirmed/);
  assert.match(elements.get('meta-maint').textContent, /^Estimated · In /);
  assert.equal(elements.get('maintenance-card').classList.contains('is-ended'), false);
  assert.notEqual(elements.get('mcd-days').textContent, '—');
});

test('maintenance remains in progress with end TBD until a reopening time is published', () => {
  const CONFIG = {
    maintenanceTitle: 'Genshin Impact 7.4 Maintenance Countdown',
    maintenanceStartISO: '2027-01-26T22:00:00Z',
    maintenanceEndISO: '',
    maintenanceDurationMin: 0,
    maintenanceRewards: 'Primogems ×300',
    maintenanceNote: 'Maintenance in progress; official reopening time is not confirmed.'
  };
  const elements = renderMaintenance('2027-01-26T22:30:00Z', CONFIG);
  const card = elements.get('maintenance-card');

  assert.equal(elements.get('maint-status-text').textContent, 'In Maintenance · End TBD');
  assert.equal(card.classList.contains('is-live'), true);
  assert.equal(card.classList.contains('is-ended'), false);
  assert.equal(elements.get('maint-progress').hidden, true);
  assert.equal(elements.get('maint-live-text').textContent, 'Maintenance is underway; official reopening time is not confirmed.');
  assert.deepEqual(['mcd-days', 'mcd-hours', 'mcd-mins', 'mcd-secs'].map((id) => elements.get(id).textContent), ['—', '—', '—', '—']);
  assert.equal(elements.get('meta-maint').textContent, 'Live · End TBD');
});

test('a passed community maintenance start is not presented as active maintenance', () => {
  const CONFIG = {
    maintenanceTitle: 'Genshin Impact 7.4 Maintenance Countdown',
    maintenanceStartISO: '2027-01-26T22:00:00Z',
    maintenanceEndISO: '',
    maintenanceDurationMin: 0,
    maintenanceRewards: 'Primogems ×300',
    maintenanceNote: 'Estimated start from Gengamer; HoYoverse has not confirmed it. End time is unpublished; no duration is assumed.'
  };
  const elements = renderMaintenance('2027-01-26T22:30:00Z', CONFIG);
  const card = elements.get('maintenance-card');

  assert.equal(elements.get('maint-status-text').textContent, 'Awaiting Confirmation');
  assert.equal(card.classList.contains('is-live'), false);
  assert.equal(card.classList.contains('is-ended'), false);
  assert.equal(elements.get('maint-live-text').textContent, 'The community-estimated start has passed; official maintenance status and reopening time are unconfirmed.');
  assert.equal(elements.get('meta-maint').textContent, 'Awaiting Confirmation');
});

test('v7.2 rerun and Chronicled Wish status follows the Nov 24–Dec 15 window', () => {
  const upcoming = renderBannerHubDateState('2026-11-23T12:00:00Z');
  assert.equal(upcoming.get('v72-tab-label').textContent, 'Upcoming · v7.2 P2');
  assert.equal(upcoming.get('v72-zibai-status').textContent, 'UPCOMING · RERUN');
  assert.equal(upcoming.get('v72-chron-running-label').textContent, 'Scheduled alongside:');
  assert.match(upcoming.get('chron-wish-status').textContent, /^UPCOMING/);

  const active = renderBannerHubDateState('2026-12-05T12:00:00Z');
  assert.equal(active.get('v72-tab-label').textContent, 'Live · v7.2 P2');
  assert.equal(active.get('v72-phase-status').textContent, 'LIVE · v7.2 Phase II');
  assert.equal(active.get('v72-zibai-status').textContent, 'LIVE · RERUN');
  assert.match(active.get('v72-live-cd').textContent, /^Ends Dec 15/);
  assert.equal(active.get('v72-weapon-dates').textContent, 'Ends Dec 15, 2026');
  assert.equal(active.get('v72-chron-running-label').textContent, 'Running alongside:');
  assert.equal(active.get('v72-chron-end-label').textContent, 'Closes Dec 15, 2026');
  assert.match(active.get('chron-wish-status').textContent, /^LIVE NOW/);

  const ended = renderBannerHubDateState('2026-12-16T12:00:00Z');
  assert.equal(ended.get('v72-tab-label').textContent, 'Previous · v7.2 P2');
  assert.equal(ended.get('v72-phase-status').textContent, 'PREVIOUS · v7.2 Phase II');
  assert.equal(ended.get('v72-zibai-status').textContent, 'ENDED · RERUN');
  assert.equal(ended.get('v72-weapon-dates').textContent, 'Ended Dec 15, 2026');
  assert.equal(ended.get('v72-chron-running-label').textContent, 'Previously ran alongside:');
  assert.equal(ended.get('v72-chron-end-label').textContent, 'Closed Dec 15, 2026');
  assert.match(ended.get('chron-wish-status').textContent, /^ARCHIVED/);
});

test('an expected next-version date does not become Available now when the estimate passes', () => {
  const CONFIG = {
    currentVersion: '7.3', nextVersion: '7.4', nextVersionDate: '2027-01-27',
    nextVersionDateStatus: 'expected', nextVersionName: 'Version 7.4 — Details pending'
  };
  assert.match(nextVersionRelativeLabel('2027-01-26T12:00:00Z', CONFIG), /Expected in about 1 days/);
  assert.equal(nextVersionRelativeLabel('2027-01-27T12:00:00Z', CONFIG), 'Expected release date reached; awaiting confirmation');
  assert.equal(nextVersionRelativeLabel('2027-01-27T12:00:00Z', {
    ...CONFIG, nextVersionDateStatus: 'confirmed'
  }), 'Available now');
});

test('hero Next Countdown lists the upcoming v7.3 banner and expected v7.4 program and maintenance', () => {
  const CONFIG = {
    currentVersion: '7.3',
    nextVersion: '7.4',
    nextVersionDate: '2027-01-27',
    nextVersionDateStatus: 'expected',
    bannerTitle: 'Genshin Impact 7.3 Banner Countdown',
    bannerSubtitle: 'Nicole and Varka',
    bannerReleaseNote: 'Community estimate from Gengamer; awaiting official HoYoverse confirmation.',
    bannerTimesISO: {
      asia: '2027-01-05T10:00:00Z',
      europe: '2027-01-05T17:00:00Z',
      america: '2027-01-05T23:00:00Z'
    },
    livestreamLabel: 'Genshin Impact 7.4 Special Program Livestream',
    livestreamISO: '2027-01-15T12:00:00Z',
    livestreamDurationMin: 90,
    livestreamNote: 'Estimated community listing; awaiting official HoYoverse announcement.',
    maintenanceTitle: 'Genshin Impact 7.4 Maintenance Countdown',
    maintenanceStartISO: '2027-01-26T22:00:00Z',
    maintenanceEndISO: '',
    maintenanceNote: 'Estimated start from Gengamer; HoYoverse confirmation pending. End time is unpublished.'
  };
  const summary = new MockElement();
  const context = vm.createContext({
    CONFIG,
    Date: fixedDate('2026-12-16T00:00:00Z'),
    selectedServer: 'america',
    document: { createElement: () => new MockElement() },
    $: (id) => id === 'meta-stream' ? summary : null,
    fmtCompactDelta: compactDelta,
    getVersionFromCountdownTitle: (title) => /\b(\d+\.\d+)\b/.exec(String(title || ''))?.[1] || '',
    getBannerTargetMs: (server) => Date.parse(CONFIG.bannerTimesISO[server] || ''),
    hasActiveWishBanner: () => false
  });
  vm.runInContext(`${heroCountdownSource}\nupdateHeroNextCountdown();`, context, { filename: 'updateHeroNextCountdown.test.js' });

  assert.match(summary.children[0].attributes.get('aria-label'), /^v7\.3 Banners \(Nicole and Varka\), community estimate:/);
  assert.match(summary.children[1].attributes.get('aria-label'), /^v7\.4 Special Program, community estimate:/);
  assert.match(summary.children[2].attributes.get('aria-label'), /^v7\.4 Maintenance, community estimate:/);
  assert.equal(summary.attributes.get('title'), `Next countdowns: ${summary.attributes.get('aria-label')}`);
  assert.equal(summary.attributes.get('role'), 'list');
  assert.equal(summary.children.length, 3);
  assert.deepEqual(summary.children.map((row) => row.attributes.get('role')), ['listitem', 'listitem', 'listitem']);
  assert.deepEqual(summary.children.map((row) => row.children[0].children[1].textContent), ['EST.', 'EST.', 'EST.']);
  const orderedSummary = summary.attributes.get('aria-label');
  assert.ok(orderedSummary.indexOf('v7.3 Banners') < orderedSummary.indexOf('v7.4 Special Program'));
  assert.ok(orderedSummary.indexOf('v7.4 Special Program') < orderedSummary.indexOf('v7.4 Maintenance'));

  const afterEstimate = new MockElement();
  const afterEstimateContext = vm.createContext({
    CONFIG,
    Date: fixedDate('2027-01-15T18:00:00Z'),
    selectedServer: 'america',
    document: { createElement: () => new MockElement() },
    $: (id) => id === 'meta-stream' ? afterEstimate : null,
    fmtCompactDelta: compactDelta,
    getVersionFromCountdownTitle: (title) => /\b(\d+\.\d+)\b/.exec(String(title || ''))?.[1] || '',
    getBannerTargetMs: (server) => Date.parse(CONFIG.bannerTimesISO[server] || ''),
    hasActiveWishBanner: () => true
  });
  vm.runInContext(`${heroCountdownSource}\nupdateHeroNextCountdown();`, afterEstimateContext, { filename: 'updateHeroNextCountdown.test.js' });
  assert.match(afterEstimate.children[0].attributes.get('aria-label'), /^v7\.4 Special Program, community estimate: Estimate passed · awaiting confirmation/);
  assert.match(afterEstimate.children[1].attributes.get('aria-label'), /^v7\.3 Banner, community estimate: Estimate passed · awaiting confirmation/);
  assert.deepEqual(afterEstimate.children.map((row) => row.className), [
    'hfact__countdown-row hfact__countdown-row--pending',
    'hfact__countdown-row hfact__countdown-row--pending',
    'hfact__countdown-row hfact__countdown-row--upcoming'
  ]);
  assert.deepEqual(afterEstimate.children.map((row) => row.children[0].children[1].textContent), ['PENDING', 'PENDING', 'EST.']);
  assert.doesNotMatch(afterEstimate.textContent, /Live now|In progress/);
});
