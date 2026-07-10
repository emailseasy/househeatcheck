import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readFile,
  parseHqFile,
  parseGenericHourly,
  parseGenericDaily,
  parseWeatherCsv,
  mergeHourlyFiles,
  joinDailyWeather,
  parseNumber,
  ParseError,
} from '../src/engine/parse.js';
import { parseCsv } from '../src/engine/csv.js';
import { parseNaiveTimestamp, keyToIso } from '../src/engine/time.js';
import { buildDays } from '../src/engine/quality.js';

const TZ = 'America/Toronto';
const enc = new TextEncoder();

/** @param {string} date @param {number[]} hours @param {(h: number, i: number) => string} kwh */
function genericCsv(date, hours, kwh) {
  const lines = ['timestamp,kwh'];
  hours.forEach((h, i) => lines.push(`${date} ${String(h).padStart(2, '0')}:00,${kwh(h, i)}`));
  return lines.join('\n');
}

test('parseNumber: N.A., blanks, comma decimals', () => {
  assert.equal(parseNumber('8.67'), 8.67);
  assert.equal(parseNumber('1,23'), 1.23);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('N.A.'), null);
  assert.equal(parseNumber('-10'), -10);
});

test('HQ file: header sniff, invalid kWh → null, newest-first normalized', () => {
  const text = [
    'Date and time,kWh,Consumption code,Average temperature (°C),Temperature code',
    '2024-12-03 13:00,,N.A.,-2,R',
    '2024-12-03 12:00,5.5,R,-1,R',
    '2024-12-03 11:00,4.4,R,-1,R',
  ].join('\r\n');
  const f = readFile(enc.encode(text), 'hq.csv');
  assert.equal(f.format, 'hq-hourly');
  const parsed = parseHqFile(f.rows, 'hq.csv');
  const { intervals, meta } = mergeHourlyFiles([parsed], { zone: null });
  assert.equal(meta.invalidKwh, 1);
  assert.equal(intervals.length, 3);
  assert.equal(keyToIso(intervals[0].key), '2024-12-03 11:00');
  assert.equal(intervals[2].kwh, null);
});

test('generic hourly with UTC offsets converts via the confirmed zone', () => {
  const text = ['time,kWh', '2025-06-01T05:00:00-04:00,1.0', '2025-06-01T06:00:00-04:00,2.0'].join('\n');
  const parsed = parseGenericHourly(parseCsv(text).rows, 'g.csv');
  const { intervals } = mergeHourlyFiles([parsed], { zone: TZ });
  assert.equal(keyToIso(intervals[0].key), '2025-06-01 05:00');
  assert.equal(keyToIso(intervals[1].key), '2025-06-01 06:00');
  assert.throws(() => mergeHourlyFiles([parsed], { zone: null }), ParseError);
});

test('fall-back duplicate inside the ambiguous hour becomes an occ 0/1 pair', () => {
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const lines = ['timestamp,kwh'];
  for (const h of hours) {
    lines.push(`2025-11-02 ${String(h).padStart(2, '0')}:00,1.0`);
    if (h === 1) lines.push('2025-11-02 01:00,2.0'); // repeated wall hour, different kwh
  }
  const parsed = parseGenericHourly(parseCsv(lines.join('\n')).rows, 'dst.csv');
  const { intervals, meta } = mergeHourlyFiles([parsed], { zone: TZ });
  assert.equal(meta.dstPairs, 1);
  assert.equal(meta.conflicts, 0);
  assert.equal(intervals.length, 25);
  const pair = intervals.filter((iv) => keyToIso(iv.key) === '2025-11-02 01:00');
  assert.deepEqual(pair.map((iv) => [iv.occ, iv.kwh]), [
    [0, 1.0],
    [1, 2.0],
  ]);
  const day = buildDays(intervals)[0];
  assert.equal(day.type, 'dst');
  assert.equal(day.nIntervals, 25);
  assert.equal(day.kwh, 24 * 1.0 + 2.0);
});

test('duplicate outside the ambiguous hour is a conflict (keep first), not DST', () => {
  const text = genericCsv('2025-06-01', [0, 1, 1, 2], (h, i) => String(i + 1));
  const parsed = parseGenericHourly(parseCsv(text).rows, 'dup.csv');
  const { intervals, meta } = mergeHourlyFiles([parsed], { zone: TZ });
  assert.equal(meta.dstPairs, 0);
  assert.equal(meta.conflicts, 1);
  assert.equal(intervals.length, 3);
  assert.equal(intervals[1].kwh, 2); // first-loaded reading kept
});

test('identical duplicates are dropped as overlap; cross-file conflicts keep first-loaded', () => {
  const a = parseGenericHourly(parseCsv(genericCsv('2025-06-01', [0, 1], () => '1.0')).rows, 'a.csv');
  const same = parseGenericHourly(parseCsv(genericCsv('2025-06-01', [0, 1], () => '1.0')).rows, 'b.csv');
  const r1 = mergeHourlyFiles([a, same], { zone: null });
  assert.equal(r1.meta.duplicatesDropped, 2);
  assert.equal(r1.intervals.length, 2);

  const diff = parseGenericHourly(parseCsv(genericCsv('2025-06-01', [0, 1], () => '9.9')).rows, 'c.csv');
  const r2 = mergeHourlyFiles([a, diff], { zone: null });
  assert.equal(r2.meta.conflicts, 2);
  assert.equal(r2.intervals[0].kwh, 1.0);
});

test('daily CSV + weather CSV join', () => {
  const days = parseGenericDaily(parseCsv('date,kWh\n2025-01-01,120\n2025-01-02,130\n2025-01-03,').rows, 'd.csv');
  assert.equal(days.days.length, 3);
  const weather = parseWeatherCsv(parseCsv('date,tavg_c\n2025-01-01,-10\n2025-01-02,-12').rows, 'w.csv');
  const joined = joinDailyWeather(days.days, weather.days);
  assert.equal(joined.unmatched, 1);
  assert.deepEqual(joined.days[0], { date: '2025-01-01', kwh: 120, tmean: -10 });
  assert.equal(joined.days[2].tmean, null);
});

test('readFile: BOM + quoted headers sniff as generic hourly', () => {
  const text = '﻿"Date/Time","Energy (kWh)"\n"2025-01-01 00:00","1.5"';
  const f = readFile(enc.encode(text), 'q.csv');
  assert.equal(f.format, 'generic-hourly');
  const parsed = parseGenericHourly(f.rows, 'q.csv');
  assert.equal(parsed.readings[0].kwh, 1.5);
  assert.equal(parsed.readings[0].key, parseNaiveTimestamp('2025-01-01 00:00'));
});

test('unknown format is reported, not guessed', () => {
  const f = readFile(enc.encode('foo,bar\n1,2'), 'u.csv');
  assert.equal(f.format, 'unknown');
});
