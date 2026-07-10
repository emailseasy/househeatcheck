/** Step 3 — Design temperature: auto lookup with guards, forced guided picker
 * on any miss, expert override tucked away (§8, §15.11). */
import { h } from '../dom.js';
import { allCities, lookupDesignTemp } from '../../data/lookup.js';

const MINUS = '−';
/** @param {number} tC */
const fmtC = (tC) => `${String(Math.round(tC)).replace('-', MINUS)} °C`;

/**
 * @param {Record<string, any>} design  Mutable design-temp state {location, city, override, source}.
 * @param {{onContinue: () => void, onBack: () => void}} actions
 */
export function renderDesignTemp(design, actions) {
  // Resolve once per render from the step-1 location text.
  if (!design.city && !design.attempted) {
    design.attempted = true;
    const r = lookupDesignTemp(design.location ?? '');
    if (r.status === 'ok') {
      design.city = r.city;
      design.autoMatched = true;
    } else {
      design.lookupStatus = r.status;
    }
  }

  const cities = allCities();
  const picked = h('div', {});
  const err = h('span', { class: 'error', role: 'alert' });

  const showPicked = () => {
    picked.replaceChildren();
    const c = design.city;
    if (design.override !== null && design.override !== undefined && design.override !== '') {
      picked.append(h('div', { class: 'notice notice--warn' },
        'Using your manual design temperature: ', h('b', { class: 'num' }, fmtC(Number(design.override))),
        ' — the report will mark it as user-supplied.'));
      return;
    }
    if (!c) return;
    picked.append(h('div', { class: 'notice' },
      h('b', {}, `${c.city}, ${c.region}`), ' — design temperature ',
      h('b', { class: 'num' }, fmtC(c.designTempC)),
      h('p', { class: 'fine', style: 'margin:0.4rem 0 0' },
        `${c.definition}. The report includes a sensitivity table at −20/−25/−30/−35 °C, so a nearby value does not change your conclusions.`)));
  };

  const pickerWrap = h('div', {});
  const renderPicker = () => {
    pickerWrap.replaceChildren();
    const countrySel = h('select', { id: 'pick-country' },
      h('option', { value: '' }, 'Choose…'),
      h('option', { value: 'CA' }, 'Canada'),
      h('option', { value: 'US' }, 'United States'));
    const regionSel = h('select', { id: 'pick-region', disabled: '' }, h('option', {}, 'Choose country first'));
    const citySel = h('select', { id: 'pick-city', disabled: '' }, h('option', {}, 'Choose region first'));
    countrySel.addEventListener('change', () => {
      const regions = [...new Set(cities.filter((c) => c.country === countrySel.value).map((c) => c.region))];
      regionSel.replaceChildren(h('option', { value: '' }, 'Choose…'), ...regions.map((r) => h('option', { value: r }, r)));
      regionSel.disabled = false;
      citySel.replaceChildren(h('option', {}, 'Choose region first'));
      citySel.disabled = true;
    });
    regionSel.addEventListener('change', () => {
      const list = cities.filter((c) => c.country === countrySel.value && c.region === regionSel.value);
      citySel.replaceChildren(h('option', { value: '' }, 'Choose…'),
        ...list.map((c) => h('option', { value: c.id }, `${c.city} (${fmtC(c.designTempC)})`)));
      citySel.disabled = false;
    });
    citySel.addEventListener('change', () => {
      design.city = cities.find((c) => c.id === citySel.value) ?? null;
      design.autoMatched = false;
      err.textContent = '';
      showPicked();
    });
    pickerWrap.append(
      h('div', { class: 'grid-2' },
        h('div', { class: 'field' }, h('label', { for: 'pick-country' }, 'Country'), countrySel),
        h('div', { class: 'field' }, h('label', { for: 'pick-region' }, 'Province / state'), regionSel)),
      h('div', { class: 'field' }, h('label', { for: 'pick-city' }, 'Nearest city with similar winters'), citySel));
  };

  const statusNote = () => {
    if (design.city && design.autoMatched) {
      return h('p', { class: 'fine' }, `Matched from your code “${(design.location ?? '').trim()}”. Not your area? Pick the nearest city below.`);
    }
    if (design.lookupStatus === 'no-match' || design.lookupStatus === 'guarded') {
      return h('div', { class: 'notice notice--warn' },
        'We don’t have a confident match for your code, so please choose the nearest city with winters like yours — this keeps the estimate honest instead of guessing.');
    }
    if (design.lookupStatus === 'no-code') {
      return h('div', { class: 'notice notice--warn' }, 'No ZIP or postal code was found in your location entry — choose the nearest city below.');
    }
    return null;
  };

  const root = h('section', { class: 'card step-enter', 'aria-labelledby': 'step3-h' },
    h('div', { class: 'step-head' },
      h('p', { class: 'eyebrow' }, 'Step 3 of 5 · Design temperature'),
      h('h2', { id: 'step3-h', tabindex: '-1' }, 'The coldest weather you size for'),
      h('p', { class: 'lede' },
        'The “design temperature” is the near-coldest outdoor temperature for your area (colder happens a few hours a year). Your heating need is calculated at this temperature.')),
    statusNote(),
    picked,
    h('h3', { style: 'margin-top:1rem' }, design.city && design.autoMatched ? 'Choose a different city' : 'Choose your nearest city'),
    pickerWrap,
    h('details', { style: 'margin-top:0.75rem' },
      h('summary', {}, 'Expert: enter a design temperature manually'),
      h('div', { class: 'field', style: 'margin-top:0.75rem' },
        h('label', { for: 'override' }, 'Design temperature (°C)',
          h('span', { class: 'hint' }, 'Only if you know your local 99% heating design value. This overrides the city choice.')),
        h('input', { type: 'number', id: 'override', min: '-60', max: '10', step: '1', value: design.override ?? '', onchange: (/** @type {Event} */ ev) => {
          design.override = /** @type {HTMLInputElement} */ (ev.target).value;
          showPicked();
        } }))),
    err,
    h('div', { class: 'actions' },
      h('button', { class: 'btn-quiet', onclick: actions.onBack }, 'Back'),
      h('button', { class: 'btn-primary', onclick: () => {
        const hasOverride = design.override !== null && design.override !== undefined && design.override !== '';
        if (!design.city && !hasOverride) {
          err.textContent = 'Choose a city (or enter an expert value) before continuing.';
          return;
        }
        actions.onContinue();
      } }, 'Continue')),
  );
  renderPicker();
  showPicked();
  return root;
}
