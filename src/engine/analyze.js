/**
 * Pipeline composition — the single path shared by the golden test and the UI,
 * so what the tests verify is exactly what users see.
 */
import { buildDays, daysFromDaily, summarizeQuality, classifyTier, tierK } from './quality.js';
import { computeBaseload } from './baseload.js';
import {
  fitHeatLoss,
  capacityRange,
  loadAtKw,
  slopeWPerC,
  balancePointC,
  coldestDaysCrossCheck,
} from './heatloss.js';
import { recoveryPeaks } from './peaks.js';
import { backupHeat, tonClassRange, coolingSignal, ductCheck } from './sizing.js';

export const SENSITIVITY_TEMPS = [-20, -25, -30, -35];

/**
 * @param {{
 *   kind: 'hourly'|'daily',
 *   intervals?: import('./types.js').Interval[],
 *   dailyRows?: {date: string, kwh: number|null, tmean: number|null}[],
 *   mergeMeta?: import('./types.js').MergeMeta|null,
 *   zone?: string|null,
 *   designTempC: number,
 *   heatingType: string,
 *   hasAC?: boolean,
 *   baseloadOverrideKwhDay?: number|null,
 *   weatherByDate?: Map<string, number>|null,
 *   duct?: {supplyWIn?: number|null, supplyHIn?: number|null, returnWIn?: number|null, returnHIn?: number|null}|null,
 * }} input
 */
export function analyze(input) {
  if (input.heatingType === 'heat_pump') {
    // Electricity no longer maps to delivered heat without runtime data and a
    // COP curve — refuse to produce numbers rather than guess (§15.12).
    return { gated: /** @type {const} */ ('heat-pump-primary') };
  }

  const days =
    input.kind === 'hourly'
      ? buildDays(/** @type {import('./types.js').Interval[]} */ (input.intervals), input.zone ?? null)
      : daysFromDaily(/** @type {{date: string, kwh: number|null, tmean: number|null}[]} */ (input.dailyRows));
  // User-supplied daily weather fills temperature gaps (e.g. a generic hourly
  // export with no temperature column).
  if (input.weatherByDate) {
    for (const d of days) {
      if (d.tmean === null && input.weatherByDate.has(d.date)) {
        d.tmean = /** @type {number} */ (input.weatherByDate.get(d.date));
      }
    }
  }
  const analysisDays = days.filter((d) => d.type === 'analysis');
  const quality = summarizeQuality(input.kind === 'hourly' ? /** @type {import('./types.js').Interval[]} */ (input.intervals) : [], days, input.mergeMeta ?? null, { zone: input.zone ?? null });

  const base = computeBaseload(analysisDays, input.baseloadOverrideKwhDay ?? null);
  const fits = fitHeatLoss(analysisDays);
  const tierInfo = classifyTier({
    medianDailyKwh: quality.medianDailyKwh,
    nDays: quality.daysAnalysis,
    heatDays: quality.heatDays,
    coldDays: quality.coldDays,
    coldestDailyTmean: quality.coldestDailyTmean,
    designTempC: input.designTempC,
    slope: fits.whole ? fits.whole.slope : null,
    r2: fits.whole ? fits.whole.r2 : null,
    wintersConsistent: fits.wintersConsistent,
    hasFullWinter: quality.hasFullWinter,
  });

  const common = { kind: input.kind, quality, days, tier: tierInfo.tier, tierReasons: tierInfo.reasons, baseload: base, fits };
  if (tierInfo.tier === 'insufficient' || !base.ok || !fits.whole) {
    return { ...common, insufficient: true };
  }
  const whole = fits.whole;
  const b = /** @type {Extract<ReturnType<typeof computeBaseload>, {ok: true}>} */ (base);

  const capacity = capacityRange({
    whole,
    winters: fits.winters,
    baseLowKwhDay: b.lowKwhDay,
    baseHighKwhDay: b.highKwhDay,
    baseMedianKwhDay: b.expectedKwhDay,
    designTempC: input.designTempC,
    k: tierK(tierInfo.tier),
  });

  const sensTemps = SENSITIVITY_TEMPS.includes(input.designTempC)
    ? SENSITIVITY_TEMPS
    : [...SENSITIVITY_TEMPS, input.designTempC].sort((x, y) => y - x);
  const sensitivity = sensTemps.map((t) => ({ tempC: t, loadKw: loadAtKw(whole, b.expectedKwhDay, t) }));

  const peaks =
    input.kind === 'hourly'
      ? recoveryPeaks(/** @type {import('./types.js').Interval[]} */ (input.intervals), b.expectedKwhDay)
      : null;

  const tons = tonClassRange(capacity.displayLoKw, capacity.displayHiKw);
  return {
    ...common,
    insufficient: false,
    designTempC: input.designTempC,
    slopeWPerC: slopeWPerC(whole),
    r2: whole.r2,
    balancePointC: balancePointC(whole, b.expectedKwhDay),
    capacity,
    sensitivity,
    peaks,
    tons,
    backup: backupHeat(capacity.pointKw, capacity.displayHiKw),
    cooling: input.hasAC ? coolingSignal(analysisDays) : null,
    duct: input.duct ? ductCheck({ tons: tons.high, ...input.duct }) : null,
    crossCheck: coldestDaysCrossCheck(analysisDays, b.expectedKwhDay, whole),
  };
}
