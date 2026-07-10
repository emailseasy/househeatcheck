/** Step 2 — Upload electricity data: multi-file, format sniffing, generic-file
 * confirmations (zone + units), weather CSV when temperature is missing, and
 * the §9 data-quality summary. */
import { h } from '../dom.js';

export const ZONES = [
  ['', 'Choose a time zone…'],
  ['America/St_Johns', 'Newfoundland (St. John’s)'],
  ['America/Halifax', 'Atlantic (Halifax, Moncton)'],
  ['America/Toronto', 'Eastern (Toronto, Ottawa, Montréal, New York)'],
  ['America/Winnipeg', 'Central (Winnipeg, Chicago)'],
  ['America/Regina', 'Saskatchewan (no DST)'],
  ['America/Edmonton', 'Mountain (Edmonton, Calgary, Denver)'],
  ['America/Phoenix', 'Arizona (no DST)'],
  ['America/Vancouver', 'Pacific (Vancouver, Seattle, Los Angeles)'],
  ['America/Anchorage', 'Alaska'],
];

const FORMAT_LABEL = {
  'hq-hourly': 'Hydro-Québec hourly',
  'generic-hourly': 'Hourly CSV',
  'generic-daily': 'Daily CSV',
  weather: 'Weather CSV',
  unknown: 'Not recognized',
};

/**
 * @param {Record<string, any>} data  Mutable data-step state (files, confirms, summary).
 * @param {{onFiles: (files: FileList) => Promise<void>, onWeather: (f: File) => Promise<void>,
 *          onConfirmChange: () => Promise<void>, onRemoveFile: (name: string) => void,
 *          onContinue: () => void, onBack: () => void}} actions
 */
