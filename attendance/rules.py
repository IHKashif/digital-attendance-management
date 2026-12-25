"""Attendance rules: resolve who was scanned, block duplicates, track no-shows and work out payments."""
from __future__ import annotations

import json
from datetime import date, timedelta

import numpy as np
import pandas as pd

from . import catalog as C
from .eligibility import assess

STATUS_LABEL = {
    "accepted": "Accepted",
    "blocked_repeat": "Repeat scan blocked",
    "blocked_household": "Household duplicate blocked",
    "blocked_cross_project": "Cross-project duplicate blocked",
    "not_enrolled": "Not on the active list",
    "unknown_id": "ID not in registry",
}


def normalise_id(typed) -> str | None:
    """Typed IDs come in as 'IND-0001234', 'ind-1234' or just '1234'."""
    if not isinstance(typed, str) or not typed.strip():
        return None
    x = typed.strip().upper().replace(" ", "")
    digits = x[4:] if x.startswith("IND-") else x
    return f"IND-{int(digits):07d}" if digits.isdigit() else x


def resolve_submissions(t) -> pd.DataFrame:
    s = t["submissions"].copy()
    qr_id = s["qr_code"].map(lambda q: json.loads(q)["individual_id"] if isinstance(q, str) else None)
    s["individual_id"] = qr_id.where(qr_id.notna(), s["individual_id_typed"].map(normalise_id))
    dom = t["organisations"].set_index("email_domain")["org_id"]
    s["org_id"] = s["submitter"].str.split("@").str[1].map(dom)
    s["submitted_at"] = pd.to_datetime(s["submitted_at"])
    return s.sort_values("submitted_at").reset_index(drop=True)


def enrolment(t) -> tuple[pd.DataFrame, list[dict]]:
    """Run the targeting rules over every list; returns each list entry's status and the household flags."""
    tl = t["target_lists"]
    pr = t["projects"].set_index("project_id")
    meta = {pid: {"programme": r.programme, "start": r.start, "end": r.end} for pid, r in pr.iterrows()}
    fam = t["individuals"].set_index("individual_id")["family_case_id"].to_dict()
    entries = tl.to_dict("records")
    st = assess(entries, meta, fam, C.DUPLICATES_ALLOWED)
    flags = st.pop("household_flags")
    tl = tl.copy()
    tl["eligibility"] = [st[(r.project_id, r.individual_id)] for r in tl.itertuples()]
    return tl, flags


def workdays(start: str, end: str) -> list[str]:
    d, e, out = date.fromisoformat(start), date.fromisoformat(end), []
    while d <= e:
        if d.weekday() != 4:
            out.append(d.isoformat())
        d += timedelta(days=1)
    return out


