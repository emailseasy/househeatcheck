# HeatCheck

A consumer web app that estimates a home's heat-pump size from the homeowner's
own electricity data. Built for all-electric homes (electric furnace,
baseboards, boiler) in North America, per `../App_Requirements.md` and
`../PRD.md`.

**Zero dependencies. No build step. No server.** Everything — CSV parsing,
weather handling, regression, the report — runs in the browser; user data
never leaves the device.

## Run it

Any static file server works. From the **repo root** (so the dev harness can
reach the reference data):

```
python -m http.server 8080
# then open http://localhost:8080/app/
```

Or from `app/`: `npm run serve`. Requires a current evergreen browser
(JSON import attributes are used — Chrome/Edge 123+, Safari 17.2+, Firefox 138+).

## Test it

```
npm test        # Node >= 20; runs node --test (no packages installed)
```

- `tests/golden.test.js` — the credibility core: runs the full pipeline on the
  reference dataset (`../hourly/hour_*.csv`, 24 months of Hydro-Québec hourly
  exports) and asserts the measured truth from the validated analysis: 17,496
  unique hours, 22 invalid readings, 725 analysis days, slope 240–270 W/°C,
  design load layers at −25 °C, peak values, tier Strong, 15 kW backup.
- Other test files cover the CSV dialect, DST rules, quality tiers (boundary
  cases), rolling-window continuity, sizing rules, the design-temp lookup
  guards, and the wizard's data pipeline.

## Structure

```
index.html + styles.css      app shell, tokens, print stylesheet
src/engine/                  pure JS, no DOM — same files run in browser and Node
src/data/                    design temperatures (SEED, labeled approximation),
                             ZIP3/FSA prefix maps, lookup with refuse-and-pick
                             guards; provenance in src/data/README.md
src/content/report.js        every user-facing string (future French lives here)
src/ui/                      wizard steps, pipeline, report view, SVG charts
tools/build-design-temps/    offline tool to replace the seed design temps with
                             reproducible hourly-derived values (methodVersion 1)
tests/                       node --test suite incl. the golden test
dev-report.html              dev harness: renders the report from the reference
                             fixture without walking the wizard (serve repo root;
                             append #open to expand all "How we calculated this")
```

## Honest-numbers rules baked in

- Analysis days = exactly 24 valid, gap-free hourly readings; partial and DST
  days stay visible in the quality report but never enter the math.
- Rolling peaks never span a missing or invalid hour.
- The capacity range comes from an explicit uncertainty formula (baseline band ×
  per-winter fits ± 2 SE, widened by data-quality tier), never back-fitted.
- Raw whole-house peaks are context only — backup heat is sized from the load,
  with Emergency-Heat capacity clearly separated from (non-computable)
  supplemental heat.
- Homes already heated by a heat pump get an explanation, never a number.
- Design temperatures are labeled with their provenance; unknown ZIP/postal
  codes force the guided city picker instead of guessing.

## Type checking

JSDoc + `jsconfig.json` provide editor-time checking only; correctness is
enforced by the test suite. Optional ad-hoc check: `npx tsc --noEmit`.
