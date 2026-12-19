const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const syncModule = import('../scripts/sync-genshin.mjs');

function response(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    text: async () => body
  };
}

test('banner parser extracts a version and release date from optional Version wording', async () => {
  const {
    parseGengamerBannerHtml,
    isValidBannerData,
    parseDateOnlyToISO,
    parseHumanDateToISO
  } = await syncModule;
  const now = new Date('2026-12-05T12:00:00Z');
  const html = `
    <h1>Genshin Impact Version 7.3 Banner Countdown</h1>
    <h2>Phase 1 Banner Countdown</h2>
    <p>Genshin Impact Version 7.3 will be released on Dec 16, 2026.</p>
    <p>America Release Date &amp; Time: December 16, 2026 at 10:00 PM EST</p>
    <p>Europe Release Date &amp; Time: December 16, 2026 at 4:00 AM UTC</p>
    <p>Asia Release Date &amp; Time: December 16, 2026 at 11:00 AM UTC</p>
  `;
  const parsed = parseGengamerBannerHtml(html, now);

  assert.equal(parsed.bannerVersion, '7.3');
  assert.equal(parsed.versionReleaseDate, '2026-12-16');
  assert.equal(parsed.bannerTimesISO.america, '2026-12-17T03:00:00Z');
  assert.equal(parsed.bannerTimesISO.europe, '2026-12-16T04:00:00Z');
  assert.equal(isValidBannerData(parsed, now), true);
  assert.equal(parseDateOnlyToISO('February 29, 2027'), '');
  assert.equal(parseDateOnlyToISO('Feb 28, 2027'), '2027-02-28');
  assert.equal(parseHumanDateToISO('February 30, 2027 at 10:00 PM UTC', now), '');
  assert.equal(parseHumanDateToISO('December 16, 2026 at 13:00 PM UTC', now), '');
});

test('Gengamer GMT+8 banner, livestream, and maintenance schedules normalize to UTC', async () => {
  const {
    isValidBannerData,
    isValidLivestreamDate,
    isValidMaintenanceData,
    buildMaintenanceBlock,
    parseGengamerBannerHtml,
    parseGengamerHtml,
    parseGengamerMaintenanceHtml,
    parseHumanDateToISO
  } = await syncModule;
  const now = new Date('2026-12-16T00:00:00Z');

  assert.equal(parseHumanDateToISO('January 15, 2027 at 8:00 PM GMT+8', now), '2027-01-15T12:00:00Z');
  assert.equal(parseHumanDateToISO('January 27, 2027 at 6:00 AM GMT+8', now), '2027-01-26T22:00:00Z');
  assert.equal(parseHumanDateToISO('January 27, 2027 at 6:00 AM GMT+15', now), '');

  const banner = parseGengamerBannerHtml(`
    <h1>Genshin Impact 7.3 Banner Countdown</h1>
    <h2>Nicole and Varka Banner Countdown</h2>
    <p>Asia Release Date &amp; Time: Tuesday, January 5, 2027 at 6:00 PM GMT+8</p>
    <p>Europe Release Date &amp; Time: Wednesday, January 6, 2027 at 1:00 AM GMT+8</p>
    <p>America Release Date &amp; Time: Wednesday, January 6, 2027 at 7:00 AM GMT+8</p>
  `, now);
  assert.equal(banner.bannerSubtitle, 'Nicole and Varka');
  assert.match(banner.bannerReleaseNote, /Community estimate.*awaiting official HoYoverse confirmation/i);
  assert.deepEqual(banner.bannerTimesISO, {
    asia: '2027-01-05T10:00:00Z',
    europe: '2027-01-05T17:00:00Z',
    america: '2027-01-05T23:00:00Z'
  });
  assert.equal(isValidBannerData(banner, now), true);

  const maintenance = parseGengamerMaintenanceHtml(`
    <h1>Genshin Impact 7.4 Maintenance Countdown</h1>
    <p>Start Date &amp; Time: Wednesday, January 27, 2027 at 6:00 AM GMT+8</p>
    <p>Maintenance Rewards: Primogems x300</p>
  `, now);
  assert.equal(maintenance.maintenanceStartISO, '2027-01-26T22:00:00Z');
  assert.equal(maintenance.maintenanceEndISO, '');
  assert.equal(maintenance.maintenanceDurationMin, 0);
  assert.match(maintenance.maintenanceNote, /end time is unpublished.*no duration is assumed/i);
  assert.equal(isValidMaintenanceData(maintenance, now), true);
  const maintenanceBlock = buildMaintenanceBlock(maintenance);
  assert.match(maintenanceBlock, /maintenanceEndISO:\s+""/);
  assert.match(maintenanceBlock, /maintenanceDurationMin:\s+0/);

  const withListedEnd = parseGengamerMaintenanceHtml(`
    <h1>Genshin Impact 7.4 Maintenance Countdown</h1>
    <p>Start Date &amp; Time: Wednesday, January 27, 2027 at 6:00 AM GMT+8</p>
    <p>End Date &amp; Time: Wednesday, January 27, 2027 at 11:00 AM GMT+8</p>
  `, now);
  assert.equal(withListedEnd.maintenanceEndISO, '2027-01-27T03:00:00Z');
  assert.equal(withListedEnd.maintenanceDurationMin, 300);
  assert.match(withListedEnd.maintenanceNote, /community estimates.*awaiting official HoYoverse confirmation/i);
  assert.equal(isValidMaintenanceData(withListedEnd, now), true);

  const livestream = parseGengamerHtml(`
    <h1>Genshin Impact 7.4 Livestream Date, Countdown, and Codes</h1>
    <p>Release Date &amp; Time: Friday, January 15, 2027 at 8:00 PM GMT+8</p>
  `, now);
  assert.equal(livestream.livestreamLabel, 'Genshin Impact 7.4 Special Program Livestream');
  assert.equal(livestream.livestreamISO, '2027-01-15T12:00:00Z');
  assert.match(livestream.livestreamNote, /Gengamer.*official HoYoverse confirmation/i);
  assert.equal(isValidLivestreamDate(livestream, now), true);
});

