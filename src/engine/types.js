/**
 * Shared JSDoc typedefs for the HeatCheck engine.
 * The engine is pure JavaScript with no DOM access; identical files run in
 * the browser and under `node --test`. All engine math is SI (kW, °C).
 *
 * @typedef {Object} Interval
 * @property {number} key   Naive wall-clock minutes since epoch (civil components via Date.UTC arithmetic).
 * @property {0|1} occ      Occurrence index; 1 only for the second reading of a DST fall-back ambiguous hour.
 * @property {number|null} kwh   Consumption for the hour; null = invalid/missing reading.
 * @property {number|null} temp  Outdoor temperature (°C) if the source provides it.
 *
 * @typedef {Object} DayStat
 * @property {string} date        "YYYY-MM-DD"
 * @property {number} nIntervals  Intervals present for the date.
 * @property {number} nValid      Intervals with numeric kwh.
 * @property {number} kwh         Sum of valid kwh.
 * @property {number|null} tmean  Mean of non-null temps, null if none.
 * @property {number|null} tmin
 * @property {number|null} tmax
 * @property {'analysis'|'partial'|'dst'} type  analysis = exactly 24 valid, gap-free intervals.
 *
 * @typedef {Object} MergeMeta
 * @property {number} duplicatesDropped  Identical (key,occ,kwh) readings dropped (file overlap).
 * @property {number} conflicts          Same (key,occ), different kwh; first-loaded kept.
 * @property {number} dstPairs           Fall-back ambiguous-hour pairs kept as occ 0/1.
 * @property {number} invalidKwh         Intervals with null kwh.
 * @property {number} badRows            Rows skipped for unparseable timestamps.
 * @property {string[]} files
 *
 * @typedef {Object} Fit
 * @property {number} slope
 * @property {number} intercept
 * @property {number} n
 * @property {number} r2
 * @property {number} s     Residual std (n−2 dof).
 * @property {number} xbar
 * @property {number} sxx
 */
export {};
