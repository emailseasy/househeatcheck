/**
 * Recovery-peak statistics: max rolling means over windows of exactly W
 * consecutive, all-valid intervals whose keys advance by exactly 60 minutes
 * (occ-ordered on fall-back days). Windows spanning a missing or invalid hour
 * are skipped. Hourly data only — daily data omits this section.
 */
import { mean } from './stats.js';

/** @param {import('./types.js').Interval} prev @param {import('./types.js').Interval} cur */
function isConsecutive(prev, cur) {
  return cur.key === prev.key + 60 || (cur.key === prev.key && cur.occ === prev.occ + 1);
}

/** Split sorted intervals into maximal runs of consecutive, kwh-valid intervals.
 * @param {import('./types.js').Interval[]} intervals */
function validRuns(intervals) {
  /** @type {import('./types.js').Interval[][]} */
  const runs = [];
  /** @type {import('./types.js').Interval[]} */
  let run = [];
  for (const iv of intervals) {
    if (iv.kwh === null) {
      if (run.length) runs.push(run);
      run = [];
      continue;
    }
    if (run.length && !isConsecutive(run[run.length - 1], iv)) {
      runs.push(run);
      run = [];
    }
    run.push(iv);
  }
  if (run.length) runs.push(run);
  return runs;
}

/**
 * @param {import('./types.js').Interval[]} intervals  Sorted by (key, occ).
 * @param {number} windowH
 * @param {{baseKwhDay?: number, maxWindowTempC?: number|null}} [opts]
 *   baseKwhDay: subtract baseload (heating attribution). maxWindowTempC: only
 *   consider windows whose mean temp ≤ threshold (requires all temps non-null).
 * @returns {{maxKw: number, endKey: number, tempMean: number|null}|null}
 */
export function rollingPeak(intervals, windowH, opts = {}) {
  const basePerH = (opts.baseKwhDay ?? 0) / 24;
  const tempMax = opts.maxWindowTempC ?? null;
  /** @type {{maxKw: number, endKey: number, tempMean: number|null}|null} */
  let best = null;
  for (const run of validRuns(intervals)) {
    if (run.length < windowH) continue;
    let sum = 0;
    let tempSum = 0;
    let tempCount = 0;
    for (let i = 0; i < run.length; i++) {
      sum += /** @type {number} */ (run[i].kwh);
      if (run[i].temp !== null) {
        tempSum += /** @type {number} */ (run[i].temp);
        tempCount++;
      }
      if (i >= windowH) {
        sum -= /** @type {number} */ (run[i - windowH].kwh);
        if (run[i - windowH].temp !== null) {
          tempSum -= /** @type {number} */ (run[i - windowH].temp);
          tempCount--;
        }
      }
      if (i >= windowH - 1) {
        const tempMean = tempCount === windowH ? tempSum / windowH : null;
        if (tempMax !== null && (tempMean === null || tempMean > tempMax)) continue;
        const kw = sum / windowH - basePerH;
        if (!best || kw > best.maxKw) {
          best = {
            maxKw: kw,
            endKey: run[i].key,
            tempMean: tempCount > 0 ? tempSum / tempCount : null,
          };
        }
      }
    }
  }
  return best;
}

/**
 * The peak set the report shows. Raw whole-house peaks are context only —
 * never a direct sizing input (they include appliances).
 * @param {import('./types.js').Interval[]} intervals
 * @param {number} baseKwhDay
 */
export function recoveryPeaks(intervals, baseKwhDay) {
  return {
    raw6h: rollingPeak(intervals, 6),
    raw24h: rollingPeak(intervals, 24),
    heating6h: rollingPeak(intervals, 6, { baseKwhDay, maxWindowTempC: 0 }),
  };
}
