/**
 * Wizard orchestrator: state, step transitions, rendering. The data pipeline
 * itself lives in pipeline.js (DOM-free, covered by Node tests). All work
 * happens in the browser; nothing is uploaded.
 */
import { joinDailyWeather } from '../engine/parse.js';
import { analyze } from '../engine/analyze.js';
import { h } from './dom.js';
import { renderReport } from './reportView.js';
import { renderHome } from './steps/home.js';
import { renderUpload } from './steps/upload.js';
import { renderDesignTemp } from './steps/designTemp.js';
import { renderBaseload } from './steps/baseload.js';
import { emptyData, ingestFiles, ingestWeather, process, buildSummary, removeFile } from './pipeline.js';
import { insufficient as tIns, tierLabels } from '../content/report.js';

const STEPS = ['Your home', 'Your data', 'Design temperature', 'Baseline', 'Report'];

const state = {
  step: 1,
  home: /** @type {Record<string, any>} */ ({ sizeUnit: 'sqft', hasAC: undefined, optional: {} }),
  data: emptyData(),
  design: /** @type {Record<string, any>} */ ({ location: '', city: null, override: null, attempted: false }),
  baseload: /** @type {Record<string, any>} */ ({ computed: null, overrideKw: null }),
  tempUnit: /** @type {'C'|'F'} */ ('C'),
};

const railEl = /** @type {HTMLElement} */ (document.getElementById('rail'));
const mount = /** @type {HTMLElement} */ (document.getElementById('step-root'));

/** Resolved design temperature (°C) + provenance, or null before step 3 is done. */
function resolvedDesign() {
  const d = state.design;
  if (d.override !== null && d.override !== undefined && d.override !== '') {
    return { valueC: Number(d.override), sourceLabel: 'entered manually (expert override)', approx: true };
  }
  if (d.city) {
    const approx = d.city.methodVersion === 0;
    return {
      valueC: d.city.designTempC,
      sourceLabel: `${d.city.city}, ${d.city.region}${approx ? ' (seed approximation)' : ''}`,
      approx,
    };
  }
  return null;
}

function reprocess() {
  process(state.data);
  if (state.data.ready) {
    state.baseload.computed = buildSummary(state.data, resolvedDesign());
  }
}

async function onFiles(/** @type {FileList} */ fileList) {
  const entries = [];
  for (const file of fileList) {
    entries.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  }
  ingestFiles(state.data, entries);
  reprocess();
  render();
}

