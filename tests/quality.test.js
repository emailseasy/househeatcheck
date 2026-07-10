import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDays, summarizeQuality, classifyTier, hasFullWinter } from '../src/engine/quality.js';
import { parseNaiveTimestamp } from '../src/engine/time.js';

const TZ = 'America/Toronto';

/** @param {string} date @param {number[]} hours @param {(h: number) => number|null} kwh */
function makeIntervals(date, hours, kwh = () => 1) {
  return hours.map((h) => ({
    key: /** @type {number} */ (parseNaiveTimestamp(`${date} ${String(h).padStart(2, '0')}:00`)),
    occ: /** @type {0|1} */ (0),
    kwh: kwh(h),
    temp: 5,
  }));
}

const ALL_HOURS = Array.from({ length: 24 }, (_, h) => h);

test('a full 24-valid-hour day is an analysis day', () => {
  const days = buildDays(makeIntervals('2025-01-10', ALL_HOURS));
  assert.equal(days[0].type, 'analysis');
  assert.equal(days[0].kwh, 24);
});

test('one invalid hour makes a partial day — excluded, visible, not normalized', () => {
  const days = buildDays(makeIntervals('2025-01-10', ALL_HOURS, (h) => (h === 7 ? null : 1)));
  assert.equal(days[0].type, 'partial');
  assert.equal(days[0].nValid, 23);
  assert.equal(days[0].kwh, 23); // sum of valid only, not scaled to 24
});

test('a missing hour makes a partial day', () => {
  const days = buildDays(makeIntervals('2025-01-10', ALL_HOURS.filter((h) => h !== 7)));
  assert.equal(days[0].type, 'partial');
});

test('spring-forward 23h day: type dst with zone; missing hour is a DST artifact', () => {
  const intervals = makeIntervals('2026-03-08', ALL_HOURS.filter((h) => h !== 2));
  const days = buildDays(intervals, TZ);
  assert.equal(days[0].type, 'dst');
  const q = summarizeQuality(intervals, days, null, { zone: TZ });
  assert.equal(q.missingHours, 0);
  assert.equal(q.dstSkippedHours, 1);
  assert.equal(q.daysAnalysis, 0); // dst day never enters analysis
  // Without a zone, the same short day is just partial with a missing hour.
  const daysNoZone = buildDays(intervals);
  assert.equal(daysNoZone[0].type, 'partial');
  const qNoZone = summarizeQuality(intervals, daysNoZone, null, { zone: null });
  assert.equal(qNoZone.missingHours, 1);
});

/** @param {Partial<Parameters<typeof classifyTier>[0]>} over */
function tierOf(over) {
  return classifyTier({
    medianDailyKwh: 100,
    nDays: 400,
    heatDays: 150,
    coldDays: 40,
    coldestDailyTmean: -20,
    designTempC: -25,
    slope: -6,
    r2: 0.9,
    wintersConsistent: true,
    hasFullWinter: true,
    ...over,
  }).tier;
}

test('tier boundaries: insufficient rules', () => {
  assert.equal(tierOf({}), 'strong');
  assert.equal(tierOf({ medianDailyKwh: 501 }), 'insufficient'); // suspected wrong units
  assert.equal(tierOf({ medianDailyKwh: 500 }), 'strong');
  assert.equal(tierOf({ nDays: 29 }), 'insufficient');
  assert.equal(tierOf({ nDays: 30 }), 'strong');
  assert.equal(tierOf({ heatDays: 9 }), 'insufficient');
  assert.equal(tierOf({ slope: 0.1 }), 'insufficient'); // no heating signal
  assert.equal(tierOf({ r2: 0.49 }), 'insufficient');
});

test('tier boundaries: strong vs usable vs weak', () => {
  assert.equal(tierOf({ coldDays: 19 }), 'usable'); // fails strong, heatDays≥60 & r2≥0.7
  assert.equal(tierOf({ coldDays: 20 }), 'strong');
  assert.equal(tierOf({ coldestDailyTmean: -15 }), 'strong'); // gap exactly 10
  assert.equal(tierOf({ coldestDailyTmean: -14.9 }), 'usable'); // gap 10.1
  assert.equal(tierOf({ r2: 0.85 }), 'strong');
  assert.equal(tierOf({ r2: 0.849 }), 'usable');
  assert.equal(tierOf({ wintersConsistent: false }), 'usable');
  assert.equal(tierOf({ hasFullWinter: false }), 'usable');
  assert.equal(tierOf({ r2: 0.849, heatDays: 59 }), 'weak');
  assert.equal(tierOf({ r2: 0.69, coldDays: 5 }), 'weak');
});

/** @param {string} ym @param {number} n */
function monthDays(ym, n) {
  return Array.from({ length: n }, (_, i) => ({
    date: `${ym}-${String(i + 1).padStart(2, '0')}`,
    nIntervals: 24,
    nValid: 24,
    kwh: 100,
    tmean: -5,
    tmin: null,
    tmax: null,
    type: /** @type {'analysis'} */ ('analysis'),
  }));
}

test('hasFullWinter: Dec–Feb each need ≥25 analysis days', () => {
  assert.ok(hasFullWinter([...monthDays('2024-12', 25), ...monthDays('2025-01', 25), ...monthDays('2025-02', 25)]));
  assert.ok(!hasFullWinter([...monthDays('2024-12', 25), ...monthDays('2025-01', 25), ...monthDays('2025-02', 24)]));
  // Dec 2024 pairs with Jan/Feb 2025, not Jan/Feb 2024
  assert.ok(!hasFullWinter([...monthDays('2024-12', 31), ...monthDays('2024-01', 31), ...monthDays('2024-02', 28)]));
});
