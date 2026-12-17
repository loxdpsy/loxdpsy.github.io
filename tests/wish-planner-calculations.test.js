const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const core = fs.readFileSync(path.join(__dirname, '..', 'js', 'core.js'), 'utf8');

function extractFunction(name) {
  const start = core.indexOf(`  function ${name}(`);
  assert.notEqual(start, -1, `Missing ${name} in shared core`);
  const end = core.indexOf('\n  }', start);
  assert.notEqual(end, -1, `Missing end of ${name} in shared core`);
  return core.slice(start, end + '\n  }'.length);
}

const helperNames = [
  'computeEstimatedPityOdds',
  'parsePrimogemRewardAmount',
  'getCommunityActiveCodeEntries',
  'getCommunityListedCodePrimogems',
  'calculateSavedPrimogems',
  'calculateWishTierTotals',
  'estimateEraWishTierTotals',
  'estimateProfileEndgameRewards',
  'resolveWishPlannerHorizons',
  'spendWishBalances'
];
const helpers = helperNames.map(extractFunction).join('\n');
const calculations = vm.runInNewContext(`${helpers}\nglobalThis.calculations = { ${helperNames.join(', ')} };\ncalculations;`);

const { 
  calculateSavedPrimogems,
  calculateWishTierTotals,
  computeEstimatedPityOdds,
  estimateEraWishTierTotals,
  estimateProfileEndgameRewards,
  getCommunityActiveCodeEntries,
  getCommunityListedCodePrimogems,
  parsePrimogemRewardAmount,
  resolveWishPlannerHorizons,
  spendWishBalances
} = calculations;

const NOW = Date.parse('2026-12-05T00:00:00Z');

test('estimated pity odds use explicit banner-specific base rates and selected guarantee state', () => {
  const char = computeEstimatedPityOdds(1, 0, false, 'char');
  const charGuaranteed = computeEstimatedPityOdds(1, 0, true, 'char');
  const weapon = computeEstimatedPityOdds(1, 0, false, 'weap');
  const weaponPath = computeEstimatedPityOdds(1, 0, true, 'weap');

  assert.ok(Math.abs(char.any - 0.006) < 1e-12);
  assert.ok(Math.abs(char.c0 - 0.003) < 1e-12);
  assert.ok(Math.abs(charGuaranteed.c0 - 0.006) < 1e-12);
  assert.ok(Math.abs(weapon.any - 0.007) < 1e-12);
  assert.ok(Math.abs(weapon.c0 - 0.002625) < 1e-12);
  assert.ok(Math.abs(weaponPath.c0 - 0.007) < 1e-12);
});

test('estimated odds respect hard pity and the two-five-star worst-case path/character guarantee', () => {
  assert.equal(computeEstimatedPityOdds(1, 89, false, 'char').any, 1);
  assert.equal(computeEstimatedPityOdds(1, 79, false, 'weap').any, 1);
  assert.ok(computeEstimatedPityOdds(90, 0, true, 'char').c0 > 1 - 1e-10);
  assert.ok(computeEstimatedPityOdds(80, 0, true, 'weap').c0 > 1 - 1e-10);
  assert.ok(computeEstimatedPityOdds(180, 0, false, 'char').c0 > 1 - 1e-10);
  assert.ok(computeEstimatedPityOdds(160, 0, false, 'weap').c0 > 1 - 1e-10);

  const partial = computeEstimatedPityOdds(80, 0, false, 'weap');
  assert.ok(partial.c0 > 0 && partial.c0 < 1, 'no path point means the target is not guaranteed within one 80-pull cycle');
  assert.ok(partial.c0 >= partial.c1 && partial.c1 >= partial.c2);
});

test('Primogem rewards are parsed in common formats and only community-active, future code batches add income', () => {
  assert.equal(parsePrimogemRewardAmount('Primogem ×60'), 60);
  assert.equal(parsePrimogemRewardAmount('100 Primogems'), 100);
  assert.equal(parsePrimogemRewardAmount('Primogems x 300'), 300);
  assert.equal(parsePrimogemRewardAmount('Adventurer’s Experience ×5'), 0);

  const codes = {
    codesStatus: 'active',
    codesExpiresISO: '2026-12-08T00:00:00Z',
    livestreamCodes: [
      { code: 'ABC123', rewards: 'Primogem ×60, Adventurer’s Experience ×5' },
      { code: 'DEF456', rewards: '100 Primogems' },
      { code: 'GHI789', rewards: 'Primogems ×300' },
      { code: 'NOT VALID', rewards: '999 Primogems' }
    ]
  };
  assert.deepEqual(Array.from(getCommunityActiveCodeEntries(codes, NOW), (item) => item.code), ['ABC123', 'DEF456', 'GHI789']);
  assert.equal(getCommunityListedCodePrimogems(codes, NOW), 460);
  assert.deepEqual(Array.from(getCommunityActiveCodeEntries({
    ...codes, livestreamCodes: [{ code: 'INVALID-CODE', rewards: '999 Primogems' }]
  }, NOW)), []);
  assert.deepEqual(Array.from(getCommunityActiveCodeEntries({ ...codes, codesStatus: 'unverified' }, NOW)), []);
  assert.equal(getCommunityListedCodePrimogems({ ...codes, codesStatus: 'unverified' }, NOW), 0);
  assert.deepEqual(Array.from(getCommunityActiveCodeEntries({ ...codes, codesExpiresISO: '' }, NOW)), []);
  assert.equal(getCommunityListedCodePrimogems({ ...codes, codesExpiresISO: '' }, NOW), 0);
  assert.deepEqual(Array.from(getCommunityActiveCodeEntries({
    ...codes, codesExpiresISO: '2026-12-04T00:00:00Z'
  }, NOW)), []);
  assert.equal(getCommunityListedCodePrimogems({ ...codes, codesExpiresISO: '2026-12-04T00:00:00Z' }, NOW), 0);
});

