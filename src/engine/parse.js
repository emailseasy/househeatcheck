/**
 * File decoding, format sniffing, per-format parsers, and the multi-file merge
 * with the plan's duplicate / DST / conflict rules.
 */
import { parseCsv, CsvError } from './csv.js';
import {
  parseNaiveTimestamp,
  parseOffsetTimestamp,
  hasOffset,
  utcToZoneWallKey,
  isAmbiguousWallTime,
} from './time.js';

export class ParseError extends Error {}

/** Decode bytes: strict UTF-8 first, then windows-1252 (Hydro-Québec's latin-1 °C).
 * Same decoder on browser and Node — never Buffer latin1 (differs in 0x80–0x9F).
 * @param {Uint8Array} bytes @returns {{text: string, encoding: string}} */
export function decodeBytes(bytes) {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' };
  }
}

/** Lenient numeric parse: "", "N.A.", garbage → null; accepts "1.23" and "1,23".
 * @param {string|undefined} s @returns {number|null} */
export function parseNumber(s) {
  if (s == null) return null;
  const t = s.trim();
  if (!t) return null;
  if (/^-?\d+(?:\.\d+)?$/.test(t)) return parseFloat(t);
  if (/^-?\d+,\d+$/.test(t)) return parseFloat(t.replace(',', '.'));
  return null;
}

/**
 * @typedef {'hq-hourly'|'generic-hourly'|'generic-daily'|'weather'|'unknown'} Format
 * @param {string[][]} rows
 * @returns {Format}
 */
export function sniffFormat(rows) {
  if (rows.length < 2) return 'unknown';
  const header = rows[0].map((h) => h.trim().toLowerCase());
  if (header.length >= 4 && /^date (and time|et heure)/.test(header[0]) && /kwh/.test(header[1])) {
    return 'hq-hourly';
  }
  const hasKwh = header.some((h) => /kwh|energy|consumption|usage/.test(h));
  const hasTemp = header.some((h) => /temp|tavg/.test(h));
  const hasDate = header.some((h) => /date|time/.test(h));
  if (!hasDate) return 'unknown';
  if (!hasKwh && hasTemp) return 'weather';
  if (!hasKwh) return 'unknown';
  const firstTs = (rows[1][columnIndex(header, /date|time/)] ?? '').trim();
  return /\d{1,2}:\d{2}/.test(firstTs) ? 'generic-hourly' : 'generic-daily';
}

/** @param {string[]} header @param {RegExp} re */
function columnIndex(header, re) {
  const i = header.findIndex((h) => re.test(h));
  return i === -1 ? 0 : i;
}

/**
 * @typedef {Object} RawReading
 * @property {number|null} key    Naive wall-clock key, when the timestamp had no offset.
 * @property {number|null} utcMs  UTC instant, when the timestamp had an explicit offset.
 * @property {number|null} kwh
 * @property {number|null} temp
 *
 * @typedef {Object} FileResult
 * @property {string} fileName
 * @property {RawReading[]} readings
 * @property {number} badRows
 */

/** Hydro-Québec hourly export: Date and time, kWh, Consumption code, Average temperature (°C), Temperature code.
 * @param {string[][]} rows @param {string} fileName @returns {FileResult} */
export function parseHqFile(rows, fileName) {
  /** @type {RawReading[]} */
  const readings = [];
  let badRows = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 4) {
      badRows++;
      continue;
    }
    const key = parseNaiveTimestamp(r[0]);
    if (key === null) {
      badRows++;
      continue;
    }
    readings.push({ key, utcMs: null, kwh: parseNumber(r[1]), temp: parseNumber(r[3]) });
  }
  if (readings.length === 0) {
    throw new ParseError(`${fileName}: no readable data rows found in the Hydro-Québec format.`);
  }
  return { fileName, readings, badRows };
}

/** Generic hourly CSV: a timestamp column and a kWh column, identified by header.
 * @param {string[][]} rows @param {string} fileName @returns {FileResult} */
