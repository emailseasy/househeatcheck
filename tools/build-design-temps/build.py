"""Build designTemps.json (methodVersion 1) from local hourly observations.

Method (fixed; see app/src/data/README.md):
- Period: the 20 most recent complete calendar years available in raw data.
- Station qualifies with >=90% hourly completeness in >=15 of those years
  (years <90% complete are dropped entirely).
- Design temp = 1st percentile of all valid hourly dry-bulb observations
  pooled across qualifying years. No imputation.

Raw layout: raw/<stationId>/<year>.csv with columns: timestamp,temp_c
"""
import argparse
import glob
import json
import os
import sys

import numpy as np
import pandas as pd

METHOD_VERSION = 1
MIN_YEAR_COMPLETENESS = 0.90
MIN_QUALIFYING_YEARS = 15
PERIOD_YEARS = 20


def load_station_years(raw_dir: str, station_id: str) -> dict[int, pd.Series]:
    """Return {year: hourly temp series} for every raw file of a station."""
    out = {}
    for path in glob.glob(os.path.join(raw_dir, station_id, "*.csv")):
        year = int(os.path.splitext(os.path.basename(path))[0])
        df = pd.read_csv(path)
        temps = pd.to_numeric(df["temp_c"], errors="coerce").dropna()
        out[year] = temps
    return out


def station_design_temp(raw_dir: str, station_id: str) -> tuple[float, int, int] | None:
    """(design_temp_c, period_start, period_end) or None if not qualifying."""
    years = load_station_years(raw_dir, station_id)
    if not years:
        return None
    recent = sorted(years)[-PERIOD_YEARS:]
    qualifying = []
    for y in recent:
        hours_in_year = 8784 if (y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)) else 8760
        if len(years[y]) / hours_in_year >= MIN_YEAR_COMPLETENESS:
            qualifying.append(y)
    if len(qualifying) < MIN_QUALIFYING_YEARS:
        return None
    pooled = pd.concat([years[y] for y in qualifying])
    return float(np.percentile(pooled, 1)), min(qualifying), max(qualifying)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cities", required=True)
    ap.add_argument("--raw-dir", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    cities = pd.read_csv(args.cities)
    records, skipped = [], []
    for _, c in cities.iterrows():
        result = station_design_temp(args.raw_dir, str(c.stationId))
        if result is None:
            skipped.append(c.id)
            continue
        design, start, end = result
        records.append({
            "id": c.id, "city": c.city, "region": c.region, "country": c.country,
            "lat": float(c.lat), "lon": float(c.lon), "elevM": float(c.elevM),
            "designTempC": round(design, 1),
            "stationId": str(c.stationId),
            "periodStart": int(start), "periodEnd": int(end),
        })
    out = {
        "meta": {
            "methodVersion": METHOD_VERSION,
            "definition": "99% annual heating design dry-bulb: 1st percentile of pooled hourly observations",
            "source": "NOAA ISD/LCD (US, public domain); ECCC hourly (Canada, OGL-Canada)",
            "sourceVersion": pd.Timestamp.today().strftime("build-%Y-%m-%d"),
        },
        "cities": records,
    }
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=2)
    print(f"wrote {len(records)} cities to {args.out}; skipped (not qualifying): {skipped}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
