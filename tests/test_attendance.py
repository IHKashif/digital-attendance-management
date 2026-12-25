"""Tests for the attendance rules."""
import json

import pytest

from attendance import catalog as C
from attendance import rules
from attendance.eligibility import assess
from attendance.flatten import build_tables
from attendance.generate import Generator


@pytest.fixture(scope="module")
def run(tmp_path_factory):
    raw = tmp_path_factory.mktemp("raw")
    g = Generator(seed=11).run()
    g.export(raw)
    t = build_tables(raw)
    subs = rules.resolve_submissions(t)
    lists, flags = rules.enrolment(t)
    subs, lists, reps = rules.apply_attendance_rules(t, subs, lists)
    return {"raw": raw, "g": g, "t": t, "subs": subs, "lists": lists, "reps": reps, "flags": flags}


@pytest.mark.parametrize("typed,expected", [("IND-1001234", "IND-1001234"), ("ind-1001234", "IND-1001234"),
                                            ("1001234", "IND-1001234"), (" 1001234 ", "IND-1001234"), ("", None)])
def test_typed_ids_are_normalised(typed, expected):
    assert rules.normalise_id(typed) == expected


def test_duplicate_rules_and_nutrition_exemption():
    projects = {"A": {"programme": "SR", "start": "2022-09-01", "end": "2022-10-31"},
                "B": {"programme": "DRR", "start": "2022-10-01", "end": "2022-11-30"},
                "N": {"programme": "NUT", "start": "2022-09-01", "end": "2022-11-30"}}
    family = {"p1": "F1", "p2": "F1", "p3": "F2", "p4": "F3"}
    entries = [{"project_id": "A", "individual_id": "p1", "position": 1},
               {"project_id": "A", "individual_id": "p2", "position": 2},   # same household as p1
               {"project_id": "B", "individual_id": "p3", "position": 1},
               {"project_id": "A", "individual_id": "p3", "position": 3},   # A starts first, so B is blocked
               {"project_id": "N", "individual_id": "p3", "position": 1},   # Nutrition is exempt
               {"project_id": "B", "individual_id": "p4", "position": 2}]
    st = assess(entries, projects, family, {"NUT"})
    assert st[("A", "p2")] == "household_duplicate"
    assert st[("B", "p3")] == "cross_project_duplicate"
    assert st[("A", "p3")] == "eligible"
    assert st[("N", "p3")] == "eligible"
    assert st[("B", "p4")] == "eligible"


def test_pipeline_finds_the_same_no_shows_as_the_simulator(run):
    sim = {(r["project_id"], r["date"], r["out"], r["in"]) for r in run["g"].replacements}
    got = {(r["project_id"], r["date"], r["out"], r["in"] if isinstance(r["in"], str) else None) for r in run["reps"].to_dict("records")}
    assert sim == got and len(sim) > 0


def test_only_one_accepted_scan_per_person_project_day(run):
    acc = run["subs"][run["subs"]["status"] == "accepted"]
    assert not acc.duplicated(["project_id", "attendance_date", "individual_id"]).any()
    assert (run["subs"]["status"] == "blocked_repeat").sum() > 0


def test_blocked_scans_match_the_list_rules(run):
    s, L = run["subs"], run["lists"]
    elig = dict(zip(zip(L["project_id"], L["individual_id"]), L["eligibility"]))
    for code, rule in [("blocked_household", "household_duplicate"), ("blocked_cross_project", "cross_project_duplicate")]:
        rows = s[s["status"] == code]
        assert len(rows) > 0
        assert all(elig[(r.project_id, r.individual_id)] == rule for r in rows.itertuples())


def test_nobody_in_nutrition_is_blocked_as_a_duplicate(run):
    nut = run["t"]["projects"].query("programme == 'NUT'")["project_id"]
    s = run["subs"][run["subs"]["project_id"].isin(nut)]
    assert not s["status"].isin(["blocked_household", "blocked_cross_project"]).any()


def test_payments_are_days_times_rate(run):
    pay = rules.payments(run["t"], run["subs"])
    acc = run["subs"][run["subs"]["status"] == "accepted"]
    rate = run["t"]["projects"].set_index("project_id")["daily_rate_usd"]
    assert pay["amount_usd"].sum() == pytest.approx(acc["project_id"].map(rate).sum())


def test_replacement_starts_the_next_working_day(run):
    L = run["lists"]
    for r in run["reps"].dropna(subset=["in"]).itertuples():
        row = L[(L["project_id"] == r.project_id) & (L["individual_id"] == r._4)].iloc[0]
        assert row["active_from"] > r.date
