/**
 * Hand-rolled SVG charts (zero dependencies).
 * 1) capacityBandChart — the report's signature figure: a horizontal kW scale
 *    with the computed range band, point-estimate tick, and nominal ton-class
 *    reference notches. Everything direct-labeled; prints in B/W.
 * 2) scatterChart — daily kWh vs outdoor temperature with the fitted line
 *    (solid over observed range, dashed where extrapolated) and the design-
 *    temperature marker. Nearest-point hover tooltip.
 */

const NS = 'http://www.w3.org/2000/svg';
const C = {
  ink: '#16232b',
  soft: '#51626e',
  faint: '#8296a2',
  grid: '#e4eaee',
  line: '#d5dee4',
  heat: '#b84719',
  heatDeep: '#9a3a12',
  cold: '#1e6bae',
  excluded: '#9fb0bc',
};

/** @param {string} name @param {Record<string, string|number>} attrs @param {string} [text] */
function el(name, attrs, text) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

const FONT = 'ui-monospace, "Cascadia Code", "SF Mono", Consolas, Menlo, monospace';

/** @param {Record<string, string|number>} extra */
function label(x, y, text, extra = {}) {
  return el('text', { x, y, fill: C.soft, 'font-family': FONT, 'font-size': 11, ...extra }, text);
}

/**
 * @param {{
 *   loKw: number, hiKw: number, pointKw: number,
 *   tonClasses: {ton: number, kw: number}[],
 *   fmt: (kw: number) => string,
 * }} p
 */
export function capacityBandChart(p) {
  const W = 640;
  const H = 118;
  const padL = 20;
  const padR = 20;
  const axisY = 78;
  // Keep only ton classes near the band so the answer fills the frame.
  const classes = p.tonClasses.filter((t) => t.kw >= p.loKw - 2.7 && t.kw <= p.hiKw + 3.2);
  const kws = [p.loKw, p.hiKw, ...classes.map((t) => t.kw)];
  const dMin = Math.floor(Math.min(...kws) - 0.6);
  const dMax = Math.ceil(Math.max(...kws) + 0.6);
  const x = (/** @type {number} */ kw) => padL + ((kw - dMin) / (dMax - dMin)) * (W - padL - padR);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });

  // scale line + kW ticks (unit rides the last label)
  svg.append(el('line', { x1: padL, x2: W - padR, y1: axisY, y2: axisY, stroke: C.line, 'stroke-width': 1 }));
  const every = dMax - dMin <= 8 ? 1 : 2;
  for (let kw = dMin; kw <= dMax; kw++) {
    const tx = x(kw);
    svg.append(el('line', { x1: tx, x2: tx, y1: axisY, y2: axisY + 5, stroke: C.line, 'stroke-width': 1 }));
    if ((kw - dMin) % every === 0) {
      const last = kw + every > dMax;
      svg.append(label(tx, axisY + 18, last ? `${kw} kW` : String(kw), { 'text-anchor': 'middle', 'font-size': 10, fill: C.faint }));
    }
  }

  // range band (the answer)
  const bx = x(p.loKw);
  const bw = x(p.hiKw) - bx;
  svg.append(el('rect', { x: bx, y: axisY - 20, width: bw, height: 20, rx: 3, fill: 'rgba(184,71,25,0.16)' }));
  svg.append(el('line', { x1: bx, x2: bx, y1: axisY - 20, y2: axisY, stroke: C.heat, 'stroke-width': 2 }));
  svg.append(el('line', { x1: bx + bw, x2: bx + bw, y1: axisY - 20, y2: axisY, stroke: C.heat, 'stroke-width': 2 }));
  svg.append(label(bx, axisY - 27, p.fmt(p.loKw), { 'text-anchor': 'middle', fill: C.heatDeep, 'font-weight': 600 }));
  svg.append(label(bx + bw, axisY - 27, p.fmt(p.hiKw), { 'text-anchor': 'middle', fill: C.heatDeep, 'font-weight': 600 }));

  // point estimate tick
  const px = x(p.pointKw);
  svg.append(el('line', { x1: px, x2: px, y1: axisY - 20, y2: axisY, stroke: C.heatDeep, 'stroke-width': 2.5 }));
  svg.append(label(px, axisY - 44, `best estimate ${p.fmt(p.pointKw)} kW`, { 'text-anchor': 'middle', fill: C.ink, 'font-weight': 600, 'font-size': 12 }));

  // nominal ton-class notches (shopping aid — explained in the figcaption)
  for (const t of classes) {
    const tx = x(t.kw);
    svg.append(el('line', { x1: tx, x2: tx, y1: axisY + 24, y2: axisY + 34, stroke: C.faint, 'stroke-width': 1.5 }));
    svg.append(label(tx, axisY + 47, `${t.ton} ton`, { 'text-anchor': 'middle', 'font-size': 10 }));
  }
  return svg;
}

/**
 * @param {{
 *   points: {t: number, kwh: number, date: string, inFit: boolean}[],
 *   fit: {slope: number, intercept: number},
 *   fitMaxT: number, tdes: number,
 *   fmtTemp: (tC: number) => string,
 *   yLabel: string, designLabel: string,
 * }} p
 * @returns {{svg: SVGSVGElement, bind: (tip: HTMLElement) => void}}
 */
