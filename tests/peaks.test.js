import test from 'node:test';
import assert from 'node:assert/strict';
import { rollingPeak } from '../src/engine/peaks.js';
import { parseNaiveTimestamp } from '../src/engine/time.js';

/** @param {{h: number, kwh: number|null, temp?: number|null, occ?: 0|1}[]} spec */
function intervals(spec) {
  return spec.map((s) => ({
    key: /** @type {number} */ (parseNaiveTimestamp('2025-01-10 00:00')) + s.h * 60,
    occ: /** @type {0|1} */ (s.occ ?? 0),
    kwh: s.kwh,
    temp: s.temp === undefined ? -10 : s.temp,
  }));
}

test('a window never spans a missing hour', () => {
  // Hours 0–4 and 6–11 (hour 5 absent). High values sit around the gap: a fake
  // 6h window 2..8 would average 10; legitimate windows must exclude it.
  const spec = [];
  for (const h of [0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11]) {
    spec.push({ h, kwh: h >= 2 && h <= 8 ? 10 : 1 });
  }
  const p = rollingPeak(intervals(spec), 6);
  // Best real window is 6..11: (10,10,10,1,1,1)/6 = 5.5
  assert.equal(p?.maxKw, 5.5);
});

test('a window never spans an invalid (null) hour', () => {
  const spec = [];
  for (let h = 0; h < 12; h++) spec.push({ h, kwh: h === 5 ? null : h >= 2 && h <= 8 ? 10 : 1 });
  const p = rollingPeak(intervals(spec), 6);
  assert.equal(p?.maxKw, 5.5);
});

test('returns null when no full window exists', () => {
  assert.equal(rollingPeak(intervals([{ h: 0, kwh: 1 }, { h: 1, kwh: 1 }]), 6), null);
});

test('DST fall-back occ pair is consecutive: 25 intervals form one run', () => {
  const spec = [];
  for (let h = 0; h < 24; h++) spec.push({ h, kwh: 1 });
  spec.splice(2, 0, { h: 1, kwh: 1, occ: /** @type {1} */ (1) }); // second 01:00
  const p = rollingPeak(intervals(spec), 25);
  assert.equal(p?.maxKw, 1);
});

test('baseload subtraction and cold-window filter (heating attribution)', () => {
  const spec = [];
  for (let h = 0; h < 12; h++) spec.push({ h, kwh: 5, temp: h < 6 ? -10 : 15 });
  // Raw peak: any window averages 5.
  assert.equal(rollingPeak(intervals(spec), 6)?.maxKw, 5);
  // Attributed: base 24 kWh/day = 1 kW/h → 4; only the cold window (hours 0–5) qualifies.
  const p = rollingPeak(intervals(spec), 6, { baseKwhDay: 24, maxWindowTempC: 0 });
  assert.equal(p?.maxKw, 4);
  assert.equal(p?.tempMean, -10);
  // A null temp inside the only cold window disqualifies it under the filter.
  const spec2 = spec.map((s, i) => (i === 3 ? { ...s, temp: null } : s));
  assert.equal(rollingPeak(intervals(spec2), 6, { baseKwhDay: 24, maxWindowTempC: 0 }), null);
});