export function parseGenericHourly(rows, fileName) {
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const tsCol = columnIndex(header, /date|time/);
  const kwhCol = header.findIndex((h) => /kwh|energy|consumption|usage/.test(h));
  if (kwhCol === -1) {
    throw new ParseError(
      `${fileName}: could not identify a consumption column. Expected a header containing "kWh", "energy", "consumption" or "usage".`,
    );
  }
  const tempCol = header.findIndex((h) => /temp/.test(h));
  /** @type {RawReading[]} */
  const readings = [];
  let badRows = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const ts = (r[tsCol] ?? '').trim();
    const kwh = parseNumber(r[kwhCol]);
    const temp = tempCol === -1 ? null : parseNumber(r[tempCol]);
    if (hasOffset(ts)) {
      const utcMs = parseOffsetTimestamp(ts);
      if (utcMs === null) {
        badRows++;
        continue;
      }
      readings.push({ key: null, utcMs, kwh, temp });
    } else {
      const key = parseNaiveTimestamp(ts);
      if (key === null) {
        badRows++;
        continue;
      }
      readings.push({ key, utcMs: null, kwh, temp });
    }
  }
  if (readings.length === 0) {
    throw new ParseError(`${fileName}: no rows with a readable timestamp and consumption value.`);
  }
  return { fileName, readings, badRows };
}

/** Generic daily CSV: a date column and a kWh column.
 * @param {string[][]} rows @param {string} fileName
 * @returns {{fileName: string, days: {date: string, kwh: number|null}[], badRows: number}} */
export function parseGenericDaily(rows, fileName) {
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const dateCol = columnIndex(header, /date/);
  const kwhCol = header.findIndex((h) => /kwh|energy|consumption|usage/.test(h));
  if (kwhCol === -1) {
    throw new ParseError(
      `${fileName}: could not identify a consumption column. Expected a header containing "kWh", "energy", "consumption" or "usage".`,
    );
  }
  /** @type {{date: string, kwh: number|null}[]} */
  const days = [];
  let badRows = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec((r[dateCol] ?? '').trim());
    if (!m) {
      badRows++;
      continue;
    }
    const date = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    days.push({ date, kwh: parseNumber(r[kwhCol]) });
  }
  if (days.length === 0) throw new ParseError(`${fileName}: no rows with a readable date and consumption value.`);
  return { fileName, days, badRows };
}

/** Weather CSV: a date column and a mean-temperature column (°C).
 * @param {string[][]} rows @param {string} fileName
 * @returns {{fileName: string, days: Map<string, number>, badRows: number}} */
export function parseWeatherCsv(rows, fileName) {
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const dateCol = columnIndex(header, /date/);
  const tempCol = header.findIndex((h) => /temp|tavg/.test(h));
  if (tempCol === -1) {
    throw new ParseError(`${fileName}: could not identify a temperature column (header containing "temp" or "tavg").`);
  }
  /** @type {Map<string, number>} */
  const days = new Map();
  let badRows = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec((r[dateCol] ?? '').trim());
    const t = parseNumber(r[tempCol]);
    if (!m || t === null) {
      badRows++;
      continue;
    }
    days.set(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, t);
  }
  if (days.size === 0) throw new ParseError(`${fileName}: no rows with a readable date and temperature.`);
  return { fileName, days, badRows };
}

/** Convenience: decode + CSV-parse + sniff one file's bytes.
 * @param {Uint8Array} bytes @param {string} fileName */
export function readFile(bytes, fileName) {
  const { text, encoding } = decodeBytes(bytes);
  let parsed;
  try {
    parsed = parseCsv(text);
  } catch (e) {
    if (e instanceof CsvError) throw new ParseError(`${fileName}: ${e.message}`);
    throw e;
  }
  return { fileName, rows: parsed.rows, delimiter: parsed.delimiter, encoding, format: sniffFormat(parsed.rows) };
}

