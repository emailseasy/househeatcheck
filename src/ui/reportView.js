/**
 * Report renderer: analyze() results + content templates → the seven-section
 * consumer report (PRD §11), with per-section "How we calculated this"
 * expanders, the capacity-band signature figure, and a °C/°F display toggle.
 */
import * as t from '../content/report.js';
import { capacityBandChart, scatterChart } from './chart.js';
import { kwToBtuh } from '../engine/units.js';
import { cToF } from '../engine/units.js';
import { h } from './dom.js';

const MINUS = '−';
/** @param {number} x @param {number} [dp] */
const num = (x, dp = 1) => x.toFixed(dp).replace('-', MINUS);
/** @param {number} kw */
const fmtKw = (kw) => `${num(kw)} kW`;
/** @param {number} lo @param {number} hi */
const fmtRangeKw = (lo, hi) => `${num(lo)}–${num(hi)} kW`;
/** @param {number} kw */
const fmtBtuh = (kw) => `${(Math.round(kwToBtuh(kw) / 100) * 100).toLocaleString('en-CA')} BTU/h`;
/** @param {number} lo @param {number} hi */
const fmtRangeBtuh = (lo, hi) =>
  `${(Math.round(kwToBtuh(lo) / 100) * 100).toLocaleString('en-CA')}–${(Math.round(kwToBtuh(hi) / 100) * 100).toLocaleString('en-CA')} BTU/h`;

/** @param {'C'|'F'} unit */
const tempFmt = (unit) => (/** @type {number} */ tC) =>
  unit === 'F' ? `${String(Math.round(cToF(tC))).replace('-', MINUS)} °F` : `${String(Math.round(tC)).replace('-', MINUS)} °C`;

/** @param {{low: number, high: number}} tons */
const tonLabel = (tons) => (tons.low === tons.high ? `${tons.low}-ton` : `${tons.low} to ${tons.high} ton`);

/**
 * @param {HTMLElement} container
 * @param {{
 *   result: Record<string, any>,
 *   designTemp: {valueC: number, sourceLabel: string, approx: boolean},
 *   tempUnit: 'C'|'F',
 *   onTempUnit: (u: 'C'|'F') => void,
 * }} ctx
 */