def apply_attendance_rules(t, subs: pd.DataFrame, lists: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Walk each project day by day, the way the system did.

    Returns (submissions with a status, list entries with active dates, no-show replacements).
    """
    known = set(t["individuals"]["individual_id"])
    subs = subs.copy()
    subs["status"] = None
    lists = lists.copy()
    lists["role"] = ""
    lists["active_from"] = None
    lists["replaced_on"] = None
    reps = []
    for proj in t["projects"].itertuples():
        pid = proj.project_id
        L = lists[lists["project_id"] == pid].sort_values("position")
        elig = L[L["eligibility"] == "eligible"]["individual_id"].tolist()
        status_of = dict(zip(L["individual_id"], L["eligibility"]))
        active, reserve = elig[:proj.target], elig[proj.target:]
        days = workdays(proj.start, proj.end)
        active_from = {i: days[0] for i in active}
        replaced_on, miss = {}, {i: 0 for i in active}
        ps = subs[subs["project_id"] == pid]
        by_day = {d: g for d, g in ps.groupby("attendance_date")}
        for n, d in enumerate(days):
            present = set()
            today_active = {i for i in active if active_from[i] <= d}
            for idx, r in (by_day[d].iterrows() if d in by_day else []):
                i = r["individual_id"]
                if i not in known:
                    s = "unknown_id"
                elif i not in status_of:
                    s = "not_enrolled"
                elif status_of[i] == "household_duplicate":
                    s = "blocked_household"
                elif status_of[i] == "cross_project_duplicate":
                    s = "blocked_cross_project"
                elif i not in today_active:
                    s = "not_enrolled"
                elif i in present:
                    s = "blocked_repeat"
                else:
                    s = "accepted"
                    present.add(i)
                subs.at[idx, "status"] = s
            for i in sorted(today_active, key=lambda x: elig.index(x)):
                if i in present:
                    miss[i] = 0
                    continue
                miss[i] += 1
                if miss[i] >= C.NO_SHOW_DAYS:
                    active.remove(i)
                    replaced_on[i] = d
                    new = reserve.pop(0) if reserve else None
                    reps.append({"project_id": pid, "date": d, "out": i, "in": new,
                                 "missed_days": C.NO_SHOW_DAYS, "in_starts": days[n + 1] if new and n + 1 < len(days) else None})
                    if new:
                        active.append(new)
                        miss[new] = 0
                        active_from[new] = days[n + 1] if n + 1 < len(days) else "9999-12-31"
        for i, d in active_from.items():
            lists.loc[(lists["project_id"] == pid) & (lists["individual_id"] == i), "active_from"] = d
        for i, d in replaced_on.items():
            lists.loc[(lists["project_id"] == pid) & (lists["individual_id"] == i), "replaced_on"] = d
        first_target = set(elig[:proj.target])
        for i in L["individual_id"]:
            m = (lists["project_id"] == pid) & (lists["individual_id"] == i)
            if status_of[i] != "eligible":
                role = "blocked"
            elif i in first_target:
                role = "active"
            elif i in active_from:
                role = "called from reserve"
            else:
                role = "reserve"
            lists.loc[m, "role"] = role
    return subs, lists, pd.DataFrame(reps, columns=["project_id", "date", "out", "in", "missed_days", "in_starts"])


def daily_attendance(t, subs: pd.DataFrame, lists: pd.DataFrame) -> pd.DataFrame:
    rows = []
    acc = subs[subs["status"] == "accepted"].groupby(["project_id", "attendance_date"]).size()
    for proj in t["projects"].itertuples():
        L = lists[lists["project_id"] == proj.project_id]
        for d in workdays(proj.start, proj.end):
            expected = int(((L["active_from"].notna()) & (L["active_from"] <= d) &
                            (L["replaced_on"].isna() | (L["replaced_on"] >= d))).sum())
            present = int(acc.get((proj.project_id, d), 0))
            rows.append({"project_id": proj.project_id, "date": d, "expected": expected, "present": present,
                         "attendance_rate": round(present / expected * 100, 1) if expected else None})
    return pd.DataFrame(rows)


def payments(t, subs: pd.DataFrame) -> pd.DataFrame:
    """Accepted days x the project's daily rate, per person and monthly cycle: the fund-release list."""
    acc = subs[subs["status"] == "accepted"].copy()
    acc["month"] = acc["attendance_date"].str[:7]
    days = acc.groupby(["project_id", "month", "individual_id"]).size().rename("days_attended").reset_index()
    cyc = t["project_cycles"][["project_id", "cycle_id", "month", "fund_code"]]
    pr = t["projects"].set_index("project_id")["daily_rate_usd"]
    ind = t["individuals"].set_index("individual_id")
    df = days.merge(cyc, on=["project_id", "month"], how="left")
    df["family_case_id"] = df["individual_id"].map(ind["family_case_id"])
    df["name"] = df["individual_id"].map(ind["name"])
    df["daily_rate_usd"] = df["project_id"].map(pr)
    df["amount_usd"] = (df["days_attended"] * df["daily_rate_usd"]).round(2)
    return df[["cycle_id", "fund_code", "project_id", "individual_id", "family_case_id", "name",
               "days_attended", "daily_rate_usd", "amount_usd"]].sort_values(["cycle_id", "individual_id"])


def summary(t, subs: pd.DataFrame, daily: pd.DataFrame, pay: pd.DataFrame, reps: pd.DataFrame) -> pd.DataFrame:
    acc = subs[subs["status"] == "accepted"]
    ind = t["individuals"].set_index("individual_id")
    rows = []
    for p in t["projects"].itertuples():
        a = acc[acc["project_id"] == p.project_id]
        people = a["individual_id"].unique()
        d = daily[daily["project_id"] == p.project_id]
        st = subs[subs["project_id"] == p.project_id]["status"].value_counts()
        rows.append({
            "project_id": p.project_id, "project": p.name, "programme": p.programme, "camp": p.camp,
            "individuals_reached": len(people), "households_reached": ind.loc[people, "family_case_id"].nunique() if len(people) else 0,
            "female": int((ind.loc[people, "sex"] == "F").sum()), "male": int((ind.loc[people, "sex"] == "M").sum()),
            "attendance_rate": round(d["present"].sum() / d["expected"].sum() * 100, 1) if d["expected"].sum() else None,
            "repeat_blocked": int(st.get("blocked_repeat", 0)), "household_blocked": int(st.get("blocked_household", 0)),
            "cross_project_blocked": int(st.get("blocked_cross_project", 0)), "not_enrolled": int(st.get("not_enrolled", 0)),
            "unknown_id": int(st.get("unknown_id", 0)),
            "no_show_replacements": int((reps["project_id"] == p.project_id).sum()),
            "paid_usd": float(pay.loc[pay["project_id"] == p.project_id, "amount_usd"].sum()),
        })
    return pd.DataFrame(rows)
