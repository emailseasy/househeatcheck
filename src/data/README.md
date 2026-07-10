# Design-temperature data — provenance and maintenance

## What lives here

- `designTemps.json` — city records with 99% heating design temperatures. **Currently the SEED SET, `methodVersion: 0`**: hand-curated approximations (original compilation; no ASHRAE/ACCA/NBC table was copied). Every value is labeled in-app as an approximation and the report always shows the −20/−25/−30/−35 °C sensitivity table.
- `fsa.json` / `zip3.json` — postal-FSA and ZIP3 prefix → city maps. Only prefixes confidently within the matching guards (below) are listed; any other code falls through to the guided city picker by design.
- `lookup.js` — resolution + guards. No geocoding: pasted addresses only have their ZIP/postal code extracted.

## Matching guards (runtime)

Auto-match is refused — forcing the guided picker — when a prefix centroid is
**> 80 km** from the mapped city or differs **> 300 m** in elevation
(`MAX_MATCH_KM`, `MAX_ELEV_DIFF_M` in `lookup.js`). Seed prefix entries are
curated to sit inside these limits; entries that carry their own
`{lat, lon, elevM}` are checked at runtime.

## Replacing the seed (methodVersion 1)

Run `app/tools/build-design-temps/` (see its README). Method, fixed by
`methodVersion: 1`:

1. **Sources (hourly only — 99% design conditions are defined on hourly dry-bulb
   frequency; daily data is never used):**
   - US: NOAA ISD / LCD hourly observations (public domain).
   - Canada: ECCC hourly climate data (Open Government Licence – Canada; attribution required).
2. **Period:** the 20 most recent complete calendar years at build time,
   recorded per record as `periodStart` / `periodEnd`.
3. **Station selection per city:** nearest station with elevation within 300 m
   and ≥ 90% hourly completeness in ≥ 15 qualifying years (years < 90% complete
   are dropped); otherwise the next-nearest station.
4. **Value:** 1st percentile of all valid hourly dry-bulb observations pooled
   across qualifying years (the temperature exceeded 99% of hours). Missing
   hours are simply absent — no imputation.
5. Each record gains `stationId`, `periodStart`, `periodEnd`, `source`,
   `sourceVersion`, and `methodVersion: 1`, making every value auditable and
   reproducible.

## Licensing gate

Before bundling any third-party-derived values, record the license text and
redistribution terms here. Current status:

| Source | License | Redistributable in a public static site? |
|---|---|---|
| Seed approximations (methodVersion 0) | original work | yes (labeled approximation) |
| NOAA ISD/LCD-derived values | US public domain | yes |
| ECCC hourly-derived values | OGL-Canada | yes, with attribution ("Contains information licensed under the Open Government Licence – Canada") |
| ASHRAE / ACCA / NBC design tables | copyrighted | **no — never bundle verbatim** |

## Spot checks

- Gatineau, QC ≈ −25 °C (reference project value) — asserted in `tests/lookup.test.js`.