export function scatterChart(p) {
  const W = 640;
  const H = 380;
  const padL = 52;
  const padR = 18;
  const padT = 20;
  const padB = 46;
  const ts = p.points.map((d) => d.t);
  const xMin = Math.min(p.tdes, Math.min(...ts)) - 2;
  const xMax = Math.max(...ts) + 2;
  const predAtTdes = p.fit.intercept + p.fit.slope * p.tdes;
  const yMax = Math.max(...p.points.map((d) => d.kwh), predAtTdes) * 1.06;
  const x = (/** @type {number} */ t) => padL + ((t - xMin) / (xMax - xMin)) * (W - padL - padR);
  const y = (/** @type {number} */ v) => H - padB - (v / yMax) * (H - padT - padB);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' });

  // y grid + labels (nice steps)
  const step = yMax > 400 ? 100 : yMax > 200 ? 50 : 25;
  for (let v = 0; v <= yMax; v += step) {
    svg.append(el('line', { x1: padL, x2: W - padR, y1: y(v), y2: y(v), stroke: C.grid, 'stroke-width': 1 }));
    svg.append(label(padL - 8, y(v) + 4, String(v), { 'text-anchor': 'end', 'font-size': 10, fill: C.faint }));
  }
  svg.append(label(padL - 38, padT - 6, p.yLabel, { 'font-size': 10, fill: C.soft, 'text-anchor': 'start', 'font-family': 'inherit' }));

  // x baseline + ticks every 10 °C
  svg.append(el('line', { x1: padL, x2: W - padR, y1: H - padB, y2: H - padB, stroke: C.line, 'stroke-width': 1 }));
  for (let t = Math.ceil(xMin / 10) * 10; t <= xMax; t += 10) {
    svg.append(el('line', { x1: x(t), x2: x(t), y1: H - padB, y2: H - padB + 5, stroke: C.line, 'stroke-width': 1 }));
    svg.append(label(x(t), H - padB + 18, p.fmtTemp(t), { 'text-anchor': 'middle', 'font-size': 10, fill: C.faint }));
  }
  svg.append(label(W - padR, H - 8, 'outdoor temperature (daily mean)', { 'text-anchor': 'end', 'font-size': 10, fill: C.soft, 'font-family': 'inherit' }));

  // points (one series: your days; fit-included at full presence, others receded)
  /** @type {{px: number, py: number, d: typeof p.points[number]}[]} */
  const hit = [];
  for (const d of p.points) {
    const px = x(d.t);
    const py = y(d.kwh);
    hit.push({ px, py, d });
    svg.append(
      el('circle', {
        cx: px,
        cy: py,
        r: 2.4,
        fill: d.inFit ? C.ink : C.excluded,
        'fill-opacity': d.inFit ? 0.5 : 0.4,
      }),
    );
  }

  // fitted line: solid across observed fit days, dashed extrapolation to design temp
  const fitTs = p.points.filter((d) => d.inFit).map((d) => d.t);
  const tLo = Math.min(...fitTs);
  const lineY = (/** @type {number} */ t) => y(p.fit.intercept + p.fit.slope * t);
  svg.append(el('line', { x1: x(tLo), y1: lineY(tLo), x2: x(p.fitMaxT), y2: lineY(p.fitMaxT), stroke: C.heat, 'stroke-width': 2 }));
  svg.append(
    el('line', { x1: x(p.tdes), y1: lineY(p.tdes), x2: x(tLo), y2: lineY(tLo), stroke: C.heat, 'stroke-width': 2, 'stroke-dasharray': '6 4' }),
  );

  // design-temperature marker (cold)
  svg.append(
    el('line', { x1: x(p.tdes), x2: x(p.tdes), y1: H - padB, y2: lineY(p.tdes), stroke: C.cold, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }),
  );
  svg.append(el('circle', { cx: x(p.tdes), cy: lineY(p.tdes), r: 4.5, fill: C.cold, stroke: '#fff', 'stroke-width': 2 }));
  svg.append(
    label(Math.max(x(p.tdes), padL + 4), lineY(p.tdes) - 12, p.designLabel, { fill: C.cold, 'font-weight': 600, 'font-size': 11, 'text-anchor': 'start' }),
  );

  /** Nearest-point tooltip. @param {HTMLElement} tip */
  function bind(tip) {
    const show = (/** @type {PointerEvent} */ ev) => {
      const rect = svg.getBoundingClientRect();
      const sx = ((ev.clientX - rect.left) / rect.width) * W;
      const sy = ((ev.clientY - rect.top) / rect.height) * H;
      let best = null;
      let bestD = 24 * 24;
      for (const h of hit) {
        const dd = (h.px - sx) ** 2 + (h.py - sy) ** 2;
        if (dd < bestD) {
          bestD = dd;
          best = h;
        }
      }
      if (!best) {
        tip.style.display = 'none';
        return;
      }
      tip.textContent = `${best.d.date} · ${p.fmtTemp(best.d.t)} · ${Math.round(best.d.kwh)} kWh`;
      tip.style.left = `${rect.left + (best.px / W) * rect.width}px`;
      tip.style.top = `${rect.top + (best.py / H) * rect.height}px`;
      tip.style.display = 'block';
    };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', () => {
      tip.style.display = 'none';
    });
  }

  return { svg, bind };
}
