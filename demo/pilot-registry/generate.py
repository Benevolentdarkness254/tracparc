#!/usr/bin/env python3
"""Generate the fictional SACCO registry artifacts from one source of truth.

registry.json (FULL superset) -> 
  - registry.xlsx          full workbook, one sheet per domain (the "Excel version")
  - csv/<domain>.csv       per-sheet CSV exports (CSV-first import path)
  - api/partial.json       DELIBERATELY partial + stale API slice

Requires: pip install openpyxl (or --break-system-packages on managed Python).
Everything is derived from registry.json so the three sources never drift.
"""
import csv
import json
from pathlib import Path

from openpyxl import Workbook

HERE = Path(__file__).resolve().parent
DATA = json.loads((HERE / "registry.json").read_text(encoding="utf-8"))

# Sheet/column layout. Keys map to registry.json row fields; order is stable.
SHEETS = {
    "Depots": ("depots", ["external_id", "name"]),
    "Routes": ("routes", ["external_id", "origin", "destination", "stages"]),
    "Vehicles": ("vehicles", ["external_id", "plate", "capacity_kg"]),
    "Crew": ("crew", ["external_id", "name", "phone", "role", "vehicle_plate", "depot_name"]),
    "Staff": ("crew", ["external_id", "name", "phone", "role", "vehicle_plate", "depot_name"]),
    "Rates": ("rates", ["external_id", "destination", "size_class", "fee"]),
}
CSV_NAMES = {
    "depots": "depots.csv", "routes": "routes.csv", "vehicles": "vehicles.csv",
    "crew": "crew.csv", "staff": "staff.csv", "rates": "rates.csv",
}
CSV_COLUMNS = {
    "depots": ["external_id", "name"],
    "routes": ["external_id", "origin", "destination", "stages"],
    "vehicles": ["external_id", "plate", "capacity_kg"],
    "crew": ["external_id", "name", "phone", "role", "vehicle_plate", "depot_name"],
    "staff": ["external_id", "name", "phone", "role", "vehicle_plate", "depot_name"],
    "rates": ["external_id", "destination", "size_class", "fee"],
}


def cell(value):
    """Flatten list values (route stages) to a JSON string for tabular export."""
    if isinstance(value, (list, dict)):
        return json.dumps(value, separators=(",", ":"))
    return "" if value is None else value


def build_workbook():
    wb = Workbook()
    wb.remove(wb.active)
    for sheet_name, (domain, columns) in SHEETS.items():
        ws = wb.create_sheet(sheet_name)
        ws.append(columns)
        for row in DATA[domain]:
            ws.append([cell(row.get(c)) for c in columns])
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
    out = HERE / "registry.xlsx"
    wb.save(out)
    print(f"wrote {out.name}: {len(wb.sheetnames)} sheets {wb.sheetnames}")


def build_csvs():
    csv_dir = HERE / "csv"
    csv_dir.mkdir(exist_ok=True)
    # Main per-domain CSVs (plus a staff view = crew identity/roles).
    for domain, filename in CSV_NAMES.items():
        columns = CSV_COLUMNS[domain]
        source_rows = DATA["crew"] if domain == "staff" else DATA[domain]
        with (csv_dir / filename).open("w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            w.writerow(columns)
            for row in source_rows:
                w.writerow([cell(row.get(c)) for c in columns])
        print(f"wrote csv/{filename}: {len(source_rows)} rows")
    # Optional conflict CSV to exercise the review queue on demand.
    conflict = DATA["conflict_demo"]["crew"]
    cols = ["external_id", "name", "phone", "role", "vehicle_plate", "depot_name"]
    with (csv_dir / "demo-conflict-crew.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh); w.writerow(cols)
        for row in conflict:
            w.writerow([cell(row.get(c)) for c in cols])
    print(f"wrote csv/demo-conflict-crew.csv: {len(conflict)} rows (review-queue demo)")


def build_api_slice():
    """Partial + stale on purpose: proves read-only pull, update detection, staleness."""
    api = {
        "sacco": DATA["_meta"]["sacco"],
        "source_system": "Umoja Shuttle registry (fictional demo)",
        "partial": True,
        "note": "Deliberately partial (~half) and slightly stale vs the full workbook/CSVs. Read-only — never write back.",
        "depots": DATA["depots"][:2],                    # 2 of 4
        "routes": DATA["routes"][:2],                    # 2 of 4 (includes RTE-001 seed route)
        "vehicles": [],
        "crew": [],
    }
    # 3 of 6 vehicles; VEH-001 capacity 800 here vs 900 in Excel -> real UPDATE on re-import.
    for v in DATA["vehicles"][:3]:
        v = dict(v)
        if v["external_id"] == "VEH-001":
            v["capacity_kg"] = 800
        api["vehicles"].append(v)
    # ~4 of 8 crew; CRE-004 phone stale here vs Excel -> real UPDATE on re-import.
    for c in DATA["crew"][:4]:
        c = dict(c)
        if c["external_id"] == "CRE-004":
            c["phone"] = "+254710000099"  # old/incorrect number
        api["crew"].append(c)
    # rates intentionally OMITTED (file-only domain per D1)
    out_dir = HERE / "api"
    out_dir.mkdir(exist_ok=True)
    out = out_dir / "partial.json"
    out.write_text(json.dumps(api, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out.relative_to(HERE)}: depots={len(api['depots'])} routes={len(api['routes'])} "
          f"vehicles={len(api['vehicles'])} crew={len(api['crew'])} rates=OMITTED")


if __name__ == "__main__":
    build_workbook()
    build_csvs()
    build_api_slice()
    print("done — all artifacts derived from registry.json")