test('early server reopening clears stale maintenance and banner countdowns without sync reverting it', async () => {
  const {
    applyEarlyReopenToMaintenance,
    isValidMaintenanceData,
    parseGengamerBannerHtml,
    parseGengamerMaintenanceHtml,
    preserveEarlyMaintenanceEnd
  } = await syncModule;
  const now = new Date('2026-12-16T01:57:30Z');
  const liveNotice = 'Good Luck! Maintenance has ended early and the servers are live.';
  const bannerHtml = `
    <h1>Genshin Impact 7.3 Banner Countdown</h1>
    <h2>Anastasya (Tsaritsa) and Danica Banner Countdown</h2>
    <p>Asia · Europe · America Release Date &amp; Time: December 16, 2026 at 3:00 AM UTC</p>
    <p>${liveNotice}</p>
  `;
  const banner = parseGengamerBannerHtml(bannerHtml, now);
  assert.equal(banner.serversLive, true);
  assert.equal(banner.bannerTimesISO.america, '2026-12-16T03:00:00Z');

  const maintenanceHtml = `
    <h1>Genshin Impact 7.3 Maintenance Countdown</h1>
    <p>Maintenance Date &amp; Time: December 15, 2026 at 10:00 PM UTC</p>
    <p>End Date &amp; Time: December 16, 2026 at 3:00 AM UTC</p>
    <p>Maintenance Rewards: Primogems x300</p>
    <p>${liveNotice}</p>
  `;
  const endedEarly = parseGengamerMaintenanceHtml(maintenanceHtml, now);
  assert.equal(endedEarly.maintenanceEndISO, '2026-12-16T01:57:30Z');
  assert.equal(endedEarly.maintenanceDurationMin, 238);
  assert.match(endedEarly.maintenanceNote, /ended early.*servers are live/i);
  assert.equal(isValidMaintenanceData(endedEarly, now), true);

  const scheduled = parseGengamerMaintenanceHtml(maintenanceHtml.replace(`<p>${liveNotice}</p>`, ''), now);
  assert.equal(scheduled.maintenanceEndISO, '2026-12-16T03:00:00Z');
  const adjustedFromBannerSignal = applyEarlyReopenToMaintenance(scheduled, now);
  assert.equal(adjustedFromBannerSignal.maintenanceEndISO, '2026-12-16T01:57:30Z');

  const savedEarly = {
    maintenanceStartISO: '2026-12-15T22:00:00Z',
    maintenanceEndISO: '2026-12-16T01:57:00Z',
    maintenanceNote: 'Maintenance ended early; servers are live across all regions.'
  };
  const preserved = preserveEarlyMaintenanceEnd(scheduled, savedEarly);
  assert.equal(preserved.maintenanceEndISO, savedEarly.maintenanceEndISO);
  assert.equal(preserved.maintenanceDurationMin, 237);
  assert.equal(preserveEarlyMaintenanceEnd({ ...scheduled, maintenanceStartISO: '2027-01-26T22:00:00Z' }, savedEarly).maintenanceEndISO, '2026-12-16T03:00:00Z');
});

