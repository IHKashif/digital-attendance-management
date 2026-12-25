"""Pack the pipeline results into one compact JSON file for the web dashboard."""
from __future__ import annotations

import json
from pathlib import Path

import pandas as pd

from . import catalog as C
from .rules import workdays

STATUSES = ["accepted", "blocked_repeat", "blocked_household", "blocked_cross_project", "not_enrolled", "unknown_id"]
ELIG = ["eligible", "household_duplicate", "cross_project_duplicate"]
ROLES = ["active", "called from reserve", "reserve", "blocked"]


def build(out: Path, as_of: str, t, subs: pd.DataFrame, lists: pd.DataFrame, reps: pd.DataFrame, flags, daily) -> Path:
    out.mkdir(parents=True, exist_ok=True)
    ind = t["individuals"]
    pidx = {i: k for k, i in enumerate(ind["individual_id"])}
    projects = t["projects"]
    jidx = {p: k for k, p in enumerate(projects["project_id"])}
    orgs = t["organisations"]
    oidx = {o: k for k, o in enumerate(orgs["org_id"])}
    first, last = min(projects["start"]), max(projects["end"])
    dates = workdays(first, last)
    didx = {d: k for k, d in enumerate(dates)}
    cyc = t["project_cycles"]
    porgs = t["project_orgs"]

    data = {
        "asOf": as_of,
        "dates": dates,
        "statuses": STATUSES,
        "programmes": t["programmes"][["programme_id", "name", "duplicates_allowed"]].values.tolist(),
        "orgs": orgs[["org_id", "name", "email_domain", "type"]].values.tolist(),
        "areas": C.AREAS,
        "noShowDays": C.NO_SHOW_DAYS,
        "projects": [{
            "id": p.project_id, "name": p.name, "prog": p.programme, "camp": int(p.camp),
            "orgs": porgs.loc[porgs["project_id"] == p.project_id, "org_id"].tolist(),
            "target": int(p.target), "reserve": int(p.reserve), "rate": float(p.daily_rate_usd),
            "start": p.start, "end": p.end,
            "cycles": cyc.loc[cyc["project_id"] == p.project_id, ["cycle_id", "month", "fund_code"]].values.tolist(),
        } for p in projects.itertuples()],
        "people": ind[["individual_id", "name", "sex", "date_of_birth", "family_case_id", "camp"]].values.tolist(),
        "lists": {pid: [[pidx[r.individual_id], int(r.position), ELIG.index(r.eligibility), ROLES.index(r.role),
                         r.active_from if isinstance(r.active_from, str) else None,
                         r.replaced_on if isinstance(r.replaced_on, str) else None]
                        for r in g.sort_values("position").itertuples()]
                  for pid, g in lists.groupby("project_id")},
        "subs": [[didx[r.attendance_date], jidx[r.project_id], pidx.get(r.individual_id, -1), oidx[r.org_id],
                  STATUSES.index(r.status), 0 if r.method == "qr" else 1,
                  r.submitted_at.hour * 60 + r.submitted_at.minute,
                  r.individual_id if r.individual_id not in pidx else None]
                 for r in subs.itertuples()],
        "reps": [[jidx[r["project_id"]], r["date"], pidx[r["out"]], pidx[r["in"]] if isinstance(r["in"], str) else -1]
                 for r in reps.to_dict("records")],
        "flags": [[f["family_case_id"], f["project_a"], f["project_b"], [pidx[m] for m in f["members"]]] for f in flags],
        "users": [[u.email, u.name, u.role, u.scope if isinstance(u.scope, str) else None] for u in t["users"].itertuples()],
    }
    path = out / "app.json"
    with open(path, "w") as f:
        json.dump(data, f, separators=(",", ":"), allow_nan=False)
    return path
