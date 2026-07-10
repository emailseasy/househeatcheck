/** Small statistics helpers. Quantiles use linear interpolation to match the
 * reference pandas analysis (`verify_full_0704.py`). */

/** @param {number[]} v */
export function mean(v) {
  let s = 0;
  for (const x of v) s += x;
  return s / v.length;
}

/** Linear-interpolated quantile on a pre-sorted ascending array. @param {number[]} sorted @param {number} q */
export function quantileSorted(sorted, q) {
  const n = sorted.length;
  if (n === 0) return NaN;
  const h = (n - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

/** @param {number[]} v @param {number} q */
export function quantile(v, q) {
  return quantileSorted([...v].sort((a, b) => a - b), q);
}

/** @param {number[]} v */
export function median(v) {
  return quantile(v, 0.5);
}

/**
 * Ordinary least squares y = intercept + slope·x.
 * @param {number[]} xs @param {number[]} ys
 * @returns {import('./types.js').Fit|null} null when n < 3 or x has no variance.
 */
export function linfit(xs, ys) {
  const n = xs.length;
  if (n < 3 || n !== ys.length) return null;
  const xbar = mean(xs);
  const ybar = mean(ys);
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - xbar) * (xs[i] - xbar);
    sxy += (xs[i] - xbar) * (ys[i] - ybar);
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = ybar - slope * xbar;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const e = ys[i] - (intercept + slope * xs[i]);
    ssRes += e * e;
    ssTot += (ys[i] - ybar) * (ys[i] - ybar);
  }
  return {
    slope,
    intercept,
    n,
    r2: ssTot === 0 ? 1 : 1 - ssRes / ssTot,
    s: Math.sqrt(ssRes / (n - 2)),
    xbar,
    sxx,
  };
}

/** Standard error of the fitted MEAN at x (extrapolation uncertainty of the line, not single-day scatter).
 * @param {import('./types.js').Fit} fit @param {number} x */
export function seMeanAt(fit, x) {
  return fit.s * Math.sqrt(1 / fit.n + ((x - fit.xbar) * (x - fit.xbar)) / fit.sxx);
}
