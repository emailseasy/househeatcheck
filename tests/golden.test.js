/**
 * Golden test against the reference dataset: the repo's own 24-month
 * Hydro-Québec export set (../../hourly/hour_*.csv). Values pinned from the
 * validated session analysis (see plan) — App_Requirements.md §15.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { readFile, parseHqFile, mergeHourlyFiles } from '../src/engine/parse.js';
import { analyze } from '../src/engine/analyze.js';

const hourlyDir = fileURLToPath(new URL('../../hourly/', import.meta.url));

function loadFixture() {
  const names = readdirSync(hourlyDir)
    .filter((n) => /^hour_.*\.csv$/.test(n))
    .sort();
  assert.equal(names.length, 12, 'expected the 12 reference export files');
  const files = names.map((n) => {
    const f = readFile(new Uint8Array(readFileSync(path.join(hourlyDir, n))), n);
    assert.equal(f.format, 'hq-hourly', `${n} should sniff as hq-hourly`);
    assert.equal(f.encoding, 'windows-1252', `${n} should decode as windows-1252 (latin-1 °C)`);
    return parseHqFile(f.rows, n);
  });
  return mergeHourlyFiles(files, { zone: null });
}

const merged = loadFixture();
const result = analyze({
  kind: 'hourly',
  intervals: merged.intervals,
  mergeMeta: merged.meta,
  zone: null,
  designTempC: -25,
  heatingType: 'electric_furnace',
  hasAC: false,
});
assert.ok(!('gated' in result));
const r = /** @type {Exclude<typeof result, {gated: string}> & {insufficient: false} & Record<string, any>} */ (result);

/** @param {number} x @param {number} lo @param {number} hi @param {string} label */
function within(x, lo, hi, label) {
  assert.ok(x >= lo && x <= hi, `${label} = ${x} expected in [${lo}, ${hi}]`);
}

test('merge: 17,496 unique hours, 0 missing, 22 invalid kWh, no conflicts', () => {
  assert.equal(r.quality.uniqueHours, 17496);
  assert.equal(r.quality.missingHours, 0);
  assert.equal(r.quality.dstSkippedHours, 0);
  assert.equal(r.quality.invalidKwh, 22);
  assert.equal(r.quality.conflicts, 0);
  assert.equal(r.quality.duplicatesDropped, 0, 'the 12 reference files are contiguous, not overlapping');
  assert.equal(r.quality.dstPairs, 0, 'HQ standard time never produces DST pairs');
});

test('days: 725 analysis / 4 partial (listed), no DST days', () => {
  assert.equal(r.quality.daysTotal, 729);
  assert.equal(r.quality.daysAnalysis, 725);
  assert.deepEqual(r.quality.partialDays, [
    { date: '2024-12-03', nValid: 18 },
    { date: '2025-09-10', nValid: 23 },
    { date: '2025-09-11', nValid: 16 },
    { date: '2025-09-12', nValid: 17 },
  ]);
  assert.deepEqual(r.quality.dstDays, []);
});

test('tier: Strong', () => {
  assert.equal(r.tier, 'strong');
  assert.ok(r.quality.hasFullWinter);
  assert.ok(r.quality.coldDays >= 20);
});

test('baseload: median 0.45–0.55 kW, band overlaps the 0.30–0.50 reference band', () => {
  assert.ok(r.baseload.ok);
  within(r.baseload.expectedKw, 0.45, 0.55, 'baseload expected');
  assert.ok(r.baseload.lowKw <= 0.5 && r.baseload.highKw >= 0.3, 'band must overlap [0.30, 0.50]');
});

test('heat fit: slope 240–270 W/°C, R² ≥ 0.85, two winters within 10%', () => {
  within(r.slopeWPerC, 240, 270, 'slope W/°C');
  assert.ok(r.r2 >= 0.85, `R² = ${r.r2}`);
  assert.equal(r.fits.winters.length, 2);
  assert.ok(r.fits.maxWinterSlopeRelDiff <= 0.1, `winter slope rel diff = ${r.fits.maxWinterSlopeRelDiff}`);
  within(r.balancePointC, 15, 18, 'balance point °C');
});

test('capacity layers: point / raw bounds / display range / spec range / overlap rule', () => {
  within(r.capacity.pointKw, 10.5, 11.0, 'point @ −25°C');
  within(r.capacity.rawLoKw, 10.0, 10.3, 'raw low');
  within(r.capacity.rawHiKw, 11.0, 11.3, 'raw high');
  assert.equal(r.capacity.displayLoKw, 10.0);
  assert.equal(r.capacity.displayHiKw, 11.5);
  within(r.capacity.pointKw, 10.5, 12.5, 'point inside App_Requirements §15 range');
  assert.ok(
    r.capacity.displayLoKw <= 12 && r.capacity.displayHiKw >= 11,
    'displayed range must overlap the 11–12 kW reference band',
  );
});

test('sensitivity: ~12 kW at −30 °C (ties to the 11–12 kW @ −26…−30 °C conclusion)', () => {
  const at30 = r.sensitivity.find((s) => s.tempC === -30);
  within(at30.loadKw, 11.8, 12.3, 'load @ −30°C');
});

test('recovery peaks: raw 6h 16.9–17.3 kW, raw 24h 11.3–12.2 kW, heating-attributed 6h', () => {
  within(r.peaks.raw6h.maxKw, 16.9, 17.3, 'raw 6h peak');
  within(r.peaks.raw24h.maxKw, 11.3, 12.2, 'raw 24h peak');
  assert.ok(r.peaks.raw6h.tempMean <= -15, 'peak window should be a cold snap');
  within(r.peaks.heating6h.maxKw, 16.3, 16.8, 'heating-attributed 6h peak');
});

test('backup heat: 15 kW recommendation (matches the signed reference decision)', () => {
  assert.equal(r.backup.recommendedKw, 15);
  assert.equal(r.backup.minKw, 15);
});

test('ton class shopping aid: 3 to 3.5 ton class', () => {
  assert.equal(r.tons.low, 3);
  assert.equal(r.tons.high, 3.5);
});

test('coldest-days cross-check agrees with the regression', () => {
  assert.equal(r.crossCheck.rows.length, 12);
  within(r.crossCheck.medianRelDiff, 0.05, 0.1, 'cross-check median rel diff');
  assert.equal(r.crossCheck.disagrees, false);
});

test('heat-pump-primary gate refuses to produce numbers', () => {
  const gated = analyze({
    kind: 'hourly',
    intervals: merged.intervals,
    mergeMeta: merged.meta,
    designTempC: -25,
    heatingType: 'heat_pump',
  });
  assert.deepEqual(gated, { gated: 'heat-pump-primary' });
});
