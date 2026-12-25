"""Run the pipeline: generate (optional) -> flatten -> rules -> outputs -> dashboard data.

    python -m attendance.pipeline              # use the JSON already in data/raw
    python -m attendance.pipeline --generate   # regenerate the fictional data first
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import generate, rules, webdata
from .flatten import build_tables, write_tables

ROOT = Path(__file__).resolve().parent.parent
RAW, PROCESSED, OUTPUTS, DOCS = ROOT / "data/raw", ROOT / "data/processed", ROOT / "data/outputs", ROOT / "docs"
SAMPLE = ROOT / "data/sample"


def run(regenerate: bool = False) -> dict:
    if regenerate or not (RAW / "odk_submissions.json").exists():
        generate.main(str(RAW))
    with open(RAW / "projects.json") as f:
        as_of = json.load(f)["meta"]["exported_on"]

    t = build_tables(RAW)
    manifest = write_tables(t, PROCESSED)

    subs = rules.resolve_submissions(t)
    lists, flags = rules.enrolment(t)
    subs, lists, reps = rules.apply_attendance_rules(t, subs, lists)
    daily = rules.daily_attendance(t, subs, lists)
    pay = rules.payments(t, subs)
    summ = rules.summary(t, subs, daily, pay, reps)

    import pandas as pd
    outputs = {
        "submissions_checked": subs.drop(columns=["qr_code"]),
        "target_list_status": lists,
        "household_cross_project_flags": pd.DataFrame([dict(f, members=";".join(f["members"])) for f in flags]),
        "no_show_replacements": reps,
        "daily_attendance": daily,
        "payments": pay,
        "project_summary": summ,
    }
    OUTPUTS.mkdir(parents=True, exist_ok=True)
    for name, df in outputs.items():
        df.to_csv(OUTPUTS / f"{name}.csv", index=False)
    scope = OUTPUTS / "scope_upload"
    scope.mkdir(exist_ok=True)
    for cycle, g in pay.groupby("cycle_id"):
        g.to_csv(scope / f"{cycle}.csv", index=False)

    # small samples that stay in the repository, so the data can be browsed on GitHub
    SAMPLE.mkdir(parents=True, exist_ok=True)
    with open(RAW / "odk_submissions.json") as f:
        raw_subs = json.load(f)
    with open(SAMPLE / "odk_submissions_sample.json", "w") as f:
        json.dump({"meta": raw_subs["meta"], "value": raw_subs["value"][:50]}, f, indent=2)
    for name, df in {**{k: t[k] for k in ("individuals", "submissions", "target_lists")}, **outputs}.items():
        df.head(200).to_csv(SAMPLE / f"{name}.csv", index=False)

    webdata.build(DOCS / "data", as_of, t, subs, lists, reps, flags, daily)

    st = subs["status"].value_counts().to_dict()
    print(f"As of {as_of}: {len(subs)} submissions -> " + ", ".join(f"{k} {v}" for k, v in st.items()) +
          f"; {len(reps)} no-show replacements; USD {pay['amount_usd'].sum():,.0f} to release")
    return {"tables": t, "subs": subs, "lists": lists, "reps": reps, "daily": daily, "pay": pay, "summary": summ, "flags": flags}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--generate", action="store_true", help="regenerate the fictional data first")
    run(regenerate=ap.parse_args().generate)


if __name__ == "__main__":
    main()
