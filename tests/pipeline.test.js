/**
 * Wizard pipeline tests: the exact ingest → confirm → merge → summary path the
 * UI runs, driven in Node with real fixture bytes and synthetic files.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { emptyData, ingestFiles, ingestWeather, process, buildSummary, removeFile } from '../src/ui/pipeline.js';

const hourlyDir = fileURLToPath(new URL('../../hourly/', import.meta.url));
const enc = new TextEncoder();

test('fixture end-to-end: 12 HQ files added one at a time accumulate → ready, Strong tier', () => {
  const D = emptyData();
  const entries = readdirSync(hourlyDir)
    .filter((n) => /^hour_.*\.csv$/.test(n))
    .sort()
    .map((n) => ({ name: n, bytes: new Uint8Array(readFileSync(path.join(hourlyDir, n))) }));
  for (const entry of entries) ingestFiles(D, [entry]); // one selection per file, like a user clicking repeatedly
  assert.equal(D.files.length, 12);
  ingestFiles(D, [entries[0]]); // re-selecting the same file replaces, not duplicates
  assert.equal(D.files.length, 12);
  assert.ok(D.files.every((/** @type {any} */ f) => f.format === 'hq-hourly'));
  process(D);
  assert.equal(D.needsZone, false);
  assert.equal(D.needsUnits, false);
  assert.equal(D.needsWeather, false);
  assert.equal(D.ready, true);
  const base = buildSummary(D, { valueC: -25 });
  assert.equal(D.summary.uniqueHours, 17496);
  assert.equal(D.summary.daysAnalysis, 725);
  assert.equal(D.summary.tier, 'strong');
  assert.equal(D.summary.tierProvisional, false);
  assert.equal(D.summary.wrongUnits, false);
  assert.ok(base.ok && Math.abs(base.expectedKw - 0.503) < 0.01);
});

/** @param {number} n days of synthetic hourly data without a temp column, in Wh */
function genericHourlyWh(n) {
  const lines = ['timestamp,energy_wh'];
  for (let d = 0; d < n; d++) {
    const date = new Date(Date.UTC(2025, 0, 1) + d * 86400000).toISOString().slice(0, 10);
    for (let hh = 0; hh < 24; hh++) {
      lines.push(`${date} ${String(hh).padStart(2, '0')}:00,${(8000).toFixed(0)}`); // 8 kWh/h in Wh
    }
  }
  return enc.encode(lines.join('\n'));
}

function weatherCsv(n) {
  const lines = ['date,tavg_c'];
  for (let d = 0; d < n; d++) {
    const date = new Date(Date.UTC(2025, 0, 1) + d * 86400000).toISOString().slice(0, 10);
    lines.push(`${date},${-10 + (d % 30)}`);
  }
  return enc.encode(lines.join('\n'));
}

test('generic hourly without temperature: needs zone + units + weather, then ready', () => {
  const D = emptyData();
  ingestFiles(D, [{ name: 'export.csv', bytes: genericHourlyWh(40) }]);
  process(D);
  assert.equal(D.needsZone, true);
  assert.equal(D.ready, false); // waiting for zone
  D.zone = 'America/Toronto';
  process(D);
  assert.equal(D.needsWeather, true);
  assert.equal(D.ready, false); // waiting for weather
  ingestWeather(D, { name: 'weather.csv', bytes: weatherCsv(40) });
  process(D);
  assert.equal(D.ready, true);
  // kWh units on Wh-magnitude data → implausible daily totals flagged
  buildSummary(D, null);
  assert.equal(D.summary.wrongUnits, true);
  assert.equal(D.summary.tier, 'insufficient');
  assert.equal(D.summary.tierProvisional, true);
  // confirming Wh fixes it: 8 kWh/h → 192 kWh/day, plausible for electric heat
  D.units = 'wh';
  process(D);
  buildSummary(D, null);
  assert.equal(D.summary.wrongUnits, false);
});

test('daily CSV requires weather; mixing daily and hourly is refused', () => {
  const daily = enc.encode('date,kwh\n2025-01-01,120\n2025-01-02,130');
  const D = emptyData();
  ingestFiles(D, [{ name: 'daily.csv', bytes: daily }]);
  process(D);
  assert.equal(D.kind, 'daily');
  assert.equal(D.needsWeather, true);
  assert.equal(D.ready, false);
  ingestWeather(D, { name: 'w.csv', bytes: weatherCsv(2) });
  process(D);
  assert.equal(D.ready, true);

  const D2 = emptyData();
  ingestFiles(D2, [
    { name: 'daily.csv', bytes: daily },
    { name: 'hourly.csv', bytes: genericHourlyWh(2) },
  ]);
  process(D2);
  assert.match(D2.error, /not a mix/);
  assert.equal(D2.ready, false);
});

test('unknown files are reported per-file and never block valid ones silently', () => {
  const D = emptyData();
  ingestFiles(D, [{ name: 'notes.csv', bytes: enc.encode('foo,bar\n1,2') }]);
  process(D);
  assert.equal(D.ready, false);
  assert.equal(D.files[0].format, 'unknown');
  assert.match(D.files[0].error, /not recognized/i);
});

test('a non-weather file passed as weather raises an actionable error', () => {
  const D = emptyData();
  assert.throws(() => ingestWeather(D, { name: 'x.csv', bytes: enc.encode('a,b\n1,2') }));
});

test('removeFile drops one file and the pipeline recomputes without it', () => {
  const daily = enc.encode('date,kwh\n2025-01-01,120\n2025-01-02,130');
  const D = emptyData();
  ingestFiles(D, [
    { name: 'daily.csv', bytes: daily },
    { name: 'hourly.csv', bytes: genericHourlyWh(2) },
  ]);
  process(D);
  assert.match(D.error, /not a mix/); // conflict while both are present
  removeFile(D, 'hourly.csv');
  process(D);
  assert.equal(D.error, '');
  assert.equal(D.kind, 'daily');
  assert.equal(D.files.length, 1);
});
