"""Targeting rules shared by the simulator and the pipeline.

Pure Python on lists of dicts, so the same rule decides who may attend when the
data is generated and when it is checked.

Rules (Nutrition is exempt from both duplicate rules):
1. Cross-project duplicate: a person already on the list of another project that
   runs at the same time is blocked on the later project (later start date, then
   higher project ID).
2. Household duplicate: only one member of a family case per project; a second
   member further down the same list is blocked.
3. Household across projects: members of one family in two projects that run at
   the same time are flagged for review, not blocked, because the aim was to reach
   as many households as possible.
"""
from __future__ import annotations


def overlaps(a: dict, b: dict) -> bool:
    return a["start"] <= b["end"] and b["start"] <= a["end"]


def assess(entries: list[dict], projects: dict[str, dict], family_of: dict[str, str], exempt: set[str]) -> dict:
    """entries: [{project_id, individual_id, position}], projects: {project_id: {programme, start, end}}.

    Returns {(project_id, individual_id): status} where status is
    'eligible', 'cross_project_duplicate' or 'household_duplicate',
    plus a list of household-across-project flags under the key 'household_flags'.
    """
    status = {}
    by_person: dict[str, list[dict]] = {}
    for e in entries:
        by_person.setdefault(e["individual_id"], []).append(e)

    def order(e):
        p = projects[e["project_id"]]
        return (p["start"], e["project_id"])

    for e in entries:
        key = (e["project_id"], e["individual_id"])
        p = projects[e["project_id"]]
        status[key] = "eligible"
        if p["programme"] in exempt:
            continue
        for other in by_person[e["individual_id"]]:
            if other is e:
                continue
            q = projects[other["project_id"]]
            if q["programme"] in exempt or not overlaps(p, q):
                continue
            if order(other) < order(e):
                status[key] = "cross_project_duplicate"
                break

    for pid, p in projects.items():
        if p["programme"] in exempt:
            continue
        seen = set()
        for e in sorted((x for x in entries if x["project_id"] == pid), key=lambda x: x["position"]):
            key = (pid, e["individual_id"])
            if status[key] != "eligible":
                continue
            fam = family_of.get(e["individual_id"])
            if fam in seen:
                status[key] = "household_duplicate"
            else:
                seen.add(fam)

    flags = []
    fam_projects: dict[str, list[tuple[str, str]]] = {}
    for e in entries:
        if status[(e["project_id"], e["individual_id"])] == "eligible" and projects[e["project_id"]]["programme"] not in exempt:
            fam_projects.setdefault(family_of.get(e["individual_id"]), []).append((e["project_id"], e["individual_id"]))
    for fam, items in fam_projects.items():
        pids = sorted({pid for pid, _ in items})
        for i, a in enumerate(pids):
            for b in pids[i + 1:]:
                if overlaps(projects[a], projects[b]):
                    flags.append({"family_case_id": fam, "project_a": a, "project_b": b,
                                  "members": sorted({ind for pid, ind in items if pid in (a, b)})})
    status["household_flags"] = flags
    return status