test('event normalizers merge useful data while preserving saved events through sparse or invalid responses', async () => {
  const { normalizeHoyolabEvents, hasValidHoyolabEvents, normalizeEnneadEvents, hasValidEnneadCalendar } = await syncModule;
  const saved = [{
    name: 'Saved event', start: '2026-12-01', end: '2026-12-08', category: 'event', reward: 'Existing reward'
  }];

  assert.deepEqual(normalizeHoyolabEvents({ retcode: 0, data: { list: [] } }, saved), saved);
  assert.equal(hasValidHoyolabEvents({ retcode: 1, data: { list: [{ list: [{ type: 1, title: 'Bad response', start_time: '2026-12-01', end_time: '2026-12-02' }] }] } }), false);

  const announcement = {
    retcode: 0,
    data: {
      list: [{ list: [{
        type: 1,
        title: 'Event Wish: <b>Boosted Drop Rate</b>',
        start_time: '2026-12-10T00:00:00Z',
        end_time: '2026-12-30T00:00:00Z'
      }] }]
    }
  };
  const merged = normalizeHoyolabEvents(announcement, saved);
  assert.equal(merged.length, 2);
  assert.equal(merged.some((event) => event.name === 'Saved event'), true);
  assert.equal(merged.find((event) => event.category === 'wish')?.start, '2026-12-10');
  assert.equal(hasValidHoyolabEvents(announcement), true);

  const ennead = {
    events: [{
      name: 'Wind Festival', start_time: 1796342400, end_time: 1796947200,
      type_name: 'Flagship Event', special_reward: { name: 'Primogems', amount: 420 }
    }]
  };
  assert.equal(hasValidEnneadCalendar(ennead), true);
  assert.equal(normalizeEnneadEvents(ennead, saved).some((event) => event.reward === '420 Primo'), true);
  assert.equal(normalizeEnneadEvents({ events: [] }, saved).length, 1);
});

test('event marker serialization stays parseable, escapes script terminators, and ignores empty outage responses', async () => {
  const { hasMarkerPair, replaceEventsBlock, readVersionEvents } = await syncModule;
  const html = `const CONFIG = {\n  /* EVENTS:START */\n  eventsSyncedAt: "",\n  eventsSource: "saved",\n  versionEvents: [],\n  /* EVENTS:END */\n};`;
  assert.equal(hasMarkerPair(html, '/* EVENTS:START */', '/* EVENTS:END */'), true);
  assert.equal(hasMarkerPair('/* EVENTS:END */\n/* EVENTS:START */', '/* EVENTS:START */', '/* EVENTS:END */'), false);
  const partial = 'const CONFIG = { /* EVENTS:START */ versionEvents: [] };';
  assert.equal(hasMarkerPair(partial, '/* EVENTS:START */', '/* EVENTS:END */'), false);
  const partialWrite = replaceEventsBlock(partial, [{ name: 'Do not insert', start: '2026-12-05', end: '2026-12-06' }]);
  assert.equal(partialWrite.updated, false);
  assert.equal(partialWrite.html, partial);
  const events = [{ name: '</script><script>alert(1)</script>', start: '2026-12-05', end: '2026-12-06', category: 'event', reward: 'Rewards' }];
  const updated = replaceEventsBlock(html, events, { now: new Date('2026-12-05T00:00:00Z'), source: 'test source' });
  assert.equal(updated.updated, true);
  assert.match(updated.html, /<\\\/script>/);
  assert.deepEqual(readVersionEvents(updated.html), events);
  assert.deepEqual(replaceEventsBlock(updated.html, [], {}).html, updated.html);
});

test('Ennead active-code normalization rejects expired entries and validates the surviving set', async () => {
  const { normalizeEnneadCodes, isValidCodesData } = await syncModule;
  const now = new Date('2026-12-05T00:00:00Z');
  const future = Math.floor(Date.parse('2026-12-08T00:00:00Z') / 1000);
  const past = Math.floor(Date.parse('2026-12-04T00:00:00Z') / 1000);
  const result = normalizeEnneadCodes({
    active: [
      { code: 'abc123', rewards: ['100 Primogems'], expires_at: future },
      { code: 'expired1', rewards: '60 Primogems', expires_at: past },
      { code: 'not-valid!', rewards: 'A reward', expires_at: future }
    ]
  }, now);

  assert.deepEqual(result.livestreamCodes.map((item) => item.code), ['ABC123']);
  assert.equal(result.codesExpiresISO, '2026-12-08T00:00:00Z');
  assert.equal(result.codesTotalReward, '100 Primogems');
  assert.equal(result.codesStatus, 'active');
  assert.equal(isValidCodesData(result, now), true);
  assert.equal(isValidCodesData({ ...result, codesExpiresISO: '1970-01-01T00:00:00Z' }, now), false);
  const unknown = normalizeEnneadCodes({ active: [{ code: 'NOEXPIRY1', rewards: '60 Primogems' }] }, now);
  assert.equal(unknown.codesStatus, 'unverified');
  assert.equal(unknown.codesObserved, true);
  assert.deepEqual(unknown.livestreamCodes, []);
  assert.equal(isValidCodesData(unknown, now), true);
  const empty = normalizeEnneadCodes({ active: [] }, now);
  assert.equal(empty.codesStatus, 'unverified');
  assert.equal(empty.codesObserved, true);
  assert.equal(isValidCodesData(empty, now), true);
});

