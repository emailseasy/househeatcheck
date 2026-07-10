/** Step 4 — Non-HVAC baseload from the user's own mild days, with adjustment. */
import { h } from '../dom.js';

const num2 = (/** @type {number} */ x) => x.toFixed(2);

/**
 * @param {Record<string, any>} bl  {computed: baseload result, overrideKw: string|null}
 * @param {{onContinue: () => void, onBack: () => void}} actions
 */
export function renderBaseload(bl, actions) {
  const c = bl.computed;
  const head = h('div', { class: 'step-head' },
    h('p', { class: 'eyebrow' }, 'Step 4 of 5 · Everyday electricity'),
    h('h2', { id: 'step4-h', tabindex: '-1' }, 'Your non-heating baseline'),
    h('p', { class: 'lede' },
      'Lights, fridge, hot water, cooking — everything that isn’t heating. We subtract this from cold-day usage, so getting it roughly right matters: assuming too high understates your heating need, too low overstates it.'));

  if (!c || !c.ok) {
    return h('section', { class: 'card step-enter', 'aria-labelledby': 'step4-h' }, head,
      h('div', { class: 'notice notice--warn', role: 'alert' },
        `Your data has ${c ? c.nMildDays : 0} mild days (14–20 °C) — not enough to measure a baseline. ` +
        'The report will explain what to upload next instead of guessing a number.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn-quiet', onclick: actions.onBack }, 'Back'),
        h('button', { class: 'btn-primary', onclick: actions.onContinue }, 'Continue')));
  }

  const current = () => (bl.overrideKw !== null && bl.overrideKw !== '' ? Number(bl.overrideKw) : c.expectedKw);
  const readout = h('span', { class: 'stat-num' }, num2(current()), h('span', { class: 'unit' }, 'kW'));
  const lo = Math.max(0.05, c.lowKw - 0.25);
  const hi = c.highKw + 0.5;
  const slider = h('input', {
    type: 'range', id: 'bl-slider', min: String(lo), max: String(hi), step: '0.01', value: String(current()),
    'aria-label': 'Adjust baseline in kilowatts',
    oninput: (/** @type {Event} */ ev) => {
      bl.overrideKw = /** @type {HTMLInputElement} */ (ev.target).value;
      readout.replaceChildren(num2(current()), h('span', { class: 'unit' }, 'kW'));
    },
  });

  return h('section', { class: 'card step-enter', 'aria-labelledby': 'step4-h' }, head,
    h('div', { class: 'stat-row' },
      h('div', { class: 'stat' }, readout, h('span', { class: 'stat-label' }, 'baseline used in the report')),
      h('div', { class: 'stat' },
        h('span', { class: 'stat-num' }, `${num2(c.lowKw)}–${num2(c.highKw)}`, h('span', { class: 'unit' }, 'kW')),
        h('span', { class: 'stat-label' }, `middle half of your ${c.nMildDays} mild days (14–20 °C)`))),
    h('div', { class: 'field' },
      h('label', { for: 'bl-slider' }, 'Adjust if you know better',
        h('span', { class: 'hint' },
          'For example: an electric water heater that ran less in mild weather, a pool pump, or an EV that charged only some months. Otherwise leave it at the measured value.')),
      slider),
    h('button', { class: 'btn-link', onclick: () => {
      bl.overrideKw = null;
      slider.value = String(c.expectedKw);
      readout.replaceChildren(num2(current()), h('span', { class: 'unit' }, 'kW'));
    } }, 'Reset to measured value'),
    h('div', { class: 'actions' },
      h('button', { class: 'btn-quiet', onclick: actions.onBack }, 'Back'),
      h('button', { class: 'btn-primary', onclick: actions.onContinue }, 'See the report')),
  );
}