export function renderUpload(data, actions) {
  const busy = h('p', { class: 'fine', 'aria-live': 'polite' });

  const fileRows = () =>
    h('ul', { class: 'file-list' },
      ...data.files.map((/** @type {any} */ f) =>
        h('li', {},
          h('span', { class: 'fname', title: f.name }, f.name),
          h('span', { class: `chip${f.format === 'unknown' ? ' tier tier--insufficient' : ''}` },
            FORMAT_LABEL[/** @type {'hq-hourly'} */ (f.format)] ?? f.format),
          f.error ? h('span', { class: 'error' }, f.error) : null,
          h('button', { class: 'btn-link', 'aria-label': `Remove ${f.name}`, onclick: () => actions.onRemoveFile(f.name) }, 'Remove'))),
      ...(data.weatherFile
        ? [h('li', {}, h('span', { class: 'fname', title: data.weatherFile }, data.weatherFile), h('span', { class: 'chip' }, 'Weather CSV'))]
        : []));

  const confirms = () => {
    const kids = [];
    if (data.needsZone) {
      kids.push(h('div', { class: 'field' },
        h('label', { for: 'zone' }, 'Time zone of the timestamps',
          h('span', { class: 'hint' }, 'Needed to handle daylight-saving time correctly in generic exports.')),
        h('select', { id: 'zone', onchange: async (/** @type {Event} */ ev) => { data.zone = /** @type {HTMLSelectElement} */ (ev.target).value || null; await actions.onConfirmChange(); } },
          ...ZONES.map(([v, lab]) => h('option', { value: v, selected: data.zone === v ? '' : null }, lab)))));
    }
    if (data.needsUnits) {
      kids.push(h('div', { class: 'field' },
        h('label', { for: 'units' }, 'Units of the consumption column'),
        h('select', { id: 'units', onchange: async (/** @type {Event} */ ev) => { data.units = /** @type {HTMLSelectElement} */ (ev.target).value; await actions.onConfirmChange(); } },
          h('option', { value: 'kwh', selected: data.units !== 'wh' ? '' : null }, 'kWh (typical)'),
          h('option', { value: 'wh', selected: data.units === 'wh' ? '' : null }, 'Wh — divide by 1000'))));
    }
    if (data.needsWeather) {
      kids.push(h('div', { class: 'field' },
        h('label', { for: 'weather' }, 'Daily weather CSV',
          h('span', { class: 'hint' }, 'Your usage file has no outdoor temperature. Upload a daily CSV with “date” and mean temperature (°C) columns — e.g. an Environment Canada or NOAA daily export.')),
        h('input', { type: 'file', id: 'weather', accept: '.csv,text/csv', onchange: async (/** @type {Event} */ ev) => {
          const f = /** @type {HTMLInputElement} */ (ev.target).files?.[0];
          if (f) await actions.onWeather(f);
        } })));
    }
    return kids.length ? h('fieldset', {}, h('legend', {}, 'Confirm how to read your files'), ...kids) : null;
  };

  const quality = () => {
    const q = data.summary;
    if (!q) return null;
    const rows = [
      ['Date range', `${q.range}`],
      ['Hours of data', `${q.uniqueHours.toLocaleString('en-CA')}${q.invalidKwh ? ` (${q.invalidKwh} blank readings excluded)` : ''}`],
      ['Missing hours', `${q.missingHours}${q.dstSkippedHours ? ` (+${q.dstSkippedHours} DST artifacts, expected)` : ''}`],
      ['Duplicates removed / conflicts', `${q.duplicatesDropped} / ${q.conflicts}`],
      ['Full days used for analysis', `${q.daysAnalysis} of ${q.daysTotal}${q.partialCount ? ` (${q.partialCount} partial days set aside)` : ''}`],
      ['Coldest day (mean)', q.coldest],
      ['Days at or below 0 °C', String(q.coldDays)],
    ];
    return h('div', {},
      h('h3', { style: 'margin-top:1.25rem' }, 'Data quality'),
      h('table', { class: 'kv' }, h('tbody', {}, ...rows.map(([k, v]) => h('tr', {}, h('th', {}, k), h('td', {}, v))))),
      q.tier
        ? h('p', {}, 'Quality tier: ', h('span', { class: `chip tier tier--${q.tier}` }, q.tierLabel),
            q.tierProvisional ? h('span', { class: 'fine' }, ' provisional — confirmed after the design-temperature step') : null)
        : null,
      q.wrongUnits
        ? h('div', { class: 'notice notice--warn', role: 'alert' },
            'Daily totals look implausibly large for a home — double-check the units selection above.')
        : null);
  };

  return h('section', { class: 'card step-enter', 'aria-labelledby': 'step2-h' },
    h('div', { class: 'step-head' },
      h('p', { class: 'eyebrow' }, 'Step 2 of 5 · Your data'),
      h('h2', { id: 'step2-h', tabindex: '-1' }, 'Upload your electricity data'),
      h('p', { class: 'lede' },
        'Hourly CSV exports from your utility work best (Hydro-Québec exports are detected automatically). Several files are fine — overlaps are removed. Files are read locally and never leave your device.')),
    h('div', { class: 'field' },
      h('label', { for: 'files' }, data.files.length ? 'Add more CSV files' : 'Electricity CSV files',
        h('span', { class: 'hint' }, 'You can select several at once (Ctrl/Shift-click) or add them one at a time — they accumulate below.')),
      h('input', { type: 'file', id: 'files', multiple: '', accept: '.csv,text/csv', onchange: async (/** @type {Event} */ ev) => {
        const input = /** @type {HTMLInputElement} */ (ev.target);
        if (input.files && input.files.length) {
          busy.textContent = 'Reading files…';
          await actions.onFiles(input.files);
          input.value = ''; // allow re-selecting the same file later
          busy.textContent = '';
        }
      } })),
    busy,
    data.files.length ? fileRows() : null,
    data.error ? h('div', { class: 'notice notice--stop', role: 'alert' }, data.error) : null,
    confirms(),
    quality(),
    h('div', { class: 'actions' },
      h('button', { class: 'btn-quiet', onclick: actions.onBack }, 'Back'),
      h('button', { class: 'btn-primary', disabled: data.ready ? null : '', onclick: () => data.ready && actions.onContinue() }, 'Continue')),
  );
}