/**
 * Merge hourly files into a chronologically ordered interval list.
 *
 * Rules (per plan):
 * - Per file, readings are normalized to ascending wall-clock order.
 * - Within a file, a duplicated wall time is kept as an occ 0/1 pair ONLY if it
 *   falls in the fall-back ambiguous hour of `zone`; identical kwh → overlap
 *   (drop copy); anything else → conflict (keep first, count).
 * - Across files, matches on (key, occ): identical kwh → drop copy; different
 *   kwh → conflict (keep first-loaded file's reading).
 * - zone=null (Hydro-Québec fixed standard time) disables all DST logic.
 *
 * @param {FileResult[]} files  In load order (callers pass a stable order).
 * @param {{zone?: string|null}} [opts]
 * @returns {{intervals: import('./types.js').Interval[], meta: import('./types.js').MergeMeta}}
 */
export function mergeHourlyFiles(files, opts = {}) {
  const zone = opts.zone ?? null;
  let duplicatesDropped = 0;
  let conflicts = 0;
  let dstPairs = 0;
  let badRows = 0;
  /** @type {Map<string, import('./types.js').Interval>} */
  const byKey = new Map();

  for (const file of files) {
    badRows += file.badRows;
    /** @type {{key: number, kwh: number|null, temp: number|null}[]} */
    const rs = file.readings.map((r) => {
      if (r.utcMs !== null) {
        if (!zone) {
          throw new ParseError(
            `${file.fileName}: timestamps carry a UTC offset, so a time zone is required to interpret them.`,
          );
        }
        return { key: utcToZoneWallKey(r.utcMs, zone), kwh: r.kwh, temp: r.temp };
      }
      return { key: /** @type {number} */ (r.key), kwh: r.kwh, temp: r.temp };
    });
    // Normalize to ascending chronological order, preserving intra-key file order.
    if (rs.length > 1 && rs[0].key > rs[rs.length - 1].key) rs.reverse();
    rs.sort((a, b) => a.key - b.key); // stable → equal keys keep (now chronological) file order

    /** @type {import('./types.js').Interval[]} */
    const fileIntervals = [];
    for (let i = 0; i < rs.length; ) {
      let j = i;
      while (j < rs.length && rs[j].key === rs[i].key) j++;
      const run = rs.slice(i, j);
      if (run.length === 1) {
        fileIntervals.push({ key: run[0].key, occ: 0, kwh: run[0].kwh, temp: run[0].temp });
      } else if (
        run.length === 2 &&
        run[0].kwh !== run[1].kwh &&
        zone !== null &&
        isAmbiguousWallTime(run[0].key, zone)
      ) {
        dstPairs++;
        fileIntervals.push({ key: run[0].key, occ: 0, kwh: run[0].kwh, temp: run[0].temp });
        fileIntervals.push({ key: run[1].key, occ: 1, kwh: run[1].kwh, temp: run[1].temp });
      } else {
        fileIntervals.push({ key: run[0].key, occ: 0, kwh: run[0].kwh, temp: run[0].temp });
        for (const extra of run.slice(1)) {
          if (extra.kwh === run[0].kwh) duplicatesDropped++;
          else conflicts++;
        }
      }
      i = j;
    }

    for (const iv of fileIntervals) {
      const id = `${iv.key}:${iv.occ}`;
      const existing = byKey.get(id);
      if (!existing) byKey.set(id, iv);
      else if (existing.kwh === iv.kwh) duplicatesDropped++;
      else conflicts++;
    }
  }

  const intervals = [...byKey.values()].sort((a, b) => a.key - b.key || a.occ - b.occ);
  const invalidKwh = intervals.reduce((n, iv) => n + (iv.kwh === null ? 1 : 0), 0);
  return {
    intervals,
    meta: {
      duplicatesDropped,
      conflicts,
      dstPairs,
      invalidKwh,
      badRows,
      files: files.map((f) => f.fileName),
    },
  };
}

/** Join user-supplied daily weather onto daily consumption rows.
 * @param {{date: string, kwh: number|null}[]} days
 * @param {Map<string, number>} weather
 * @returns {{days: {date: string, kwh: number|null, tmean: number|null}[], unmatched: number}} */
export function joinDailyWeather(days, weather) {
  let unmatched = 0;
  const out = days.map((d) => {
    const tmean = weather.get(d.date);
    if (tmean === undefined) unmatched++;
    return { date: d.date, kwh: d.kwh, tmean: tmean ?? null };
  });
  return { days: out, unmatched };
}