test('livestream codes are shown only with a future expiry; unknown and ended batches fail closed', async () => {
  const {
    parseGengamerHtml, isValidCodesData, buildCodesBlock,
    buildLivestreamCodesHeaderSvg, buildReadmeCodesHtml
  } = await syncModule;
  const now = new Date('2026-12-05T00:00:00Z');
  const row = '<tr><td>Primogem ×60, Adventurer\'s Experience ×5</td><td><a href="https://genshin.hoyoverse.com/en/gift?code=ABC123">ABC123</a></td></tr>';

  const active = parseGengamerHtml(`
    <h1>Genshin Impact 7.3 Livestream Codes</h1>
    ${row}
    <p>Valid until: December 8, 2026 at 12:00 PM UTC</p>
  `, now);
  assert.equal(active.codesStatus, 'active');
  assert.deepEqual(active.livestreamCodes.map((code) => code.code), ['ABC123']);
  assert.equal(active.codesExpiresISO, '2026-12-08T12:00:00Z');
  assert.equal(active.codesTotalReward, '60 Primogems');
  assert.equal(isValidCodesData(active, now), true);
  assert.match(buildCodesBlock(active, now), /code: "ABC123"/);
  assert.match(buildReadmeCodesHtml(active, now), /https:\/\/genshin\.hoyoverse\.com\/en\/gift\?code=ABC123/);
  assert.match(buildReadmeCodesHtml(active, now), /not independently verified by HoYoverse/i);
  assert.match(buildLivestreamCodesHeaderSvg(active, now), /VALID UNTIL/);

  const unknown = parseGengamerHtml(`
    <h1>Genshin Impact 7.3 Livestream Codes</h1>
    ${row}
    <p>Status: Active</p>
  `, now);
  assert.equal(unknown.codesStatus, 'unverified');
  assert.equal(unknown.codesObserved, true);
  assert.deepEqual(unknown.livestreamCodes, []);
  assert.equal(unknown.codesTotalReward, 'No active community listing');
  assert.equal(isValidCodesData(unknown, now), true);
  assert.match(buildCodesBlock(unknown), /codesStatus:\s+"unverified"/);
  assert.match(buildCodesBlock(unknown), /codesTotalReward:\s+"No active community listing"/);
  assert.match(buildCodesBlock(unknown), /livestreamCodes: \[\]/);
  const staleReward = { ...unknown, codesTotalReward: '300 Primogems', livestreamCodes: [{ code: 'STALECODE1', rewards: '300 Primogems' }] };
  assert.match(buildCodesBlock(staleReward), /codesTotalReward:\s+"No active community listing"/);
  assert.doesNotMatch(buildLivestreamCodesHeaderSvg(staleReward, now), /300 PRIMOGEMS/);
  assert.doesNotMatch(buildReadmeCodesHtml({
    ...unknown,
    livestreamCodes: [{ code: 'STALECODE1', rewards: '60 Primogems' }]
  }, now), /STALECODE1/);
  assert.match(buildLivestreamCodesHeaderSvg(unknown, now), /NOT VERIFIED/);
  assert.equal(isValidCodesData({
    livestreamCodes: [{ code: 'ABC123', rewards: '60 Primogems' }],
    codesExpiresISO: '2026-12-08T12:00:00Z'
  }, now), false, 'a future expiry alone is not an active-status assertion');

  const expired = parseGengamerHtml(`
    <h1>Genshin Impact 7.3 Livestream Codes</h1>
    ${row}
    <p>Status: Expired</p>
  `, now);
  assert.equal(expired.codesStatus, 'expired');
  assert.equal(expired.codesExpiresISO, '');
  assert.deepEqual(expired.livestreamCodes, []);
  assert.equal(isValidCodesData(expired, now), true);

  const emptyListing = parseGengamerHtml(`
    <h1>Genshin Impact 7.4 Livestream Countdown</h1>
    <p>Release Date &amp; Time: January 15, 2027 at 8:00 PM GMT+8</p>
  `, now);
  assert.equal(emptyListing.codesStatus, 'unverified');
  assert.equal(emptyListing.codesObserved, true);
  assert.deepEqual(emptyListing.livestreamCodes, []);
  assert.equal(isValidCodesData(emptyListing, now), true);

  const expiredWithContradictoryFutureDate = parseGengamerHtml(`
    <h1>Genshin Impact 7.3 Livestream Codes</h1>
    ${row}
    <p>Status: Expired</p>
    <p>Valid until: December 8, 2026 at 12:00 PM UTC</p>
  `, now);
  assert.equal(expiredWithContradictoryFutureDate.codesStatus, 'expired');
  assert.equal(expiredWithContradictoryFutureDate.codesExpiresISO, '');
  assert.deepEqual(expiredWithContradictoryFutureDate.livestreamCodes, []);
});

