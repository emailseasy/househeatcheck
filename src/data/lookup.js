/**
 * Design-temperature resolution: ZIP / postal code → prefix table → city →
 * design temp, with refuse-and-pick guards. No geocoding — a pasted address
 * only ever has its ZIP / postal code extracted.
 */
import designTemps from './designTemps.json' with { type: 'json' };
import fsaTable from './fsa.json' with { type: 'json' };
import zip3Table from './zip3.json' with { type: 'json' };

export const MAX_MATCH_KM = 80;
export const MAX_ELEV_DIFF_M = 300;

/** @typedef {typeof designTemps.cities[number] & typeof designTemps.meta} CityRecord */

const meta = designTemps.meta;
/** @type {Map<string, CityRecord>} */
const cityMap = new Map(designTemps.cities.map((c) => [c.id, { ...meta, ...c }]));

/** All seed cities (for the guided picker), grouped country → region → city. */
export function allCities() {
  return [...cityMap.values()].sort(
    (a, b) => a.country.localeCompare(b.country) || a.region.localeCompare(b.region) || a.city.localeCompare(b.city),
  );
}

/** @param {string} id */
export function cityById(id) {
  return cityMap.get(id) ?? null;
}

/** Extract a location code from free text (full addresses allowed — only the
 * code is used, nothing is geocoded).
 * @param {string} text
 * @returns {{kind: 'postal', fsa: string}|{kind: 'zip', zip3: string}|null} */
export function extractLocationCode(text) {
  const postal = /\b([A-Za-z]\d[A-Za-z])\s?\d[A-Za-z]\d\b/.exec(text) ?? /\b([A-Za-z]\d[A-Za-z])\b/.exec(text);
  if (postal) return { kind: 'postal', fsa: postal[1].toUpperCase() };
  const zip = /\b(\d{5})(?:-\d{4})?\b/.exec(text);
  if (zip) return { kind: 'zip', zip3: zip[1].slice(0, 3) };
  return null;
}

/** @param {number} lat1 @param {number} lon1 @param {number} lat2 @param {number} lon2 */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/**
 * Guard: refuse an auto-match whose prefix centroid is too far from, or too
 * different in elevation from, the mapped city — forcing the guided picker.
 * @param {{lat?: number, lon?: number, elevM?: number}} centroid
 * @param {CityRecord} city
 * @returns {{ok: true}|{ok: false, reason: 'distance'|'elevation', value: number}}
 */
export function checkGuards(centroid, city) {
  if (centroid.lat !== undefined && centroid.lon !== undefined) {
    const km = haversineKm(centroid.lat, centroid.lon, city.lat, city.lon);
    if (km > MAX_MATCH_KM) return { ok: false, reason: 'distance', value: km };
  }
  if (centroid.elevM !== undefined) {
    const diff = Math.abs(centroid.elevM - city.elevM);
    if (diff > MAX_ELEV_DIFF_M) return { ok: false, reason: 'elevation', value: diff };
  }
  return { ok: true };
}

/** @param {Record<string, unknown>} table @param {string[]} prefixes longest first */
function prefixEntry(table, prefixes) {
  for (const p of prefixes) {
    const v = table[p];
    if (v !== undefined && p !== '_comment') return { prefix: p, value: v };
  }
  return null;
}

/**
 * Resolve free text to a design temperature.
 * @param {string} text
 * @returns {{status: 'ok', city: CityRecord, matchedPrefix: string}
 *   |{status: 'no-code'}|{status: 'no-match', code: string}
 *   |{status: 'guarded', code: string, reason: string}}
 */
export function lookupDesignTemp(text) {
  const loc = extractLocationCode(text);
  if (!loc) return { status: 'no-code' };
  const entry =
    loc.kind === 'postal'
      ? prefixEntry(fsaTable, [loc.fsa, loc.fsa.slice(0, 2), loc.fsa.slice(0, 1)])
      : prefixEntry(zip3Table, [loc.zip3]);
  const code = loc.kind === 'postal' ? loc.fsa : loc.zip3;
  if (!entry) return { status: 'no-match', code };
  // Entries are either a bare cityId (curated within guard limits) or an
  // object carrying its own prefix centroid for the runtime guard.
  const v = /** @type {string|{cityId: string, lat?: number, lon?: number, elevM?: number}} */ (entry.value);
  const cityId = typeof v === 'string' ? v : v.cityId;
  const city = cityMap.get(cityId);
  if (!city) return { status: 'no-match', code };
  if (typeof v !== 'string') {
    const guard = checkGuards(v, city);
    if (!guard.ok) return { status: 'guarded', code, reason: guard.reason };
  }
  return { status: 'ok', city, matchedPrefix: entry.prefix };
}
