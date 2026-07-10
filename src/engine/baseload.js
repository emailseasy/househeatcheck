/**
 * Non-HVAC baseload from the user's own mild-weather data (never a default).
 * Mild analysis days (14–20 °C mean): median daily kWh = expected, p25/p75 = band.
 */
import { median, quantile } from './stats.js';

export const MIN_MILD_DAYS = 5;

/**
 * @param {import('./types.js').DayStat[]} analysisDays
 * @param {number|null} [overrideKwhDay]  User adjustment: shifts all three values
 *   by (override − expected) so the band width stays data-derived.
 * @returns {{
 *   ok: boolean, nMildDays: number,
 *   lowKwhDay: number, expectedKwhDay: number, highKwhDay: number,
 *   lowKw: number, expectedKw: number, highKw: number, overridden: boolean,
 * }|{ok: false, nMildDays: number}}
 */
export function computeBaseload(analysisDays, overrideKwhDay = null) {
  const mild = analysisDays.filter((d) => d.tmean !== null && d.tmean >= 14 && d.tmean <= 20);
  if (mild.length < MIN_MILD_DAYS) return { ok: false, nMildDays: mild.length };
  const kwhs = mild.map((d) => d.kwh);
  let low = quantile(kwhs, 0.25);
  let expected = median(kwhs);
  let high = quantile(kwhs, 0.75);
  const overridden = overrideKwhDay !== null;
  if (overrideKwhDay !== null) {
    const delta = overrideKwhDay - expected;
    low += delta;
    expected += delta;
    high += delta;
  }
  return {
    ok: true,
    nMildDays: mild.length,
    lowKwhDay: low,
    expectedKwhDay: expected,
    highKwhDay: high,
    lowKw: low / 24,
    expectedKw: expected / 24,
    highKw: high / 24,
    overridden,
  };
}
