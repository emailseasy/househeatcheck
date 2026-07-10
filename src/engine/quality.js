/**
 * Day construction, data-quality summary, and the executable quality tier.
 *
 * Analysis day = exactly 24 valid, gap-free intervals (24 distinct hours, all
 * occ 0, all kwh numeric). Partial days and 23/25-interval DST days stay
 * visible in the quality report but never enter baseload, OLS, cross-check,
 * or cooling medians. No silent normalization.
 */
import { keyToDate, keyHour, isSkippedWallTime } from './time.js';
import { mean, median } from './stats.js';

/**
 * @param {import('./types.js').Interval[]} intervals  Sorted by (key, occ).
 * @param {string|null} [zone]  User-confirmed IANA zone for DST-observing
 *   wall-clock sources; null (e.g. Hydro-Québec standard time) means a short
 *   day can never be classified as DST.
 * @returns {import('./types.js').DayStat[]}
 */
export function buildDays(intervals, zone = null) {
  /** @type {Map<string, import('./types.js').Interval[]>} */
  const byDate = new Map();
  for (const iv of intervals) {
    const d = keyToDate(iv.key);
    let arr = byDate.get(d);
    if (!arr) {
      arr = [];
      byDate.set(d, arr);
    }
    arr.push(iv);
  }
  /** @type {import('./types.js').DayStat[]} */
  const days = [];
  for (const [date, ivs] of byDate) {
    const nValid = ivs.reduce((n, iv) => n + (iv.kwh !== null ? 1 : 0), 0);
    const kwh = ivs.reduce((s, iv) => s + (iv.kwh ?? 0), 0);
    const temps = ivs.map((iv) => iv.temp).filter((t) => t !== null);
    const hours = new Set(ivs.filter((iv) => iv.occ === 0).map((iv) => keyHour(iv.key)));
    const isAnalysis = ivs.length === 24 && nValid === 24 && hours.size === 24;
    // A 25-interval day is DST only via a verified occ=1 fall-back pair; a
    // 23-interval day only when the one absent hour is the zone's skipped hour.
    let isDst = false;
    if (!isAnalysis && nValid === ivs.length) {
      if (ivs.length === 25 && hours.size === 24 && ivs.some((iv) => iv.occ === 1)) {
        isDst = true;
      } else if (ivs.length === 23 && hours.size === 23 && zone) {
        for (let h = 0; h < 24; h++) {
          if (!hours.has(h)) {
            isDst = isSkippedWallTime(ivs[0].key - keyHour(ivs[0].key) * 60 + h * 60, zone);
            break;
          }
        }
      }
    }
    days.push({
      date,
      nIntervals: ivs.length,
      nValid,
      kwh,
      tmean: temps.length ? mean(temps) : null,
      tmin: temps.length ? Math.min(...temps) : null,
      tmax: temps.length ? Math.max(...temps) : null,
      type: isAnalysis ? 'analysis' : isDst ? 'dst' : 'partial',
    });
  }
  return days.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Daily-source data: days are taken as given (no interval check is possible).
 * @param {{date: string, kwh: number|null, tmean: number|null}[]} rows
 * @returns {import('./types.js').DayStat[]} */
export function daysFromDaily(rows) {
  return rows
    .map((r) => ({
      date: r.date,
      nIntervals: 1,
      nValid: r.kwh !== null ? 1 : 0,
      kwh: r.kwh ?? 0,
      tmean: r.tmean,
      tmin: null,
      tmax: null,
      type: /** @type {'analysis'|'partial'} */ (r.kwh !== null && r.tmean !== null ? 'analysis' : 'partial'),
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * @param {import('./types.js').Interval[]} intervals
 * @param {import('./types.js').DayStat[]} days
 * @param {import('./types.js').MergeMeta|null} meta
 * @param {{zone?: string|null}} [opts]
 */
export function summarizeQuality(intervals, days, meta, opts = {}) {
  const zone = opts.zone ?? null;
  const first = intervals[0];
  const last = intervals[intervals.length - 1];
  const uniqueKeys = new Set(intervals.map((iv) => iv.key)).size;
  const expected = first ? (last.key - first.key) / 60 + 1 : 0;
  let missing = 0;
  let dstSkipped = 0;
  if (first) {
    const present = new Set(intervals.map((iv) => iv.key));
    for (let k = first.key; k <= last.key; k += 60) {
      if (!present.has(k)) {
        if (zone && isSkippedWallTime(k, zone)) dstSkipped++;
        else missing++;
      }
    }
  }
  const analysis = days.filter((d) => d.type === 'analysis');
  const withTemp = analysis.filter((d) => d.tmean !== null);
  return {
    firstKey: first ? first.key : null,
    lastKey: last ? last.key : null,
    uniqueHours: uniqueKeys,
    expectedHours: expected,
    missingHours: missing,
    dstSkippedHours: dstSkipped,
    invalidKwh: meta ? meta.invalidKwh : 0,
    duplicatesDropped: meta ? meta.duplicatesDropped : 0,
    conflicts: meta ? meta.conflicts : 0,
    dstPairs: meta ? meta.dstPairs : 0,
    badRows: meta ? meta.badRows : 0,
    daysTotal: days.length,
    daysAnalysis: analysis.length,
    partialDays: days.filter((d) => d.type === 'partial').map((d) => ({ date: d.date, nValid: d.nValid })),
    dstDays: days.filter((d) => d.type === 'dst').map((d) => d.date),
    coldestDailyTmean: withTemp.length ? Math.min(...withTemp.map((d) => /** @type {number} */ (d.tmean))) : null,
    coldDays: withTemp.filter((d) => /** @type {number} */ (d.tmean) <= 0).length,
    heatDays: withTemp.filter((d) => /** @type {number} */ (d.tmean) <= 10).length,
    medianDailyKwh: analysis.length ? median(analysis.map((d) => d.kwh)) : null,
    hasFullWinter: hasFullWinter(analysis),
  };
}

/** True when some Dec–Feb season has ≥25 analysis days in each of its three months.
 * @param {import('./types.js').DayStat[]} analysisDays */
export function hasFullWinter(analysisDays) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const d of analysisDays) {
    const y = +d.date.slice(0, 4);
    const m = +d.date.slice(5, 7);
    if (m === 12 || m === 1 || m === 2) {
      const season = m === 12 ? y : y - 1; // Dec y joins Jan/Feb y+1
      const id = `${season}:${m}`;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const seasons = new Set([...counts.keys()].map((k) => k.split(':')[0]));
  for (const s of seasons) {
    if ((counts.get(`${s}:12`) ?? 0) >= 25 && (counts.get(`${s}:1`) ?? 0) >= 25 && (counts.get(`${s}:2`) ?? 0) >= 25) {
      return true;
    }
  }
  return false;
}

/**
 * Executable tier definition (first match wins) — thresholds from the plan.
 * @param {{
 *   medianDailyKwh: number|null, nDays: number, heatDays: number, coldDays: number,
 *   coldestDailyTmean: number|null, designTempC: number,
 *   slope: number|null, r2: number|null, wintersConsistent: boolean, hasFullWinter: boolean,
 * }} q
 * @returns {{tier: 'strong'|'usable'|'weak'|'insufficient', reasons: string[]}}
 */
export function classifyTier(q) {
  /** @type {string[]} */
  const reasons = [];
  if (q.medianDailyKwh !== null && q.medianDailyKwh > 500) reasons.push('suspected-wrong-units');
  if (q.nDays < 30) reasons.push('under-30-days');
  if (q.heatDays < 10) reasons.push('too-few-heating-days');
  if (q.slope === null || q.slope >= 0) reasons.push('no-heating-signal');
  else if (q.r2 !== null && q.r2 < 0.5) reasons.push('no-heating-signal');
  if (reasons.length) return { tier: 'insufficient', reasons };

  const r2 = /** @type {number} */ (q.r2);
  if (
    q.hasFullWinter &&
    q.coldDays >= 20 &&
    q.coldestDailyTmean !== null &&
    q.coldestDailyTmean - q.designTempC <= 10 &&
    r2 >= 0.85 &&
    q.wintersConsistent
  ) {
    return { tier: 'strong', reasons: ['full-winter', 'cold-days', 'short-extrapolation', 'good-fit'] };
  }
  if (q.heatDays >= 60 && r2 >= 0.7) {
    return { tier: 'usable', reasons: ['enough-heating-days', 'clear-slope'] };
  }
  return { tier: 'weak', reasons: ['sparse-or-cold-poor'] };
}

/** Capacity-range widening factor per tier. @param {'strong'|'usable'|'weak'|'insufficient'} tier */
export function tierK(tier) {
  return tier === 'strong' ? 1.0 : tier === 'usable' ? 1.25 : 1.5;
}
