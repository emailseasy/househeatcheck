/** Unit conversions. Engine math stays SI; these are for display and sizing labels.
 * kW→BTU/h uses 3412 to match the reference analysis. */

export const BTUH_PER_KW = 3412;
export const BTUH_PER_TON = 12000;

/** @param {number} kw */
export function kwToBtuh(kw) {
  return kw * BTUH_PER_KW;
}

/** @param {number} btuh */
export function btuhToTons(btuh) {
  return btuh / BTUH_PER_TON;
}

/** @param {number} c */
export function cToF(c) {
  return (c * 9) / 5 + 32;
}

/** @param {number} f */
export function fToC(f) {
  return ((f - 32) * 5) / 9;
}

/** @param {number} m2 */
export function m2ToFt2(m2) {
  return m2 * 10.7639;
}

/** @param {number} ft2 */
export function ft2ToM2(ft2) {
  return ft2 / 10.7639;
}
