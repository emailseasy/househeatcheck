/**
 * The wizard's data pipeline, DOM-free so Node tests can drive exactly what
 * the UI runs: ingest files → apply confirmations (zone/units/weather) →
 * merge → §9 quality summary + provisional tier + baseload.
 */
import {
  readFile,
  parseHqFile,
  parseGenericHourly,
  parseGenericDaily,
  parseWeatherCsv,
  mergeHourlyFiles,
  joinDailyWeather,
  ParseError,
} from '../engine/parse.js';
import { buildDays, summarizeQuality, classifyTier } from '../engine/quality.js';
import { computeBaseload } from '../engine/baseload.js';
import { fitHeatLoss } from '../engine/heatloss.js';
import { tierLabels } from '../content/report.js';

const MINUS = '−';

/** Fresh data-step state. */
export function emptyData() {
  return /** @type {Record<string, any>} */ ({
    files: [], // display rows {name, format, error}
    parsed: [], // {name, format, rows}
    zone: null,
    units: 'kwh',
    weather: null, // Map<date, tmeanC>
    weatherFile: null,
    merged: null,
    dailyRows: null,
    days: null,
    kind: null,
    summary: null,
    needsZone: false,
    needsUnits: false,
    needsWeather: false,
    ready: false,
    error: '',
  });
}

/** Ingest raw file bytes: decode, sniff, route weather files. Successive calls
 * ACCUMULATE — re-selecting a file with the same name replaces that entry.
 * @param {Record<string, any>} D @param {{name: string, bytes: Uint8Array}[]} entries */
export function ingestFiles(D, entries) {
  for (const { name, bytes } of entries) {
    // Same-name re-selection replaces the earlier entry.
    D.parsed = D.parsed.filter((/** @type {any} */ p) => p.name !== name);
    D.files = D.files.filter((/** @type {any} */ f) => f.name !== name);
    try {
      const rf = readFile(bytes, name);
      if (rf.format === 'weather') {
        const w = parseWeatherCsv(rf.rows, name);
        D.weather = D.weather ? new Map([...D.weather, ...w.days]) : w.days;
        D.weatherFile = name;
        continue;
      }
      D.parsed.push({ name, format: rf.format, rows: rf.rows });
      D.files.push({
        name,
        format: rf.format,
        error: rf.format === 'unknown'
          ? 'Columns not recognized — expected a timestamp/date column and a kWh column.'
          : '',
      });
    } catch (e) {
      D.files.push({ name, format: 'unknown', error: /** @type {Error} */ (e).message });
    }
  }
}

/** Remove one previously added usage file. @param {Record<string, any>} D @param {string} name */
export function removeFile(D, name) {
  D.parsed = D.parsed.filter((/** @type {any} */ p) => p.name !== name);
  D.files = D.files.filter((/** @type {any} */ f) => f.name !== name);
}

/** Ingest a weather-only file without touching already-parsed usage files.
 * Throws ParseError when the file has no readable date/temperature columns.
 * @param {Record<string, any>} D @param {{name: string, bytes: Uint8Array}} entry */
export function ingestWeather(D, entry) {
  const rf = readFile(entry.bytes, entry.name);
  const w = parseWeatherCsv(rf.rows, entry.name);
  D.weather = w.days;
  D.weatherFile = entry.name;
}