export function renderReport(container, ctx) {
  const r = ctx.result;
  const ft = tempFmt(ctx.tempUnit);
  const cap = r.capacity;
  const rangeKw = fmtRangeKw(cap.displayLoKw, cap.displayHiKw);
  const b = r.baseload;

  container.replaceChildren();
  const tip = h('div', { class: 'tip', 'aria-hidden': 'true' });
  container.append(tip);

  /** @param {number} n @param {string} title @param {...(Node|string|null)} body */
  const section = (n, title, ...body) =>
    h('section', { class: 'rsec', 'aria-label': `${n}. ${title}` },
      h('div', { class: 'rsec-num', 'aria-hidden': 'true' }, String(n)),
      h('div', { class: 'rsec-body' }, h('h3', {}, title), ...body));

  /** @param {...(Node|string)} kids */
  const how = (...kids) =>
    h('details', { class: 'how' }, h('summary', {}, t.report.heatingNeed.how.title), h('div', { class: 'method' }, ...kids));

  // ----- head -----
  const dateRange = `${r.days[0].date} to ${r.days[r.days.length - 1].date}`;
  container.append(
    h('header', { class: 'report-head' },
      h('p', { class: 'eyebrow' }, `${t.report.eyebrow} · ${new Date().toISOString().slice(0, 10)}`),
      h('h2', {}, t.report.title),
      h('p', { class: 'lede' }, t.report.lede(r.quality.daysAnalysis, dateRange)),
      h('ul', { class: 'chips' },
        h('li', { class: `chip tier tier--${r.tier}` }, `Data: ${t.tierLabels[/** @type {'strong'} */ (r.tier)]}`),
        h('li', { class: 'chip' }, 'Design temp ', h('b', { class: 'num' }, ft(ctx.designTemp.valueC)), ` · ${ctx.designTemp.sourceLabel}`),
        h('li', { class: 'chip' }, h('b', { class: 'num' }, String(r.quality.daysAnalysis)), ' full days analyzed'),
        h('li', { class: 'chip' }, h('b', { class: 'num' }, String(r.quality.coldDays)), ' days at or below 0 °C'),
      ),
      h('div', { class: 'report-tools no-print' },
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Temperature units' },
          h('button', { 'aria-pressed': String(ctx.tempUnit === 'C'), onclick: () => ctx.onTempUnit('C') }, '°C'),
          h('button', { 'aria-pressed': String(ctx.tempUnit === 'F'), onclick: () => ctx.onTempUnit('F') }, '°F'),
        ),
        h('button', { class: 'btn-quiet', onclick: () => window.print() }, 'Print or save as PDF'),
      ),
    ),
  );

  // ----- 1. heating need -----
  const sens = r.sensitivity.map((/** @type {{tempC: number, loadKw: number}} */ s) =>
    h('tr', { class: s.tempC === ctx.designTemp.valueC ? 'is-design' : null },
      h('td', {}, ft(s.tempC)), h('td', {}, num(s.loadKw)), h('td', {}, fmtBtuh(s.loadKw).replace(' BTU/h', ''))));

  const scatterPts = r.days
    .filter((/** @type {any} */ d) => d.type === 'analysis' && d.tmean !== null)
    .map((/** @type {any} */ d) => ({ t: d.tmean, kwh: d.kwh, date: d.date, inFit: d.tmean <= 10 }));
  const sc = scatterChart({
    points: scatterPts,
    fit: { slope: r.fits.whole.slope, intercept: r.fits.whole.intercept },
    fitMaxT: 10,
    tdes: ctx.designTemp.valueC,
    fmtTemp: ft,
    yLabel: 'kWh/day',
    designLabel: `design ${ft(ctx.designTemp.valueC)}`,
  });
  sc.bind(tip);

  container.append(
    section(1, t.sections.heatingNeed,
      h('p', {}, t.report.heatingNeed.intro(rangeKw, ft(ctx.designTemp.valueC))),
      h('div', { class: 'stat-row' },
        h('div', { class: 'stat stat--heat' },
          h('span', { class: 'stat-num' }, rangeKw.replace(' kW', ''), h('span', { class: 'unit' }, 'kW')),
          h('span', { class: 'stat-label' }, `likely heating need at ${ft(ctx.designTemp.valueC)}`)),
        h('div', { class: 'stat' },
          h('span', { class: 'stat-num' }, String(Math.round(r.slopeWPerC)), h('span', { class: 'unit' }, 'W/°C')),
          h('span', { class: 'stat-label' }, 'heat loss per degree of cold')),
        h('div', { class: 'stat' },
          h('span', { class: 'stat-num' },
            String(Math.round(ctx.tempUnit === 'F' ? cToF(r.balancePointC) : r.balancePointC)).replace('-', MINUS),
            h('span', { class: 'unit' }, ctx.tempUnit === 'F' ? '°F' : '°C')),
          h('span', { class: 'stat-label' }, 'balance point — no heating above this')),
      ),
      ctx.designTemp.approx
        ? h('div', { class: 'notice' },
            `Your design temperature (${ft(ctx.designTemp.valueC)}) is a labeled approximation — use the table below to see how the estimate shifts across nearby design temperatures.`)
        : null,
      h('p', {}, t.report.heatingNeed.sensIntro),
      h('table', { class: 'sens' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Design temp'), h('th', {}, 'kW'), h('th', {}, 'BTU/h'))),
        h('tbody', {}, ...sens)),
      h('p', { class: 'fine' }, t.report.heatingNeed.sensCaption(ft(ctx.designTemp.valueC))),
      h('p', {}, r.crossCheck.disagrees
        ? t.report.heatingNeed.crossCheckFlag(r.crossCheck.rows.length)
        : t.report.heatingNeed.crossCheckOk(r.crossCheck.rows.length)),
      how(
        h('ul', { class: 'plain' }, ...t.report.heatingNeed.how.steps.map((s) => h('li', {}, s))),
        h('figure', { class: 'fig' }, sc.svg,
          h('figcaption', {},
            `Each dot is one full day (${r.quality.daysAnalysis} days). Solid line: the fit over days at or below 10 °C ` +
            `(n=${r.fits.whole.n}, R²=${r.fits.whole.r2.toFixed(2)}). Dashed: extrapolation to your design temperature. ` +
            `Non-heating baseline used: ${num(b.expectedKw, 2)} kW (${num(b.lowKw, 2)}–${num(b.highKw, 2)}).`)),
        h('p', { class: 'fine' }, t.report.heatingNeed.how.errorSources),
      ),
    ),
  );

  // ----- 2. capacity & size class -----
  const band = capacityBandChart({
    loKw: cap.displayLoKw,
    hiKw: cap.displayHiKw,
    pointKw: cap.pointKw,
    tonClasses: [2, 2.5, 3, 3.5, 4].map((ton) => ({ ton, kw: (ton * 12000) / 3412 })),
    fmt: (kw) => num(kw),
  });
  container.append(
    section(2, t.sections.capacity,
      h('p', {}, t.report.capacity.lead(rangeKw, fmtRangeBtuh(cap.displayLoKw, cap.displayHiKw))),
      h('figure', { class: 'fig' }, band,
        h('figcaption', {}, 'Your required capacity (band, with best estimate) against nominal size classes. Ton notches show each class’s nameplate rating converted to kW — actual cold-weather output varies by unit.')),
      h('p', {}, t.report.capacity.tonAid(tonLabel(r.tons))),
      h('p', {}, t.report.capacity.notTons),
      h('p', {}, t.report.capacity.compare),
      h('p', { class: 'fine' }, t.report.capacity.tier[/** @type {'strong'} */ (r.tier)]),
      how(
        h('ul', { class: 'plain' },
          h('li', {}, `Best estimate at ${ft(ctx.designTemp.valueC)}: ${fmtKw(cap.pointKw)} (whole-data fit, median baseline).`),
          h('li', {}, `Uncertainty envelope before widening: ${fmtRangeKw(cap.rawLoKw, cap.rawHiKw)} — baseline band × each winter’s own fit ± 2 standard errors.`),
          h('li', {}, `Data-quality widening (${t.tierLabels[/** @type {'strong'} */ (r.tier)]}), then rounded outward to 0.5 kW: ${rangeKw}.`)),
      ),
    ),
  );

  // ----- 3. backup heat -----
  const pk = r.peaks;
  container.append(
    section(3, t.sections.backup,
      h('p', {}, t.report.backup.intro),
      h('div', { class: 'stat-row' },
        h('div', { class: 'stat stat--heat' },
          h('span', { class: 'stat-num' }, String(r.backup.recommendedKw), h('span', { class: 'unit' }, 'kW')),
          h('span', { class: 'stat-label' }, 'recommended backup (full Emergency Heat)')),
        h('div', { class: 'stat' },
          h('span', { class: 'stat-num' }, String(r.backup.minKw), h('span', { class: 'unit' }, 'kW')),
          h('span', { class: 'stat-label' }, 'minimum to cover the estimate alone')),
      ),
      h('p', {}, t.report.backup.emergency(`${r.backup.minKw} kW`, `${r.backup.recommendedKw} kW`)),
      h('p', {}, t.report.backup.supplemental),
      pk && pk.raw6h && pk.raw24h
        ? h('div', {},
            h('p', {}, t.report.backup.peaks(fmtKw(pk.raw6h.maxKw), fmtKw(pk.raw24h.maxKw), pk.heating6h ? fmtKw(pk.heating6h.maxKw) : '—')),
            h('p', { class: 'fine' }, t.report.backup.peaksCaveat))
        : h('p', { class: 'fine' }, t.report.backup.peaksDaily),
      pk && pk.raw6h
        ? how(h('p', { class: 'fine' },
            'Peaks are the highest rolling 6-hour and 24-hour averages over consecutive valid hours in your data. ' +
            'The heating-attributed figure subtracts your non-heating baseline and only considers windows averaging 0 °C or colder.'))
        : null,
    ),
  );

  // ----- 4. cooling -----
  const cool = /** @type {null|{year: number, deltaKwhDay: number}[]} */ (r.cooling);
  container.append(
    section(4, t.sections.cooling,
      h('p', {}, t.report.cooling.intro),
      cool && cool.length
        ? h('div', {}, ...cool.map((s) => h('p', {}, t.report.cooling.signal(s.year, `${num(s.deltaKwhDay, 0)} kWh`))))
        : h('p', {}, t.report.cooling.noSignal),
      h('p', {}, t.report.cooling.oversizeNote(tonLabel(r.tons))),
      h('p', { class: 'fine' }, t.report.cooling.ask),
    ),
  );

  // ----- 5. duct -----
  const duct = r.duct;
  container.append(
    section(5, t.sections.duct,
      duct
        ? h('div', {},
            h('p', {}, t.report.duct.intro(`${duct.cfm.toLocaleString('en-CA')} CFM`, tonLabel(r.tons))),
            ...['supply', 'return'].flatMap((side) => {
              const tr = duct[side === 'return' ? 'return' : 'supply'];
              if (!tr) return [];
              return [h('p', {},
                `${side === 'supply' ? 'Supply' : 'Return'} trunk: estimated air speed `,
                h('b', { class: 'num' }, `${Math.round(tr.fpm)} ft/min`),
                ' — ',
                h('span', { class: `risk--${tr.risk}` }, `${tr.risk} risk`),
                ` (${t.report.duct.riskMeaning[/** @type {'low'} */ (tr.risk)]}).`)];
            }))
        : h('p', {}, t.report.duct.noDims),
      h('p', { class: 'fine' }, t.report.duct.disclaimer),
      duct
        ? how(h('p', { class: 'fine' },
            `Airflow assumed at 400 CFM per nominal ton for the ${tonLabel(r.tons)} class; ` +
            'air speed = airflow ÷ trunk cross-section. Under 700 ft/min is comfortable for supply trunks; over 900 is likely noisy and restrictive.'))
        : null,
    ),
  );

  // ----- 6. questions -----
  container.append(
    section(6, t.sections.questions,
      h('p', {}, t.report.questionsIntro),
      h('ol', { class: 'qlist' }, ...t.contractorQuestions.map((q) =>
        h('li', {}, h('b', {}, q.q), h('small', {}, q.why)))),
    ),
  );

  // ----- 7. checklist -----
  container.append(
    section(7, t.sections.checklist,
      h('p', {}, t.report.checklistIntro),
      h('ul', { class: 'checklist' }, ...t.installChecklist.map((c) =>
        h('li', {}, h('div', {}, h('b', {}, c.item), h('small', { style: 'display:block' }, c.detail))))),
    ),
  );

  container.append(
    h('footer', { class: 'report-foot' },
      ...t.report.disclaimers.map((d) => h('p', {}, d)),
      h('p', {}, `Design temperature source: ${ctx.designTemp.sourceLabel}.`)),
  );
}