async function onWeather(/** @type {File} */ file) {
  try {
    ingestWeather(state.data, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    state.data.error = '';
  } catch (e) {
    state.data.error = /** @type {Error} */ (e).message;
  }
  reprocess();
  render();
}

function analyzeNow() {
  const D = state.data;
  const design = /** @type {NonNullable<ReturnType<typeof resolvedDesign>>} */ (resolvedDesign());
  const o = state.home.optional;
  const dims = ['supplyWIn', 'supplyHIn', 'returnWIn', 'returnHIn'].some((k) => Number(o[k]) > 0)
    ? {
        supplyWIn: Number(o.supplyWIn) || null,
        supplyHIn: Number(o.supplyHIn) || null,
        returnWIn: Number(o.returnWIn) || null,
        returnHIn: Number(o.returnHIn) || null,
      }
    : null;
  const overrideKw = state.baseload.overrideKw;
  return analyze({
    kind: D.kind,
    intervals: D.merged ? D.merged.intervals : undefined,
    mergeMeta: D.merged ? D.merged.meta : null,
    dailyRows: D.kind === 'daily' ? joinDailyWeather(D.dailyRows, D.weather ?? new Map()).days : undefined,
    zone: D.needsZone ? D.zone : null,
    designTempC: design.valueC,
    heatingType: state.home.heatingType,
    hasAC: state.home.hasAC === 'yes',
    baseloadOverrideKwhDay: overrideKw !== null && overrideKw !== '' ? Number(overrideKw) * 24 : null,
    weatherByDate: D.weather ?? null,
    duct: dims,
  });
}

function renderReportStep() {
  const design = resolvedDesign();
  const result = analyzeNow();
  const wrap = h('div', { class: 'step-enter' });
  wrap.append(h('div', { class: 'actions no-print', style: 'margin:0 0 1rem' },
    h('button', { class: 'btn-quiet', onclick: () => go(4) }, 'Back'),
    h('span', {})));

  if ('gated' in result) {
    // Step 1 already gates heat-pump homes; this is a safety net.
    wrap.append(h('section', { class: 'card' }, h('h2', { tabindex: '-1' }, 'We can’t size this home from usage data'),
      h('p', {}, 'The declared heating type means electricity use does not measure delivered heat.')));
    return wrap;
  }
  if (result.insufficient) {
    const reasons = [...result.tierReasons];
    if (result.baseload && !result.baseload.ok) reasons.push('no-baseload');
    wrap.append(h('section', { class: 'card', 'aria-labelledby': 'ins-h' },
      h('p', { class: 'eyebrow' }, 'Step 5 of 5 · Report'),
      h('h2', { id: 'ins-h', tabindex: '-1' }, tIns.title),
      h('p', { class: 'lede' }, tIns.intro),
      h('ul', { class: 'plain' },
        ...reasons
          .map((r) => tIns.reasons[/** @type {keyof typeof tIns.reasons} */ (r)])
          .filter(Boolean)
          .map((txt) => h('li', {}, txt))),
      h('p', { class: 'fine' }, `Data range read: ${state.data.summary ? state.data.summary.range : '—'} · quality tier: ${tierLabels[result.tier]}.`)));
    return wrap;
  }
  const host = h('div', {});
  wrap.append(host);
  renderReport(host, {
    result,
    designTemp: /** @type {NonNullable<typeof design>} */ (design),
    tempUnit: state.tempUnit,
    onTempUnit: (u) => {
      state.tempUnit = u;
      render();
    },
  });
  return wrap;
}

/** @param {number} n */
function go(n) {
  state.step = n;
  render();
}

function renderRail() {
  railEl.replaceChildren(
    ...STEPS.map((label, i) => {
      const n = i + 1;
      const cls = n === state.step ? 'is-current' : n < state.step ? 'is-done' : '';
      const inner = n < state.step
        ? h('button', { class: 'btn-link', style: 'padding:0;font-size:inherit;color:inherit', onclick: () => go(n) }, h('span', {}, label))
        : h('span', {}, label);
      return h('li', { class: cls, 'aria-current': n === state.step ? 'step' : null },
        h('span', { class: 'rail-index' }, String(n)), inner);
    }),
  );
}

let firstRender = true;

function render() {
  renderRail();
  document.querySelector('.shell')?.classList.toggle('shell--report', state.step === 5);
  let el;
  switch (state.step) {
    case 1:
      el = renderHome(state.home, { onContinue: () => {
        state.design.location = state.home.location;
        state.design.attempted = false;
        go(2);
      } });
      break;
    case 2:
      el = renderUpload(state.data, {
        onFiles,
        onWeather,
        onConfirmChange: async () => { reprocess(); render(); },
        onRemoveFile: (name) => {
          removeFile(state.data, name);
          reprocess();
          render();
        },
        onContinue: () => go(3),
        onBack: () => go(1),
      });
      break;
    case 3:
      el = renderDesignTemp(state.design, {
        onContinue: () => {
          if (state.data.ready) reprocess(); // tier no longer provisional
          go(4);
        },
        onBack: () => go(2),
      });
      break;
    case 4:
      el = renderBaseload(state.baseload, { onContinue: () => go(5), onBack: () => go(3) });
      break;
    default:
      el = renderReportStep();
  }
  mount.replaceChildren(el);
  if (!firstRender) {
    const heading = /** @type {HTMLElement|null} */ (mount.querySelector('[tabindex="-1"]'));
    if (heading) heading.focus({ preventScroll: false });
  }
  firstRender = false;
}

render();
