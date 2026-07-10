import test from 'node:test';
import assert from 'node:assert/strict';
import { ceilToStandardKw, nearestTonClass, tonClassRange, backupHeat, ductCheck, coolingSignal } from '../src/engine/sizing.js';

test('standard backup element sizes', () => {
  assert.equal(ceilToStandardKw(4.9), 5);
  assert.equal(ceilToStandardKw(10), 10);
  assert.equal(ceilToStandardKw(10.74), 15);
  assert.equal(ceilToStandardKw(21), 25);
});

test('ton class shopping aid', () => {
  assert.equal(nearestTonClass(10.0), 3); // 34,120 BTU/h
  assert.equal(nearestTonClass(11.5), 3.5); // 39,238 BTU/h
  assert.deepEqual(tonClassRange(10.0, 11.5), { low: 3, high: 3.5 });
});

test('backup heat: min covers the point, recommendation covers the range high end', () => {
  assert.deepEqual(backupHeat(10.74, 11.5), { minKw: 15, recommendedKw: 15 });
  assert.deepEqual(backupHeat(8.2, 9.4), { minKw: 10, recommendedKw: 10 });
  assert.deepEqual(backupHeat(9.9, 12.1), { minKw: 10, recommendedKw: 15 });
});

test('duct trunk velocity risk bands', () => {
  // 3 tons → 1200 CFM. 20×8 in = 1.111 ft² → 1080 fpm (high); 20×14 = 1.944 ft² → 617 fpm (low).
  const r = ductCheck({ tons: 3, supplyWIn: 20, supplyHIn: 8, returnWIn: 20, returnHIn: 14 });
  assert.equal(r?.cfm, 1200);
  assert.equal(Math.round(r?.supply?.fpm ?? 0), 1080);
  assert.equal(r?.supply?.risk, 'high');
  assert.equal(r?.return?.risk, 'low');
  // 20×12 = 1.667 ft² → 720 fpm: moderate band.
  assert.equal(ductCheck({ tons: 3, supplyWIn: 20, supplyHIn: 12 })?.supply?.risk, 'moderate');
  assert.equal(ductCheck({ tons: 3 }), null);
});

/** @param {string} date @param {number} tmean @param {number} kwh */
const day = (date, tmean, kwh) => ({
  date,
  nIntervals: 24,
  nValid: 24,
  kwh,
  tmean,
  tmin: null,
  tmax: null,
  type: /** @type {'analysis'} */ ('analysis'),
});

test('cooling signal: hot vs mild medians per summer', () => {
  const days = [];
  for (let i = 1; i <= 8; i++) days.push(day(`2025-07-${String(i).padStart(2, '0')}`, 25, 20)); // hot
  for (let i = 10; i <= 14; i++) days.push(day(`2025-07-${i}`, 17, 12)); // mild
  const s = coolingSignal(days);
  assert.equal(s.length, 1);
  assert.equal(s[0].year, 2025);
  assert.equal(s[0].deltaKwhDay, 8);
  // Too few hot days → no signal claimed
  assert.deepEqual(coolingSignal(days.slice(4)), []);
});
