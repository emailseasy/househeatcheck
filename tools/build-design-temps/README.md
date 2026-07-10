# build-design-temps — offline tool (never shipped in the app bundle)

Replaces the seed `app/src/data/designTemps.json` with reproducible,
hourly-derived 99% heating design temperatures (`methodVersion: 1`).
Method spec lives in `app/src/data/README.md` and is versioned — do not change
the method without bumping `methodVersion`.

## Usage

```
python build.py --cities cities.csv --raw-dir ./raw --out ../../src/data/designTemps.json
```

- `cities.csv`: `id,city,region,country,lat,lon,elevM,stationId,stationLat,stationLon,stationElevM`
  (one candidate station per city; add rows for alternates — the tool picks the
  nearest that passes completeness).
- `./raw/<stationId>/<year>.csv`: hourly observations for each station-year,
  columns `timestamp,temp_c`. Download them with `fetch_noaa_isd.py` /
  `fetch_eccc.py` (TODO below) or any means — the build only reads local files,
  so the data acquisition step is auditable separately.

## Status

- `build.py` — percentile/completeness/selection logic implemented.
- Fetchers are TODO: NOAA ISD (https://www.ncei.noaa.gov/data/global-hourly/)
  and ECCC hourly (https://climate.weather.gc.ca/ bulk CSV endpoint). Record the
  retrieval date and license note in `app/src/data/README.md` when run.
