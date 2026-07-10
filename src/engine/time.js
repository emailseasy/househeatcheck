/**
 * Wall-clock time handling. The canonical timestamp is a "key": minutes since
 * epoch of the NAIVE wall-clock civil components, computed with Date.UTC
 * arithmetic so the runtime's own timezone never touches the data.
 *
 * DST rules (per plan): occ=1 may only be assigned when a duplicated wall time
 * actually falls inside the fall-back ambiguous hour of the user-confirmed
 * IANA zone, verified by Intl offset probing. Hydro-Québec exports are fixed
 * local standard time (verified against the reference data) and use zone=null,
 * which disables all DST logic.
 */

const MIN = 60000;
const DAY_MS = 86400000;

/** Parse "YYYY-MM-DD HH:MM" (or T separator, optional :SS, non-padded fields ok).
 * @param {string} s @returns {number|null} key in minutes */
export function parseNaiveTimestamp(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi);
  // Reject rollover (e.g. Feb 30) that Date.UTC silently normalizes.
  const dt = new Date(ms);
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return ms / MIN;
}

/** Parse an ISO timestamp with explicit offset ("...Z" or "...±HH:MM").
 * @param {string} s @returns {number|null} UTC epoch ms */
export function parseOffsetTimestamp(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, se] = m;
  let ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, se ? +se : 0);
  if (m[7] !== 'Z') {
    const sign = m[7][0] === '-' ? -1 : 1;
    const oh = +m[7].slice(1, 3);
    const om = +m[7].slice(-2);
    ms -= sign * (oh * 60 + om) * MIN;
  }
  return ms;
}

/** True when the string carries an explicit UTC offset. @param {string} s */
export function hasOffset(s) {
  return /(?:Z|[+-]\d{2}:?\d{2})$/.test(s.trim());
}

/** @param {number} key @returns {string} "YYYY-MM-DD" */
export function keyToDate(key) {
  return new Date(key * MIN).toISOString().slice(0, 10);
}

/** @param {number} key @returns {string} "YYYY-MM-DD HH:MM" */
export function keyToIso(key) {
  return new Date(key * MIN).toISOString().slice(0, 16).replace('T', ' ');
}

/** @param {number} key @returns {number} 0–23 */
export function keyHour(key) {
  return new Date(key * MIN).getUTCHours();
}

/** @param {number} key @returns {number} 1–12 */
export function keyMonth(key) {
  return new Date(key * MIN).getUTCMonth() + 1;
}

/** @type {Map<string, Intl.DateTimeFormat>} */
const dtfCache = new Map();

/** @param {string} zone */
function dtf(zone) {
  let f = dtfCache.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    dtfCache.set(zone, f);
  }
  return f;
}

/** The zone-local wall clock of a UTC instant, expressed as pseudo-UTC ms.
 * @param {number} utcMs @param {string} zone */
function zoneWallMs(utcMs, zone) {
  /** @type {Record<string, number>} */
  const p = {};
  for (const part of dtf(zone).formatToParts(new Date(utcMs))) {
    if (part.type !== 'literal') p[part.type] = +part.value;
  }
  return Date.UTC(p.year, p.month - 1, p.day, p.hour === 24 ? 0 : p.hour, p.minute, p.second);
}

/** Convert a UTC instant to a wall-clock key in the given zone.
 * @param {number} utcMs @param {string} zone */
export function utcToZoneWallKey(utcMs, zone) {
  return Math.floor(zoneWallMs(utcMs, zone) / MIN);
}

/** All UTC instants whose zone wall clock equals this key: length 1 normally,
 * 2 in the fall-back ambiguous hour, 0 in the spring-forward skipped hour.
 * @param {number} key @param {string} zone @returns {number[]} ascending */
export function wallKeyInstants(key, zone) {
  const wallMs = key * MIN;
  const offsets = new Set();
  for (const probe of [wallMs - DAY_MS, wallMs, wallMs + DAY_MS]) {
    offsets.add(zoneWallMs(probe, zone) - probe);
  }
  const candidates = new Set();
  for (const off of offsets) candidates.add(wallMs - off);
  return [...candidates]
    .filter((inst) => Math.floor(zoneWallMs(inst, zone) / MIN) === key)
    .sort((a, b) => a - b);
}

/** @param {number} key @param {string} zone */
export function isAmbiguousWallTime(key, zone) {
  return wallKeyInstants(key, zone).length >= 2;
}

/** @param {number} key @param {string} zone */
export function isSkippedWallTime(key, zone) {
  return wallKeyInstants(key, zone).length === 0;
}
