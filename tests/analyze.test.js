/**
 * End-to-end analyze() on synthetic DAILY data: the report path for homes
 * without hourly exports. Recovery peaks must be omitted, capacity computed.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/engine/analyze.js';

/** Deterministic daily fixture: kwh = 115 − 6.2·T for heating days (perfect
 * line), plus mild days at 12 kWh/day (the baseload). */
function makeDailyRows() {
  /** @type {{date: string, kwh: number|null, tmean: number|null}[]} */
  const rows = [];
  const start = Date.UTC(2025, 0, 1);
  let i = 0;
  const push = (/** @type {number} */ tmean, /** @type {number} */ kwh) => {
    rows.push({ date: new Date(start + i * 86400000).toISOString().slice(0, 10), kwh, tmean });
    i++;
  };
  for (let d = 0; d < 70; d++) {
    const t = -15 + (24 * d) / 69; // −15 … +9 °C
    push(t, 115 - 6.2 * t);
  }
  for (let d = 0; d < 10; d++) push(16 + (d % 4), 12); // mild baseload days
  return rows;
}

const r = /** @type {Record<string, any>} */ (
  analyze({
    kind: 'daily',
    dailyRows: makeDailyRows(),
    designTempC: -25,
    heatingType: 'baseboard',
  })
);

test('daily data: usable tier (no full winter), capacity computed, peaks omitted', () => {
  assert.equal(r.insufficient, false);
  assert.equal(r.tier, 'usable'); // 70 heating days, perfect fit, but no Dec–Feb winter
  assert.equal(r.peaks, null); // recovery peaks impossible with daily data
  assert.ok(Math.abs(r.capacity.pointKw - 10.75) < 1e-9); // (115 + 155 − 12)/24
  assert.equal(r.capacity.displayLoKw, 10.5); // zero-width raw band rounds outward
  assert.equal(r.capacity.displayHiKw, 11.0);
  assert.deepEqual(r.backup, { minKw: 15, recommendedKw: 15 });
});

test('daily data: too few days → insufficient with explanation, no numbers', () => {
  const small = analyze({
    kind: 'daily',
    dailyRows: makeDailyRows().slice(0, 25),
    designTempC: -25,
    heatingType: 'baseboard',
  });
  assert.equal(/** @type {Record<string, any>} */ (small).insufficient, true);
  assert.ok(!('capacity' in small));
});

test('baseload override shifts the band without changing its width', () => {
  const adj = /** @type {Record<string, any>} */ (
    analyze({
      kind: 'daily',
      dailyRows: makeDailyRows(),
      designTempC: -25,
      heatingType: 'baseboard',
      baseloadOverrideKwhDay: 20,
    })
  );
  assert.equal(adj.baseload.expectedKwhDay, 20);
  assert.equal(adj.baseload.overridden, true);
  const width = adj.baseload.highKwhDay - adj.baseload.lowKwhDay;
  assert.equal(width, r.baseload.highKwhDay - r.baseload.lowKwhDay);
  // Higher assumed baseload → lower heating estimate: (115+155−20)/24
  assert.ok(Math.abs(adj.capacity.pointKw - 250 / 24) < 1e-9);
});
