"""Flatten the nested registry, project and ODK exports into linked tables."""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd


def load(raw: Path, name: str):
    with open(Path(raw) / f"{name}.json") as f:
        return json.load(f)["value"]


def scalars(rec: dict) -> dict:
    return {k: v for k, v in rec.items() if not isinstance(v, (list, dict))}


def child_rows(records: list[dict], key: str, carry: list[str], value: str | None = None) -> list[dict]:
    """One row per item of a nested list, carrying the parent's keys so it can be joined back."""
    out = []
    for parent in records:
        for child in parent.get(key) or []:
            row = {c: parent[c] for c in carry}
            row.update(scalars(child) if isinstance(child, dict) else {value: child})
            out.append(row)
    return out


SUBMISSION_COLUMNS = {
    "__id": "submission_id",
    "__system.submissionDate": "submitted_at",
    "__system.submitterName": "submitter",
    "__system.deviceId": "device_id",
    "project_id": "project_id",
    "attendance_date": "attendance_date",
    "scan.method": "method",
    "scan.qr_code": "qr_code",
    "scan.individual_id_typed": "individual_id_typed",
}


def build_tables(raw: Path) -> dict[str, pd.DataFrame]:
    registry = load(raw, "registry")
    projects = load(raw, "projects")
    subs = load(raw, "odk_submissions")
    t = {
        "households": pd.DataFrame([scalars(h) for h in registry]),
        "individuals": pd.DataFrame(child_rows(registry, "members", ["family_case_id", "camp", "block"])),
        "programmes": pd.DataFrame(load(raw, "programmes")),
        "organisations": pd.DataFrame(load(raw, "organisations")),
        "users": pd.DataFrame(load(raw, "users")),
        "projects": pd.DataFrame([scalars(p) for p in projects]),
        "project_cycles": pd.DataFrame(child_rows(projects, "cycles", ["project_id"])),
        "project_orgs": pd.DataFrame(child_rows(projects, "collecting_orgs", ["project_id"], value="org_id")),
        "target_lists": pd.DataFrame(child_rows(projects, "target_list", ["project_id"])),
    }
    # ODK submissions: json_normalize turns nested groups into dotted columns, then we give them plain names
    s = pd.json_normalize(subs)
    t["submissions"] = s[list(SUBMISSION_COLUMNS)].rename(columns=SUBMISSION_COLUMNS)
    return t


def write_tables(tables: dict[str, pd.DataFrame], out: Path) -> pd.DataFrame:
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    for name, df in tables.items():
        df.to_csv(out / f"{name}.csv", index=False)
        rows.append({"table": name, "rows": len(df), "columns": len(df.columns)})
    m = pd.DataFrame(rows)
    m.to_csv(out / "_manifest.csv", index=False)
    return m
