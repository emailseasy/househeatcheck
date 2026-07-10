/** Step 1 — About your home (§6 required + optional inputs, heating-type gate). */
import { h } from '../dom.js';
import { gate } from '../../content/report.js';

export const HEATING_TYPES = [
  ['', 'Choose one…'],
  ['electric_furnace', 'Electric furnace (forced air)'],
  ['baseboard', 'Electric baseboards'],
  ['electric_boiler', 'Electric boiler'],
  ['heat_pump', 'A heat pump is already the main heat'],
  ['non_electric', 'Gas, oil, propane, or something else'],
];

/**
 * @param {Record<string, any>} home  Mutable home-info state.
 * @param {{onContinue: () => void}} actions
 */
export function renderHome(home, actions) {
  /** @param {string} id @param {string} lab @param {Node} control @param {string} [hint] */
  const field = (id, lab, control, hint) => {
    control.id = id;
    return h('div', { class: 'field' },
      h('label', { for: id }, lab, hint ? h('span', { class: 'hint' }, hint) : null),
      control,
      h('span', { class: 'error', id: `${id}-err`, role: 'alert' }));
  };
  /** @param {string} id @param {string} msg */
  const setErr = (id, msg) => {
    const e = root.querySelector(`#${id}-err`);
    const c = root.querySelector(`#${id}`);
    if (e) e.textContent = msg;
    if (c) c.setAttribute('aria-invalid', msg ? 'true' : 'false');
  };

  /** @param {keyof typeof home} key */
  const bind = (key) => (/** @type {Event} */ ev) => {
    home[key] = /** @type {HTMLInputElement} */ (ev.target).value;
  };
  /** @param {string} key */
  const bindOpt = (key) => (/** @type {Event} */ ev) => {
    home.optional[key] = /** @type {HTMLInputElement} */ (ev.target).value;
  };

  const acRadios = h('fieldset', {},
    h('legend', {}, 'Does the home have central air conditioning?'),
    ...[['yes', 'Yes'], ['no', 'No']].map(([v, lab]) =>
      h('div', { class: 'choice' },
        h('input', { type: 'radio', name: 'hasac', id: `hasac-${v}`, value: v, checked: home.hasAC === v ? '' : null, onchange: () => { home.hasAC = v; rerenderSummer(); } }),
        h('label', { for: `hasac-${v}` }, lab))));

  const summerWrap = h('div', {});
  const rerenderSummer = () => {
    summerWrap.replaceChildren();
    if (home.hasAC === 'yes') {
      summerWrap.append(field('summer-set', 'Summer indoor setpoint (°C)',
        h('input', { type: 'number', step: '0.5', min: '15', max: '30', value: home.summerSetC ?? '', onchange: bind('summerSetC') })));
    }
  };

  const optional = h('details', {},
    h('summary', {}, 'Optional details (better duct and cooling checks)'),
    h('div', { class: 'grid-2', style: 'margin-top:0.9rem' },
      field('year', 'Construction year', h('input', { type: 'number', min: '1800', max: '2026', value: home.optional.year ?? '', onchange: bindOpt('year') })),
      field('floors', 'Number of floors', h('input', { type: 'number', min: '1', max: '4', value: home.optional.floors ?? '', onchange: bindOpt('floors') })),
      field('basement', 'Basement', (() => {
        const s = h('select', { onchange: bindOpt('basement') },
          ...[['', 'Choose…'], ['none', 'None / slab'], ['crawl', 'Crawl space'], ['unfinished', 'Unfinished'], ['finished', 'Finished']].map(([v, lab]) => h('option', { value: v, selected: home.optional.basement === v ? '' : null }, lab)));
        return s;
      })()),
      field('oldac', 'Existing AC size (tons)', h('input', { type: 'number', step: '0.5', min: '1', max: '6', value: home.optional.oldAcTons ?? '', onchange: bindOpt('oldAcTons') })),
      field('backup', 'Existing electric backup heat (kW)', h('input', { type: 'number', step: '1', min: '0', max: '40', value: home.optional.backupKw ?? '', onchange: bindOpt('backupKw') })),
      field('setback', 'Night thermostat setback?', (() => {
        const s = h('select', { onchange: bindOpt('setback') },
          ...[['', 'Choose…'], ['yes', 'Yes'], ['no', 'No']].map(([v, lab]) => h('option', { value: v, selected: home.optional.setback === v ? '' : null }, lab)));
        return s;
      })()),
      field('supw', 'Supply trunk width × height (inches)', h('div', { style: 'display:flex;gap:0.5rem' },
        h('input', { type: 'number', 'aria-label': 'Supply trunk width in inches', min: '4', max: '60', value: home.optional.supplyWIn ?? '', onchange: bindOpt('supplyWIn') }),
        h('input', { type: 'number', 'aria-label': 'Supply trunk height in inches', min: '4', max: '60', value: home.optional.supplyHIn ?? '', onchange: bindOpt('supplyHIn') }))),
      field('retw', 'Return trunk width × height (inches)', h('div', { style: 'display:flex;gap:0.5rem' },
        h('input', { type: 'number', 'aria-label': 'Return trunk width in inches', min: '4', max: '60', value: home.optional.returnWIn ?? '', onchange: bindOpt('returnWIn') }),
        h('input', { type: 'number', 'aria-label': 'Return trunk height in inches', min: '4', max: '60', value: home.optional.returnHIn ?? '', onchange: bindOpt('returnHIn') }))),
      field('filter', 'Filter size', h('input', { type: 'text', placeholder: 'e.g. 16×25×1', value: home.optional.filter ?? '', onchange: bindOpt('filter') })),
      field('registers', 'Supply / return registers (counts)', h('input', { type: 'text', placeholder: 'e.g. 12 / 3', value: home.optional.registers ?? '', onchange: bindOpt('registers') })),
    ));

  const gateWrap = h('div', {});
  const renderGate = (/** @type {'heat_pump'|'non_electric'} */ kind) => {
    gateWrap.replaceChildren();
    if (kind === 'heat_pump') {
      gateWrap.append(h('div', { class: 'notice notice--stop', role: 'alert' },
        h('b', {}, gate.title), ...gate.body.map((p) => h('p', { style: 'margin-top:0.5rem' }, p))));
    } else {
      gateWrap.append(h('div', { class: 'notice notice--stop', role: 'alert' },
        h('b', {}, 'HeatCheck v1 sizes all-electric homes only'),
        h('p', { style: 'margin-top:0.5rem' },
          'With gas, oil or propane heat, electricity use does not measure your heating, so this method cannot estimate your load. A contractor can size from fuel bills or a Manual J calculation instead.')));
    }
  };

  const root = h('section', { class: 'card step-enter', 'aria-labelledby': 'step1-h' },
    h('div', { class: 'step-head' },
      h('p', { class: 'eyebrow' }, 'Step 1 of 5 · Your home'),
      h('h2', { id: 'step1-h', tabindex: '-1' }, 'Tell us about your home'),
      h('p', { class: 'lede' }, 'Seven quick facts. Your answers and your data stay in this browser — nothing is uploaded anywhere.')),
    field('loc', 'ZIP or postal code', h('input', { type: 'text', autocomplete: 'postal-code', value: home.location ?? '', onchange: bind('location') }),
      'You can paste a full address — we only read the code, and never look up the address.'),
    h('div', { class: 'grid-2' },
      field('size', 'Home size', h('input', { type: 'number', min: '200', max: '20000', value: home.size ?? '', onchange: bind('size') })),
      field('sizeunit', 'Size unit', (() => {
        const s = h('select', { onchange: bind('sizeUnit') },
          h('option', { value: 'sqft', selected: home.sizeUnit !== 'm2' ? '' : null }, 'square feet'),
          h('option', { value: 'm2', selected: home.sizeUnit === 'm2' ? '' : null }, 'square meters'));
        return s;
      })())),
    field('httype', 'How is the home heated today?', (() => {
      const s = h('select', { onchange: (/** @type {Event} */ ev) => {
        home.heatingType = /** @type {HTMLSelectElement} */ (ev.target).value;
        gateWrap.replaceChildren();
        if (home.heatingType === 'heat_pump' || home.heatingType === 'non_electric') renderGate(home.heatingType);
      } }, ...HEATING_TYPES.map(([v, lab]) => h('option', { value: v, selected: home.heatingType === v ? '' : null }, lab)));
      return s;
    })(), 'Electric resistance heat is what makes this analysis possible.'),
    acRadios,
    h('div', { class: 'grid-2' },
      field('winter-set', 'Winter indoor setpoint (°C)',
        h('input', { type: 'number', step: '0.5', min: '10', max: '26', value: home.winterSetC ?? '', onchange: bind('winterSetC') })),
      summerWrap),
    optional,
    gateWrap,
    h('div', { class: 'actions' },
      h('span', {}),
      h('button', { class: 'btn-primary', onclick: () => {
        let ok = true;
        const need = (/** @type {string} */ id, /** @type {boolean} */ cond, /** @type {string} */ msg) => {
          setErr(id, cond ? '' : msg);
          ok = ok && cond;
        };
        need('loc', !!(home.location ?? '').trim(), 'Enter your ZIP or postal code.');
        need('size', Number(home.size) > 0, 'Enter your home size.');
        need('httype', !!home.heatingType, 'Choose your current heating.');
        need('winter-set', home.winterSetC !== undefined && home.winterSetC !== '', 'Enter your winter setpoint.');
        if (home.hasAC === undefined) {
          ok = false;
          acRadios.append(h('span', { class: 'error', role: 'alert' }, 'Choose yes or no.'));
        }
        if (home.hasAC === 'yes') need('summer-set', home.summerSetC !== undefined && home.summerSetC !== '', 'Enter your summer setpoint.');
        if (home.heatingType === 'heat_pump' || home.heatingType === 'non_electric') {
          renderGate(home.heatingType);
          return; // hard gate: no numbers for these homes
        }
        if (ok) actions.onContinue();
      } }, 'Continue')),
  );
  rerenderSummer();
  return root;
}
