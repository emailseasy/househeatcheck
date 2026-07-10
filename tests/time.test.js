import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNaiveTimestamp,
  parseOffsetTimestamp,
  hasOffset,
  keyToDate,
  keyToIso,
  utcToZoneWallKey,
  isAmbiguousWallTime,
  isSkippedWallTime,
} from '../src/engine/time.js';

const TZ = 'America/Toronto';

test('naive timestamps: padded, non-padded, T separator, seconds', () => {
  const a = parseNaiveTimestamp('2026-01-22 23:00');
  assert.ok(a !== null);
  assert.equal(keyToIso(a), '2026-01-22 23:00');
  assert.equal(parseNaiveTimestamp('2025-09-12 9:00'), parseNaiveTimestamp('2025-09-12 09:00'));
  assert.equal(parseNaiveTimestamp('2025-09-12T09:00:00'), parseNaiveTimestamp('2025-09-12 9:00'));
  assert.equal(keyToDate(/** @type {number} */ (a)), '2026-01-22');
});

test('invalid civil components are rejected, not rolled over', () => {
  assert.equal(parseNaiveTimestamp('2024-02-30 10:00'), null);
  assert.equal(parseNaiveTimestamp('2024-13-01 10:00'), null);
  assert.equal(parseNaiveTimestamp('2024-01-01 24:00'), null);
  assert.equal(parseNaiveTimestamp('garbage'), null);
});

test('offset timestamps resolve to the same UTC instant', () => {
  const z = parseOffsetTimestamp('2025-06-01T12:00:00Z');
  const est = parseOffsetTimestamp('2025-06-01T07:00:00-05:00');
  const plus = parseOffsetTimestamp('2025-06-01 14:00:00+02:00');
  assert.equal(z, est);
  assert.equal(z, plus);
  assert.ok(hasOffset('2025-06-01T12:00:00Z'));
  assert.ok(!hasOffset('2025-06-01 12:00'));
});

test('UTC → zone wall clock (EDT is UTC−4)', () => {
  const utc = /** @type {number} */ (parseOffsetTimestamp('2025-06-01T16:00:00Z'));
  assert.equal(keyToIso(utcToZoneWallKey(utc, TZ)), '2025-06-01 12:00');
});

test('fall-back ambiguous hour is detected; normal hours are not', () => {
  assert.ok(isAmbiguousWallTime(/** @type {number} */ (parseNaiveTimestamp('2025-11-02 01:30')), TZ));
  assert.ok(!isAmbiguousWallTime(/** @type {number} */ (parseNaiveTimestamp('2025-06-01 01:30')), TZ));
  assert.ok(!isAmbiguousWallTime(/** @type {number} */ (parseNaiveTimestamp('2025-11-02 03:30')), TZ));
});

test('spring-forward skipped hour is detected', () => {
  assert.ok(isSkippedWallTime(/** @type {number} */ (parseNaiveTimestamp('2026-03-08 02:30')), TZ));
  assert.ok(!isSkippedWallTime(/** @type {number} */ (parseNaiveTimestamp('2026-03-08 03:30')), TZ));
});