test('guns.lol view parsing rejects missing or out-of-range data and guarded writes preserve malformed markers', async () => {
  const { hasGunsViewsMarkers, isValidGunsViews, parseGunsViews, replaceGunsViews } = await syncModule;
  const saved = `window.__GUNS_VIEWS_BASE = /*GUNS_VIEWS_START*/27/*GUNS_VIEWS_END*/;\nconst CFG = { /* GUNS_VIEWS_SYNC:START */ gunsViewsSyncedAt: '2026-12-05', /* GUNS_VIEWS_SYNC:END */ };\n<span><!--GUNS_VIEWS_TEXT_START-->27<!--GUNS_VIEWS_TEXT_END--></span>`;
  assert.equal(parseGunsViews('{"views": "12,345"}'), 12345);
  assert.equal(parseGunsViews('{\\"profileViews\\": 7654321}'), 7654321);
  assert.equal(parseGunsViews('<span>1,234 Profile Views</span>'), 1234);
  assert.equal(parseGunsViews('<main>Access denied</main>'), null);
  assert.equal(isValidGunsViews(0), true);
  assert.equal(isValidGunsViews(10_000_000_000), false);
  assert.equal(hasGunsViewsMarkers(saved), true);

  const updated = replaceGunsViews(saved, 12345, '2026-12-06');
  assert.equal(updated.updated, true);
  assert.match(updated.html, /GUNS_VIEWS_START\*\/12345/);
  assert.match(updated.html, /gunsViewsSyncedAt: '2026-12-06'/);
  assert.match(updated.html, /GUNS_VIEWS_TEXT_START-->12,345/);
  assert.equal(replaceGunsViews(updated.html, 12345, '2026-12-07').updated, false);
  assert.equal(replaceGunsViews(saved, 10_000_000_000, '2026-12-06').html, saved);

  for (const malformed of [
    saved.replace('/*GUNS_VIEWS_END*/', ''),
    saved.replace('<!--GUNS_VIEWS_TEXT_END-->', ''),
    saved.replace('gunsViewsSyncedAt:', 'gunsViewsSyncedOn:'),
    saved.replace('/*GUNS_VIEWS_START*/27/*GUNS_VIEWS_END*/', '/*GUNS_VIEWS_START*/27/*GUNS_VIEWS_END*//*GUNS_VIEWS_START*/28/*GUNS_VIEWS_END*/')
  ]) {
    assert.equal(hasGunsViewsMarkers(malformed), false);
    assert.equal(replaceGunsViews(malformed, 999, '2026-12-06').updated, false);
    assert.equal(replaceGunsViews(malformed, 999, '2026-12-06').html, malformed);
  }
});

test('Guns view sync markers in the real index permit one atomic validated count/date update', async () => {
  const { hasGunsViewsMarkers, replaceGunsViews } = await syncModule;
  const saved = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.equal(hasGunsViewsMarkers(saved), true);
  const updated = replaceGunsViews(saved, 12345, '2026-12-06');
  assert.equal(updated.updated, true);
  assert.match(updated.html, /window\.__GUNS_VIEWS_BASE = \/\*GUNS_VIEWS_START\*\/12345/);
  assert.match(updated.html, /gunsViewsSyncedAt: '2026-12-06'/);
  assert.match(updated.html, /GUNS_VIEWS_TEXT_START-->12,345/);
  assert.match(saved, /gunsViewsSyncedAt: '2026-12-05'/);
});