/** Re-run parse → merge from stored files + confirmations. @param {Record<string, any>} D */
export function process(D) {
  D.error = '';
  D.merged = null;
  D.dailyRows = null;
  D.summary = null;
  D.ready = false;
  const usage = D.parsed.filter((/** @type {any} */ p) => p.format !== 'unknown');
  if (!usage.length) return;

  const kinds = new Set(usage.map((/** @type {any} */ p) => (p.format === 'generic-daily' ? 'daily' : 'hourly')));
  if (kinds.size > 1) {
    D.error = 'Please upload either hourly files or daily files for one home — not a mix of both.';
    return;
  }
  D.kind = [...kinds][0];
  D.needsUnits = usage.some((/** @type {any} */ p) => p.format.startsWith('generic'));
  D.needsZone = usage.some((/** @type {any} */ p) => p.format === 'generic-hourly');
  const factor = D.needsUnits && D.units === 'wh' ? 1 / 1000 : 1;

  try {
    if (D.kind === 'hourly') {
      const fileResults = usage.map((/** @type {any} */ p) => {
        const r = p.format === 'hq-hourly' ? parseHqFile(p.rows, p.name) : parseGenericHourly(p.rows, p.name);
        if (factor !== 1) {
          for (const rd of r.readings) if (rd.kwh !== null) rd.kwh *= factor;
        }
        return r;
      });
      if (D.needsZone && !D.zone) return; // wait for the zone confirmation
      D.merged = mergeHourlyFiles(fileResults, { zone: D.needsZone ? D.zone : null });
      D.needsWeather = !D.merged.intervals.some((/** @type {any} */ iv) => iv.temp !== null);
    } else {
      let rows = usage.flatMap((/** @type {any} */ p) => parseGenericDaily(p.rows, p.name).days);
      const seen = new Set();
      rows = rows.filter((r) => (seen.has(r.date) ? false : (seen.add(r.date), true)));
      if (factor !== 1) rows = rows.map((r) => ({ ...r, kwh: r.kwh === null ? null : r.kwh * factor }));
      rows.sort((a, b) => (a.date < b.date ? -1 : 1));
      D.dailyRows = rows;
      D.needsWeather = true;
    }
  } catch (e) {
    D.error = e instanceof ParseError ? e.message : `Could not process the files: ${/** @type {Error} */ (e).message}`;
    return;
  }
  if (D.needsWeather && !D.weather) return;
  D.ready = true;
}

/** §9 quality summary + provisional tier + baseload for the upload/baseline steps.
 * @param {Record<string, any>} D
 * @param {{valueC: number}|null} design  Resolved design temp, or null → provisional tier.
 * @returns {ReturnType<typeof computeBaseload>} */
export function buildSummary(D, design) {
  const zone = D.needsZone ? D.zone : null;
  const days =
    D.kind === 'hourly'
      ? buildDays(D.merged.intervals, zone)
      : joinDailyWeather(D.dailyRows, D.weather ?? new Map()).days.map((/** @type {any} */ r) => ({
          date: r.date, nIntervals: 1, nValid: r.kwh !== null ? 1 : 0, kwh: r.kwh ?? 0,
          tmean: r.tmean, tmin: null, tmax: null,
          type: /** @type {'analysis'|'partial'} */ (r.kwh !== null && r.tmean !== null ? 'analysis' : 'partial'),
        }));
  if (D.kind === 'hourly' && D.weather) {
    for (const d of days) if (d.tmean === null && D.weather.has(d.date)) d.tmean = D.weather.get(d.date);
  }
  const q = summarizeQuality(D.kind === 'hourly' ? D.merged.intervals : [], days, D.kind === 'hourly' ? D.merged.meta : null, { zone });
  const analysisDays = days.filter((/** @type {any} */ d) => d.type === 'analysis');
  const fits = fitHeatLoss(analysisDays);
  const tier = classifyTier({
    medianDailyKwh: q.medianDailyKwh,
    nDays: q.daysAnalysis,
    heatDays: q.heatDays,
    coldDays: q.coldDays,
    coldestDailyTmean: q.coldestDailyTmean,
    designTempC: design ? design.valueC : -25,
    slope: fits.whole ? fits.whole.slope : null,
    r2: fits.whole ? fits.whole.r2 : null,
    wintersConsistent: fits.wintersConsistent,
    hasFullWinter: q.hasFullWinter,
  });
  D.days = days;
  D.summary = {
    isDaily: D.kind === 'daily',
    range: days.length ? `${days[0].date} to ${days[days.length - 1].date}` : '—',
    uniqueHours: D.kind === 'hourly' ? q.uniqueHours : days.length,
    invalidKwh: q.invalidKwh,
    missingHours: q.missingHours,
    dstSkippedHours: q.dstSkippedHours,
    duplicatesDropped: q.duplicatesDropped,
    conflicts: q.conflicts,
    daysAnalysis: q.daysAnalysis,
    daysTotal: q.daysTotal,
    partialCount: q.partialDays.length,
    coldest: q.coldestDailyTmean === null ? 'no cold data' : `${String(Math.round(q.coldestDailyTmean)).replace('-', MINUS)} °C`,
    coldDays: q.coldDays,
    tier: tier.tier,
    tierLabel: tierLabels[tier.tier],
    tierProvisional: !design,
    wrongUnits: q.medianDailyKwh !== null && q.medianDailyKwh > 500,
  };
  return computeBaseload(analysisDays);
}
