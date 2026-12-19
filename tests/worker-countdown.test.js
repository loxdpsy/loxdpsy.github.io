const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const workerSource = fs.readFileSync(path.join(__dirname, '..', 'worker', 'enka-proxy.js'), 'utf8');
const executableWorkerSource = workerSource
  .replace(/^export function /gm, 'function ')
  .replace(/^export default \{/m, 'globalThis.worker = {');
assert.notEqual(executableWorkerSource, workerSource, 'Expected to find the Cloudflare Worker export');

const context = vm.createContext({ console });
vm.runInContext(`${executableWorkerSource}\nglobalThis.countdownParsers = { parseHumanDateToISO, parseBannerHtml, parseLivestreamHtml, parseMaintenanceHtml, normalizeEnkaPayload };`, context, {
  filename: 'worker/enka-proxy.js'
});

const { parseHumanDateToISO, parseBannerHtml, parseLivestreamHtml, parseMaintenanceHtml, normalizeEnkaPayload } = context.countdownParsers;
const now = new Date('2026-12-16T00:00:00Z');

test('worker profile normalization exposes Enka achievement, endgame, friendship, and Stygian stats', () => {
  const profile = normalizeEnkaPayload('675891424', {
    region: 'NA',
    ttl: 300,
    playerInfo: {
      level: 59, worldLevel: 9, finishAchievementNum: 1128,
      towerFloorIndex: 12, towerLevelIndex: 3, towerStarIndex: 36,
      theaterActIndex: 6, theaterStarIndex: 10, fetterCount: 22,
      stygianIndex: 3, stygianSeconds: 44
    }
  });
  assert.equal(profile.achievements, 1128);
  assert.equal(profile.abyss, '12-3');
  assert.equal(profile.abyssStars, 36);
  assert.equal(profile.theaterAct, 6);
  assert.equal(profile.theaterStars, 10);
  assert.equal(profile.friendshipCount, 22);
  assert.equal(profile.stygian, 'Stage 3 (44s)');
  assert.equal(profile.stygianIndex, 3);
  assert.equal(profile.stygianSeconds, 44);

  const zeroStars = normalizeEnkaPayload('675891424', {
    playerInfo: { towerFloorIndex: 12, towerLevelIndex: 3, towerStarIndex: 0, theaterActIndex: 6, theaterStarIndex: 0 }
  });
  assert.equal(zeroStars.abyssStars, 0);
  assert.equal(zeroStars.theaterStars, 0);
});

test('worker countdown parser normalizes GMT offsets and rejects out-of-range offsets', () => {
  assert.equal(parseHumanDateToISO('January 27, 2027 at 6:00 AM GMT+8', now), '2027-01-26T22:00:00Z');
  assert.equal(parseHumanDateToISO('January 27, 2027 at 6:00 AM GMT+15', now), '');
});

test('worker banner and livestream parsers mark Gengamer dates as community estimates', () => {
  const banner = parseBannerHtml(`
    <h1>Genshin Impact 7.3 Banner Countdown</h1>
    <h2>Nicole and Varka Banner Countdown</h2>
    <p>Asia Release Date &amp; Time: Tuesday, January 5, 2027 at 6:00 PM GMT+8</p>
    <p>Europe Release Date &amp; Time: Wednesday, January 6, 2027 at 1:00 AM GMT+8</p>
    <p>America Release Date &amp; Time: Wednesday, January 6, 2027 at 7:00 AM GMT+8</p>
  `, now);
  assert.deepEqual({ ...banner.bannerTimesISO }, {
    asia: '2027-01-05T10:00:00Z',
    europe: '2027-01-05T17:00:00Z',
    america: '2027-01-05T23:00:00Z'
  });
  assert.match(banner.bannerReleaseNote, /Community estimate from Gengamer; awaiting official HoYoverse confirmation/i);

  const livestream = parseLivestreamHtml(`
    <h1>Genshin Impact 7.4 Livestream Date, Countdown, and Codes</h1>
    <p>Release Date &amp; Time: Friday, January 15, 2027 at 8:00 PM GMT+8</p>
  `, now);
  assert.equal(livestream.livestream.livestreamISO, '2027-01-15T12:00:00Z');
  assert.match(livestream.livestream.livestreamNote, /Estimated community listing.*awaiting official HoYoverse/i);
});

test('worker hides livestream codes without a future expiry and clears a source-marked expired batch', () => {
  const row = '<tr><td>Primogem ×60, Adventurer\'s Experience ×5</td><td><a href="https://genshin.hoyoverse.com/en/gift?code=ABC123">ABC123</a></td></tr>';
  const active = parseLivestreamHtml(`
    <h1>Genshin Impact 7.3 Livestream Codes</h1>
    ${row}
    <p>Valid until: December 20, 2026 at 12:00 PM UTC</p>
  `, now);
  assert.equal(active.codes.codesStatus, 'active');
  assert.equal(active.codes.codesExpiresISO, '2026-12-20T12:00:00Z');
  assert.equal(active.codes.codesTotalReward, '60 Primogems');
  assert.deepEqual(Array.from(active.codes.livestreamCodes, (code) => code.code), ['ABC123']);

  const unknown = parseLivestreamHtml(`
    <h1>Genshin Impact 7.3 Livestream Codes</h1>
    ${row}
    <p>Status: Active</p>
  `, now);
  assert.equal(unknown.codes.codesStatus, 'unverified');
  assert.deepEqual(Array.from(unknown.codes.livestreamCodes), []);
  assert.equal(unknown.codes.codesExpiresISO, '');

  const expired = parseLivestreamHtml(`
    <h1>Genshin Impact 7.3 Livestream Codes</h1>
    ${row}
    <p>Status: Expired</p>
  `, now);
  assert.equal(expired.codes.codesStatus, 'expired');
  assert.deepEqual(Array.from(expired.codes.livestreamCodes), []);
  assert.equal(expired.codes.codesExpiresISO, '');

  const contradictory = parseLivestreamHtml(`
    <h1>Genshin Impact 7.3 Livestream Codes</h1>
    ${row}
    <p>Status: Expired</p>
    <p>Valid until: December 20, 2026 at 12:00 PM UTC</p>
  `, now);
  assert.equal(contradictory.codes.codesStatus, 'expired');
  assert.equal(contradictory.codes.codesExpiresISO, '');
  assert.deepEqual(Array.from(contradictory.codes.livestreamCodes), []);

  const emptyListing = parseLivestreamHtml('<h1>Genshin Impact 7.4 Livestream Countdown</h1>', now);
  assert.equal(emptyListing.codes.codesStatus, 'unverified');
  assert.deepEqual(Array.from(emptyListing.codes.livestreamCodes), []);
});

test('worker maintenance feed leaves an unpublished end and duration blank', () => {
  const maintenance = parseMaintenanceHtml(`
    <h1>Genshin Impact 7.4 Maintenance Countdown</h1>
    <p>Start Date &amp; Time: Wednesday, January 27, 2027 at 6:00 AM GMT+8</p>
    <p>Maintenance Rewards: Primogems x300</p>
  `, now);

  assert.equal(maintenance.title, 'Genshin Impact 7.4 Maintenance Countdown');
  assert.equal(maintenance.startISO, '2027-01-26T22:00:00Z');
  assert.equal(maintenance.endISO, '');
  assert.equal(maintenance.durationMin, 0);
  assert.equal(maintenance.rewards, 'Primogems ×300');
  assert.match(maintenance.note, /end time is unpublished.*no duration is assumed/i);
});

test('worker accepts a reasonable explicitly listed maintenance end without synthesizing one', () => {
  const maintenance = parseMaintenanceHtml(`
    <h1>Genshin Impact 7.4 Maintenance Countdown</h1>
    <p>Start Date &amp; Time: Wednesday, January 27, 2027 at 6:00 AM GMT+8</p>
    <p>End Date &amp; Time: Wednesday, January 27, 2027 at 11:00 AM GMT+8</p>
  `, now);

  assert.equal(maintenance.startISO, '2027-01-26T22:00:00Z');
  assert.equal(maintenance.endISO, '2027-01-27T03:00:00Z');
  assert.equal(maintenance.durationMin, 300);
  assert.match(maintenance.note, /community estimates.*awaiting official HoYoverse confirmation/i);
});