test('Enka schema accepts a complete profile and rejects malformed player snapshots', async () => {
  const { isValidEnkaPayload } = await syncModule;
  assert.equal(isValidEnkaPayload({ playerInfo: { level: 59, worldLevel: 9, finishAchievementNum: 1116 } }), true);
  assert.equal(isValidEnkaPayload({ playerInfo: { level: 0, worldLevel: 9, finishAchievementNum: 1116 } }), false);
  assert.equal(isValidEnkaPayload({ playerInfo: [] }), false);
});

test('scheduled Enka normalization refreshes every profile-book statistic from playerInfo', async () => {
  const { normalizePlayerInfo } = await syncModule;
  const profile = normalizePlayerInfo('675891424', {
    region: 'NA',
    playerInfo: {
      level: 59,
      worldLevel: 9,
      finishAchievementNum: 1128,
      towerFloorIndex: 12,
      towerLevelIndex: 3,
      towerStarIndex: 36,
      theaterActIndex: 6,
      theaterStarIndex: 10,
      fetterCount: 22,
      stygianIndex: 3,
      stygianSeconds: 44
    }
  }, { syncedAt: '2026-12-05T12:00:00.000Z' });

  assert.equal(profile.genshinAchievements, '1128');
  assert.equal(profile.genshinAbyss, '12-3 (36★)');
  assert.equal(profile.genshinTheater, 'Act 6 (10★)');
  assert.equal(profile.genshinFriendship, '22');
  assert.equal(profile.genshinStygian, 'Stage 3 (44s)');
});

test('provider fetch retries transient and schema failures, then returns the first validated failover', async () => {
  const { fetchFirstValidated } = await syncModule;
  const calls = [];
  const waits = [];
  let primaryCalls = 0;
  const result = await fetchFirstValidated([
    {
      name: 'primary', url: 'https://example.test/primary', format: 'json', maxAttempts: 2,
      validate: (payload) => payload?.ok === true
    },
    {
      name: 'fallback', url: 'https://example.test/fallback', format: 'json',
      validate: (payload) => payload?.ok === true
    }
  ], {
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.endsWith('/primary')) {
        primaryCalls += 1;
        return primaryCalls === 1
          ? response(503, 'temporary upstream error')
          : response(200, JSON.stringify({ ok: false }));
      }
      return response(200, JSON.stringify({ ok: true, from: 'fallback' }));
    },
    retryDelayMs: 25,
    wait: async (ms) => waits.push(ms)
  });

  assert.equal(result.source, 'fallback');
  assert.deepEqual(result.value, { ok: true, from: 'fallback' });
  assert.deepEqual(calls, [
    'https://example.test/primary',
    'https://example.test/primary',
    'https://example.test/fallback'
  ]);
  assert.deepEqual(waits, [25]);
  assert.equal(result.attempts.length, 3);
  assert.equal(result.attempts.at(-1).valid, true);
  assert.match(result.attempts[1].error, /schema validation/);
});

test('provider body-size limits reject oversized feeds before they can be accepted', async () => {
  const { fetchFirstValidated } = await syncModule;
  const result = await fetchFirstValidated([
    {
      name: 'oversized primary', url: 'https://example.test/large', format: 'text', maxBytes: 4,
      validate: (value) => value === 'valid'
    },
    {
      name: 'small failover', url: 'https://example.test/small', format: 'text',
      validate: (value) => value === 'valid'
    }
  ], {
    fetchImpl: async (url) => url.endsWith('/large')
      ? response(200, 'oversized payload', { 'content-length': '16' })
      : response(200, 'valid'),
    retryDelayMs: 0,
    wait: async () => {}
  });
  assert.equal(result.source, 'small failover');
  assert.equal(result.value, 'valid');
  assert.match(result.attempts[0].error, /4-byte limit/);
});

test('Enka HTTP 424 is treated as transient and retried before preserving the profile', async () => {
  const { fetchFirstValidated } = await syncModule;
  let calls = 0;
  const waits = [];
  const result = await fetchFirstValidated([{
    name: 'Enka.Network', url: 'https://enka.test/profile', format: 'json',
    validate: (payload) => payload?.playerInfo?.level === 59
  }], {
    fetchImpl: async () => {
      calls += 1;
      return calls === 1 ? response(424, 'temporarily unavailable') : response(200, JSON.stringify({ playerInfo: { level: 59 } }));
    },
    retryDelayMs: 15,
    wait: async (ms) => waits.push(ms)
  });

  assert.equal(result.value.playerInfo.level, 59);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [15]);
});