test('savings, forecast tiers, and manual wish logging account for every balance once', () => {
  const saved = calculateSavedPrimogems({ primos: 4800, crystals: 0, fates: 10, glitter: 15 });
  assert.equal(saved, 6880);
  assert.equal(Math.floor(saved / 160), 43);
  assert.equal(calculateSavedPrimogems({ primos: -10, crystals: Infinity, fates: NaN, glitter: -4 }), 0);

  const tiers = calculateWishTierTotals(saved, 4000, 42, 1, 100);
  assert.deepEqual({ ...tiers.totals }, { f2p: 10880, welkin: 15080, bp: 12200, both: 16400 });
  assert.deepEqual({ ...tiers.wishes }, { f2p: 68, welkin: 94, bp: 76, both: 102 });
  assert.equal(tiers.welkinExtra, 4200);
  assert.equal(tiers.bpExtra, 1320);

  assert.deepEqual({ ...spendWishBalances({ fates: 10, glitter: 15, primos: 4800, crystals: 300 }, 12) }, {
    fates: 0, glitter: 5, primos: 4800, crystals: 300
  });
  assert.deepEqual({ ...spendWishBalances({ fates: 10, glitter: 15, primos: 4800, crystals: 300 }, 15) }, {
    fates: 0, glitter: 0, primos: 4480, crystals: 300
  });
  assert.deepEqual({ ...spendWishBalances({ fates: 0, glitter: 0, primos: 100, crystals: 220 }, 2) }, {
    fates: 0, glitter: 0, primos: 0, crystals: 0
  });
});

test('historical Welkin and Battle Pass add-ons normalize to 42-day patches', () => {
  const tiers = estimateEraWishTierTotals({ f2pWishes: 40, patches: 2 }, 90);
  assert.equal(tiers.f2p, 40);
  assert.equal(tiers.welkin, 87.25);
  assert.equal(tiers.bp, 56.5);
  assert.equal(tiers.both, 103.75);
});

test('profile rewards estimate shares of the configured Abyss, Theater, and Stygian maxima', () => {
  const estimate = estimateProfileEndgameRewards({
    genshinAbyss: '11-3 (27★)',
    genshinTheater: 'Act 6 (5★)',
    genshinStygian: 'Stage 3 (44s)'
  });
  assert.equal(estimate.abyssPrimos, 600);
  assert.equal(estimate.theaterPrimos, 600);
  assert.equal(estimate.stygianPrimos, 450);
  assert.equal(estimate.totalPrimos, 1650);
  assert.equal(estimate.ratio, 1650 / 2250);

  const unavailable = estimateProfileEndgameRewards({});
  assert.equal(unavailable.totalPrimos, 0);
  assert.equal(unavailable.ratio, 0);
});

test('planner deadlines follow configured banner and patch dates, with safe TBA fallbacks', () => {
  const start = Date.parse('2026-12-05T00:00:00Z');
  const target = Date.parse('2027-01-05T23:00:00Z');
  const config = {
    currentVersion: '7.3',
    bannerEndISO: 'not-a-date',
    bannerReleaseNote: 'Community estimate; awaiting official confirmation.',
    maintenanceStartISO: '2027-01-26T22:00:00Z',
    maintenanceNote: 'Estimated community start.',
    nextVersionDate: '2027-01-27',
    nextVersionDateStatus: 'expected'
  };
  const horizons = resolveWishPlannerHorizons(config, target, start);
  assert.equal(horizons.currentVersionLabel, '7.3');
  assert.equal(horizons.bannerEndISO, new Date(target).toISOString());
  assert.equal(horizons.bannerChangeDays, 32);
  assert.equal(horizons.fullPatchEndISO, '2027-01-26T22:00:00.000Z');
  assert.equal(horizons.fullPatchDays, 53);
  assert.equal(horizons.bannerDateIsEstimated, true);
  assert.equal(horizons.fullPatchDateIsEstimated, true);

  const stale = resolveWishPlannerHorizons({
    ...config,
    bannerEndISO: '2026-12-04T00:00:00Z',
    maintenanceStartISO: '2026-12-04T00:00:00Z'
  }, target, start);
  assert.equal(stale.bannerEndISO, new Date(target).toISOString());
  assert.equal(stale.fullPatchEndISO, '2027-01-27T00:00:00.000Z');

  const explicit = resolveWishPlannerHorizons({
    ...config,
    bannerEndISO: '2027-01-04T00:00:00Z',
    maintenanceStartISO: 'invalid'
  }, target, start);
  assert.equal(explicit.bannerEndISO, '2027-01-04T00:00:00.000Z');
  assert.equal(explicit.fullPatchEndISO, '2027-01-27T00:00:00.000Z');

  const unknown = resolveWishPlannerHorizons({ currentVersion: '7.4' }, NaN, start);
  assert.equal(unknown.bannerEndISO, '');
  assert.equal(unknown.bannerChangeDays, 0);
  assert.equal(unknown.fullPatchEndISO, '');
  assert.equal(unknown.fullPatchDays, 0);

  const allStale = resolveWishPlannerHorizons({
    currentVersion: '7.3',
    bannerEndISO: '2026-12-04T00:00:00Z',
    maintenanceStartISO: '2026-12-04T00:00:00Z',
    nextVersionDate: '2026-12-04'
  }, Date.parse('2026-12-04T00:00:00Z'), start);
  assert.equal(allStale.bannerEndISO, '');
  assert.equal(allStale.bannerChangeDays, 0);
  assert.equal(allStale.fullPatchEndISO, '');
  assert.equal(allStale.fullPatchDays, 0);
});
