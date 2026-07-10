/**
 * Sizing translations: nominal ton class as a labeled shopping aid (never a
 * verdict), backup-heat recommendation (two clearly separated concepts),
 * cooling signal, and the duct airflow risk check.
 */
import { median } from './stats.js';
import { kwToBtuh } from './units.js';

export const TON_CLASSES = [1.5, 2, 2.5, 3, 3.5, 4, 5];
export const STANDARD_BACKUP_KW = [5, 10, 15, 20];

/** Nearest nominal class to a heating capacity in kW. @param {number} kw */
export function nearestTonClass(kw) {
  const btuh = kwToBtuh(kw);
  let best = TON_CLASSES[0];
  for (const c of TON_CLASSES) {
    if (Math.abs(c * 12000 - btuh) < Math.abs(best * 12000 - btuh)) best = c;
  }
  return best;
}

/** Shopping-aid class range for the displayed capacity range.
 * @param {number} displayLoKw @param {number} displayHiKw */
export function tonClassRange(displayLoKw, displayHiKw) {
  return { low: nearestTonClass(displayLoKw), high: nearestTonClass(displayHiKw) };
}

/** Smallest standard electric-element size ≥ kw. @param {number} kw */
export function ceilToStandardKw(kw) {
  for (const s of STANDARD_BACKUP_KW) {
    if (s >= kw - 1e-9) return s;
  }
  return Math.ceil(kw / 5) * 5;
}

/**
 * Concept 1 (computable): full-backup / Emergency Heat capacity — covers the
 * entire design load with the heat pump off. Concept 2 (supplemental heat
 * during normal HP operation) needs the chosen unit's output at design temp
 * and is deliberately NOT computed here; the report routes it to contractors.
 * @param {number} pointKw @param {number} displayHiKw
 */
export function backupHeat(pointKw, displayHiKw) {
  const minKw = ceilToStandardKw(pointKw);
  return { minKw, recommendedKw: Math.max(minKw, ceilToStandardKw(displayHiKw)) };
}

/**
 * Rough cooling signal per summer: hot-day (≥22 °C) vs mild-day (15–20 °C)
 * median daily kWh on analysis days. Qualitative input for the oversize note.
 * @param {import('./types.js').DayStat[]} analysisDays
 */
export function coolingSignal(analysisDays) {
  /** @type {{year: number, nHot: number, hotMedianKwh: number, mildMedianKwh: number, deltaKwhDay: number}[]} */
  const summers = [];
  const years = [...new Set(analysisDays.map((d) => +d.date.slice(0, 4)))].sort();
  for (const y of years) {
    const season = analysisDays.filter((d) => {
      const m = +d.date.slice(5, 7);
      return +d.date.slice(0, 4) === y && m >= 6 && m <= 9 && d.tmean !== null;
    });
    const hot = season.filter((d) => /** @type {number} */ (d.tmean) >= 22);
    const mild = season.filter((d) => /** @type {number} */ (d.tmean) >= 15 && /** @type {number} */ (d.tmean) < 20);
    if (hot.length >= 5 && mild.length >= 3) {
      const hotMedian = median(hot.map((d) => d.kwh));
      const mildMedian = median(mild.map((d) => d.kwh));
      summers.push({
        year: y,
        nHot: hot.length,
        hotMedianKwh: hotMedian,
        mildMedianKwh: mildMedian,
        deltaKwhDay: hotMedian - mildMedian,
      });
    }
  }
  return summers;
}

/**
 * Duct trunk velocity check from optional dimensions. Airflow ≈ 400 CFM per
 * nominal ton. Always pair with the measured-TESP disclaimer in the report.
 * @param {{tons: number, supplyWIn?: number|null, supplyHIn?: number|null, returnWIn?: number|null, returnHIn?: number|null}} p
 * @returns {{cfm: number, supply: {fpm: number, risk: string}|null, return: {fpm: number, risk: string}|null}|null}
 */
export function ductCheck(p) {
  if (!p.tons) return null;
  const cfm = p.tons * 400;
  /** @param {number|null|undefined} w @param {number|null|undefined} h */
  const trunk = (w, h) => {
    if (!w || !h) return null;
    const areaFt2 = (w * h) / 144;
    const fpm = cfm / areaFt2;
    return { fpm, risk: fpm < 700 ? 'low' : fpm <= 900 ? 'moderate' : 'high' };
  };
  const supply = trunk(p.supplyWIn, p.supplyHIn);
  const ret = trunk(p.returnWIn, p.returnHIn);
  if (!supply && !ret) return null;
  return { cfm, supply, return: ret };
}