test('Enka GitHub Contents fallback keeps its source branch and decodes wrapped JSON', async () => {
  const { decodeGithubContentsPayload, enkaDocsFallbackProvider } = await syncModule;
  const expected = { name: 'localized names' };
  const encoded = Buffer.from(JSON.stringify(expected)).toString('base64');
  const payload = { encoding: 'base64', content: `${encoded.slice(0, 8)}\n${encoded.slice(8)}` };
  const validate = (value) => value?.name === 'localized names';
  const provider = enkaDocsFallbackProvider(
    'https://raw.githubusercontent.com/EnkaNetwork/API-docs/main/store/gi/locs.json',
    validate
  );

  assert.deepEqual(decodeGithubContentsPayload(payload), expected);
  assert.equal(provider.url, 'https://api.github.com/repos/EnkaNetwork/API-docs/contents/store/gi/locs.json?ref=main');
  assert.equal(provider.validate(decodeGithubContentsPayload(payload)), true);
});

test('version metadata updates require explicit authoritative confirmation', async () => {
  const { syncVersionMetadata } = await syncModule;
  const html = `<title>Хайтэм? · Genshin Impact Live Station (v7.3)</title>\nconst CONFIG = {
  currentVersion: '7.3',
  currentVersionName: 'Version 7.3',
  currentVersionDate: '2026-12-16',
  currentVersionNotes: [],
  nextVersion: '7.4',
  nextVersionName: 'Version 7.4 — Details pending',
  nextVersionDate: '2027-01-27',
  nextVersionDateStatus: 'expected',
  nextVersionNotes: [
    'Estimated livestream and maintenance dates; awaiting official confirmation'
  ],
  /* ENKA:START */
`;
  const candidate = { bannerVersion: '7.4', versionReleaseDate: '2027-01-27' };
  const now = new Date('2026-12-05T00:00:00Z');

  const untrusted = syncVersionMetadata(html, candidate, now);
  assert.equal(untrusted.updated, false);
  assert.equal(untrusted.html, html);

  const invalidDate = syncVersionMetadata(html, { ...candidate, authoritative: true, versionReleaseDate: '2027-02-30' }, now);
  assert.equal(invalidDate.updated, false);
  assert.equal(invalidDate.html, html);

  const trusted = syncVersionMetadata(html, { ...candidate, authoritative: true }, now);
  assert.equal(trusted.updated, true);
  assert.match(trusted.html, /<title>Хайтэм\? · Genshin Impact Live Station \(v7\.3\)<\/title>/);
  assert.match(trusted.html, /nextVersion: "7\.4"/);
  assert.match(trusted.html, /nextVersionDate: "2027-01-27"/);
  assert.match(trusted.html, /nextVersionDateStatus: "confirmed"/);
  assert.match(trusted.html, /nextVersionNotes: \[/);
  assert.match(trusted.html, /Estimated livestream and maintenance dates; awaiting official confirmation/);

  const released = syncVersionMetadata(html, { ...candidate, authoritative: true }, new Date('2027-01-27T00:00:00Z'));
  assert.equal(released.updated, true);
  assert.match(released.html, /currentVersion: "7\.4"/);
  assert.match(released.html, /<title>Хайтэм\? · Genshin Impact Live Station \(v7\.4\)<\/title>/);
  assert.doesNotMatch(released.html, /<title>[^<]*\(v7\.3\)<\/title>/);
});

test('generated countdown and event cards use current config and synced event data', async () => {
  const { buildCountdownsBoardSvg, buildEventCalendarSvg, buildResetsBannersSvg } = await syncModule;
  const now = new Date('2026-12-05T12:00:00Z');
  const events = [{
    name: 'Event Wish: Aurora Banner', start: '2026-12-05', end: '2026-12-15', category: 'wish', reward: '5★ Wishes'
  }];
  const calendar = buildEventCalendarSvg(events, now, { version: '7.4', source: 'HoYoLAB Global' });
  const resetBoard = buildResetsBannersSvg(events, now, { currentVersion: '7.3', nextVersion: '7.4' });
  const countdownBoard = buildCountdownsBoardSvg({
    currentVersion: '7.3', nextVersion: '7.4', nextVersionName: 'Version 7.4 — Details pending', nextVersionDate: '2027-01-27', nextVersionDateStatus: 'expected',
    banner: {
      bannerTitle: 'Genshin Impact 7.3 Banner Countdown', bannerVersion: '7.3', bannerSubtitle: 'Nicole and Varka',
      bannerReleaseNote: 'Community estimate from Gengamer; awaiting official HoYoverse confirmation.',
      bannerTimesISO: { america: '2027-01-05T23:00:00Z', europe: '2027-01-05T17:00:00Z', asia: '2027-01-05T10:00:00Z' }
    },
    maintenance: {
      maintenanceTitle: 'Genshin Impact 7.4 Maintenance Countdown', maintenanceStartISO: '2027-01-26T22:00:00Z',
      maintenanceEndISO: '', maintenanceDurationMin: 0, maintenanceRewards: 'Primogems ×300',
      maintenanceNote: 'Estimated start; HoYoverse confirmation pending. End time unpublished.'
    },
    livestream: {
      livestreamLabel: 'Genshin Impact 7.4 Special Program Livestream', livestreamISO: '2027-01-15T12:00:00Z',
      livestreamDurationMin: 90, livestreamNote: 'Date listed by Gengamer; awaiting official HoYoverse confirmation.'
    }
  }, now);

  assert.match(calendar, /VERSION 7\.4 EVENT CALENDAR/);
  assert.match(calendar, /HoYoLAB Global/);
  assert.match(calendar, /Aurora Banner/);
  assert.match(resetBoard, /Aurora Banner/);
  assert.match(resetBoard, /12\/05/);
  assert.match(countdownBoard, /v7\.3 → v7\.4/);
  assert.match(countdownBoard, /EVENT WISH BANNER[\s\S]*?>EXPECTED<\/text>[\s\S]*?Community estimate/);
  assert.match(countdownBoard, /Next: Expected Jan 27/);
  assert.match(countdownBoard, /End time TBA/);
  assert.match(countdownBoard, /Date unconfirmed/);
  assert.match(countdownBoard, /Gengamer community timing estimates await official HoYoverse confirmation/);
  assert.doesNotMatch(countdownBoard, /5h/);
  assert.match(countdownBoard, /Genshin Impact Version 7\.4 Countdowns Board/);
  assert.doesNotMatch(countdownBoard, /Anastasya|Zibai/);

  const afterWindowResetsBoard = buildResetsBannersSvg([
    { name: 'Phase 2: Varka & Nicole', start: '2027-01-05', end: '2027-01-26', category: 'wish', reward: '5★ Wishes', desc: 'Confirmed reruns of Varka and Nicole. Exact times pending notice.' }
  ], new Date('2027-01-10T00:00:00Z'), { currentVersion: '7.3', nextVersion: '7.4' });
  assert.match(afterWindowResetsBoard, /EXPECTED/);
  assert.match(afterWindowResetsBoard, /EXPECTED · V7\.3 · 01\/05–01\/26/);
  assert.match(afterWindowResetsBoard, /Community estimate · awaiting official notice/);
  assert.doesNotMatch(afterWindowResetsBoard, />LIVE NOW</);

  const afterWindowBoard = buildCountdownsBoardSvg({
    currentVersion: '7.3', nextVersion: '7.4', nextVersionDate: '2027-01-27', nextVersionDateStatus: 'expected',
    banner: {
      bannerSubtitle: 'Nicole and Varka', bannerVersion: '7.3',
      bannerReleaseNote: 'Community estimate from Gengamer; awaiting official HoYoverse confirmation.',
      bannerTimesISO: { america: '2027-01-05T23:00:00Z', europe: '2027-01-05T17:00:00Z', asia: '2027-01-05T10:00:00Z' }
    },
    maintenance: {
      maintenanceTitle: 'Genshin Impact 7.4 Maintenance Countdown', maintenanceStartISO: '2027-01-26T22:00:00Z',
      maintenanceEndISO: '', maintenanceDurationMin: 0,
      maintenanceNote: 'Estimated start from Gengamer; no official maintenance confirmation.'
    },
    livestream: {
      livestreamLabel: 'Genshin Impact 7.4 Special Program Livestream', livestreamISO: '2027-01-15T12:00:00Z',
      livestreamDurationMin: 90, livestreamNote: 'Date listed by Gengamer; awaiting official HoYoverse confirmation.'
    }
  }, new Date('2027-01-27T04:00:00Z'));
  assert.match(afterWindowBoard, /Awaiting official notice/);
  assert.match(afterWindowBoard, /Expected start passed/);
  assert.match(afterWindowBoard, /Awaiting confirmation/);
  assert.doesNotMatch(afterWindowBoard, />LIVE NOW<|>IN MAINT<|>ENDED</);
});

test('sync CLI exposes independent Enka and events skip switches', async () => {
  const { parseArgs } = await syncModule;
  const options = parseArgs(['--skip-enka', '--skip-events', '--skip-codes', '--uid=123456789']);
  assert.equal(options.skipEnka, true);
  assert.equal(options.skipEvents, true);
  assert.equal(options.skipCodes, true);
  assert.equal(options.uid, '123456789');
});
