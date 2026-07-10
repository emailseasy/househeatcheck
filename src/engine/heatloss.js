/**
 * Heat-loss regression, per-winter consistency, design load, capacity range
 * (explicit uncertainty formula from the plan), and the coldest-days cross-check.
 */
import { linfit, seMeanAt, median } from './stats.js';

export const HEAT_FIT_MAX_TMEAN = 10;
export const WINTER_MIN_DAYS = 11; // per plan: n > 10
export const WINTER_SLOPE_TOLERANCE = 0.1;
export const CROSS_CHECK_DAYS = 12;
export const CROSS_CHECK_FLAG_REL = 0.15;

/**
 * @param {import('./types.js').DayStat[]} analysisDays
 * @returns {{
 *   whole: import('./types.js').Fit|null,
 *   winters: {label: string, fit: import('./types.js').Fit}[],
 *   wintersConsistent: boolean,
 *   maxWinterSlopeRelDiff: number|null,
 *   heatDayCount: number,
 * }}
 */
export function fitHeatLoss(analysisDays) {
  const heat = analysisDays.filter((d) => d.tmean !== null && d.tmean <= HEAT_FIT_MAX_TMEAN);
  const whole = linfit(heat.map((d) => /** @type {number} */ (d.tmean)), heat.map((d) => d.kwh));

  /** @type {Map<number, import('./types.js').DayStat[]>} */
  const bySeason = new Map();
  for (const d of heat) {
    const y = +d.date.slice(0, 4);
    const m = +d.date.slice(5, 7);
    const season = m >= 10 ? y : m <= 4 ? y - 1 : null; // Oct–Apr heating seasons
    if (season === null) continue;
    let arr = bySeason.get(season);
    if (!arr) {
      arr = [];
      bySeason.set(season, arr);
    }
    arr.push(d);
  }
  /** @type {{label: string, fit: import('./types.js').Fit}[]} */
  const winters = [];
  for (const [season, days] of [...bySeason.entries()].sort((a, b) => a[0] - b[0])) {
    if (days.length < WINTER_MIN_DAYS) continue;
    const fit = linfit(days.map((d) => /** @type {number} */ (d.tmean)), days.map((d) => d.kwh));
    if (fit) winters.push({ label: `${season}-${season + 1}`, fit });
  }

  let maxRel = null;
  for (let i = 0; i < winters.length; i++) {
    for (let j = i + 1; j < winters.length; j++) {
      const a = Math.abs(winters[i].fit.slope);
      const b = Math.abs(winters[j].fit.slope);
      const rel = Math.abs(a - b) / ((a + b) / 2);
      if (maxRel === null || rel > maxRel) maxRel = rel;
    }
  }
  return {
    whole,
    winters,
    wintersConsistent: maxRel === null ? true : maxRel <= WINTER_SLOPE_TOLERANCE,
    maxWinterSlopeRelDiff: maxRel,
    heatDayCount: heat.length,
  };
}

/** Average heating kW at daily-mean temperature t (resistance heat: delivered = input − baseload).
 * @param {import('./types.js').Fit} fit @param {number} baseKwhDay @param {number} t */
export function loadAtKw(fit, baseKwhDay, t) {
  return (fit.intercept + fit.slope * t - baseKwhDay) / 24;
}

/** Heat-loss slope in W per °C. @param {import('./types.js').Fit} fit */
export function slopeWPerC(fit) {
  return (Math.abs(fit.slope) / 24) * 1000;
}

/** Balance point: outdoor temp where heating reaches zero. @param {import('./types.js').Fit} fit @param {number} baseKwhDay */
export function balancePointC(fit, baseKwhDay) {
  return (baseKwhDay - fit.intercept) / fit.slope;
}

/**
 * Capacity range per the plan's explicit formula:
 *   candidates = load(Tdes, base∈{p25,p75}, fit∈{whole,winters…}) ± 2·SE_fit (each fit's own SE)
 *   final = asymmetric widening of [rawLo, rawHi] around the point by tier factor k
 *   display = final rounded outward to 0.5 kW
 * @param {{
 *   whole: import('./types.js').Fit,
 *   winters: {label: string, fit: import('./types.js').Fit}[],
 *   baseLowKwhDay: number, baseHighKwhDay: number, baseMedianKwhDay: number,
 *   designTempC: number, k: number,
 * }} p
 */
export function capacityRange(p) {
  const fits = [p.whole, ...p.winters.map((w) => w.fit)];
  /** @type {number[]} */
  const candidates = [];
  for (const f of fits) {
    const se = seMeanAt(f, p.designTempC) / 24;
    for (const base of [p.baseLowKwhDay, p.baseHighKwhDay]) {
      const load = loadAtKw(f, base, p.designTempC);
      candidates.push(load - 2 * se, load + 2 * se);
    }
  }
  const rawLo = Math.min(...candidates);
  const rawHi = Math.max(...candidates);
  const point = loadAtKw(p.whole, p.baseMedianKwhDay, p.designTempC);
  const finalLo = point - p.k * (point - rawLo);
  const finalHi = point + p.k * (rawHi - point);
  return {
    pointKw: point,
    rawLoKw: rawLo,
    rawHiKw: rawHi,
    finalLoKw: finalLo,
    finalHiKw: finalHi,
    displayLoKw: Math.floor(finalLo * 2) / 2,
    displayHiKw: Math.ceil(finalHi * 2) / 2,
  };
}

/**
 * Empirical cross-check on the coldest analysis days: (kWh − base)/24 vs the
 * regression prediction at each day's mean temperature. Material disagreement
 * is surfaced, never hidden.
 * @param {import('./types.js').DayStat[]} analysisDays
 * @param {number} baseKwhDay
 * @param {import('./types.js').Fit} fit
 */
export function coldestDaysCrossCheck(analysisDays, baseKwhDay, fit) {
  const withTemp = analysisDays.filter((d) => d.tmean !== null);
  const coldest = [...withTemp]
    .sort((a, b) => /** @type {number} */ (a.tmean) - /** @type {number} */ (b.tmean))
    .slice(0, CROSS_CHECK_DAYS);
  const rows = coldest.map((d) => {
    const t = /** @type {number} */ (d.tmean);
    const empiricalKw = (d.kwh - baseKwhDay) / 24;
    const predictedKw = loadAtKw(fit, baseKwhDay, t);
    return { date: d.date, tmean: t, empiricalKw, predictedKw };
  });
  const relDiffs = rows
    .filter((r) => r.predictedKw > 0)
    .map((r) => Math.abs(r.empiricalKw - r.predictedKw) / r.predictedKw);
  const medianRelDiff = relDiffs.length ? median(relDiffs) : null;
  return {
    rows,
    medianRelDiff,
    disagrees: medianRelDiff !== null && medianRelDiff > CROSS_CHECK_FLAG_REL,
  };
}
