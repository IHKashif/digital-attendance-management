"""Generate a fictional attendance dataset in the shape ODK Collect and a registry export produce.

What it simulates, September to November 2022 (Friday off):
- a registry of households and individuals across camps 1-32 (individual ID, family case ID,
  name, sex, date of birth), the data a beneficiary QR code carries;
- 12 projects across Nutrition, Self-Reliance, SMEP Engineering and DRR, each with a target
  list plus 20% reserve;
- data entry operators from partner organisations scanning a QR code or typing the individual
  ID each working day;
- people who miss 3 working days in a row being replaced by the next person on the reserve list.

Realistic mistakes are planted: repeat scans, typed IDs with a wrong digit, a second member of the
same household on a list, people on two lists at once, and reserves who turn up before they are called.
"""
from __future__ import annotations

import json
import random
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path

from . import catalog as C
from .eligibility import assess

START, END = date(2022, 9, 1), date(2022, 11, 30)


def workdays(months: list[int]) -> list[date]:
    out, d = [], START
    while d <= END:
        if d.month in months and d.weekday() != 4:
            out.append(d)
        d += timedelta(days=1)
    return out


def month_end(y: int, m: int) -> date:
    return (date(y, m + 1, 1) if m < 12 else date(y + 1, 1, 1)) - timedelta(days=1)


class Generator:
    def __init__(self, seed: int = 11):
        self.r = random.Random(seed)
        self.households, self.people = [], {}
        self.projects, self.entries, self.submissions, self.replacements = [], [], [], []
        self.deos = {}

    def uid(self) -> str:
        return str(uuid.UUID(int=self.r.getrandbits(128), version=4))

    # ---------- registry ----------
    def build_registry(self):
        project_camps = {p[2] for p in C.PROJECTS}
        n_ind, n_fam = 1000000, 100000
        for camp in range(1, 33):
            for _ in range(260 if camp in project_camps else 25):
                n_fam += 1
                fam = f"FAM-{n_fam:06d}"
                family_name = self.r.choice(C.FAMILY_NAMES)
                members = []
                head_sex = "F" if self.r.random() < 0.3 else "M"
                size = self.r.choice([2, 3, 4, 4, 5, 5, 6, 7])
                adults = [("Head", head_sex, self.r.randint(22, 60))]
                if size >= 2:
                    adults.append(("Spouse", "F" if head_sex == "M" else "M", max(18, adults[0][2] + self.r.randint(-8, 3))))
                kids = []
                for _ in range(size - len(adults)):
                    age = self.r.randint(0, 24)
                    kids.append(("Child", self.r.choice("FM"), age))
                for rel, sex, age in adults + kids:
                    n_ind += 1
                    dob = date(2022, 9, 1) - timedelta(days=int(age * 365.25) + self.r.randint(0, 364))
                    first = self.r.choice(C.FEMALE_NAMES if sex == "F" else C.MALE_NAMES)
                    p = {"individual_id": f"IND-{n_ind:07d}", "name": f"{first} {family_name}", "sex": sex,
                         "date_of_birth": dob.isoformat(), "relationship": rel, "family_case_id": fam, "camp": camp,
                         "age": age}
                    members.append(p)
                    self.people[p["individual_id"]] = p
                self.households.append({"family_case_id": fam, "camp": camp, "block": f"{camp}-{self.r.choice('ABCDEFG')}{self.r.randint(1, 12)}",
                                        "members": members})

    def pool(self, programme: str, camp: int) -> list[dict]:
        out = []
        for p in self.people.values():
            if p["camp"] != camp:
                continue
            a, s = p["age"], p["sex"]
            if programme == "NUT" and s == "F" and 18 <= a <= 45:
                out.append(p)
            elif programme == "SR" and 18 <= a <= 50 and (s == "F" or self.r.random() < 0.1):
                out.append(p)
            elif programme in ("SMEP", "DRR") and 18 <= a <= 55 and (s == "M" or self.r.random() < 0.35):
                out.append(p)
        return out

    # ---------- targeting lists ----------
    def build_lists(self):
        listed = {}
        for pid, prog, camp, title, orgs, target, rate, months in C.PROJECTS:
            prog_name = dict(C.PROGRAMMES)[prog]
            start = date(2022, months[0], 1)
            end = month_end(2022, months[-1])
            n = target + round(target * C.RESERVE_SHARE)
            pool = self.pool(prog, camp)
            self.r.shuffle(pool)
            chosen, fams = [], set()
            for p in pool:
                if p["family_case_id"] in fams:
                    continue
                chosen.append(p)
                fams.add(p["family_case_id"])
                if len(chosen) == n:
                    break
            # planted: second members of listed households, and people already on another list in this camp
            if prog not in C.DUPLICATES_ALLOWED:
                for k in self.r.sample(range(5, n), max(1, n // 25)):
                    fam = chosen[k - 3]["family_case_id"]
                    other = [m for m in self.people.values() if m["family_case_id"] == fam and m not in chosen and m["age"] >= 18]
                    if other:
                        chosen[k] = other[0]
            ok_ids = {q["individual_id"] for q in pool}
            earlier = [x for x in listed.get(camp, []) if x["individual_id"] in ok_ids or (prog != "NUT" and 18 <= x["age"] <= 55)]
            if prog == "NUT":
                earlier = [x for x in earlier if x["sex"] == "F" and 18 <= x["age"] <= 45]
            if earlier:
                for k in self.r.sample(range(n), max(1, n // 20)):
                    chosen[k] = self.r.choice(earlier)
            listed.setdefault(camp, []).extend(chosen)
            proj = {"project_id": pid, "programme": prog, "camp": camp,
                    "name": f"{prog_name} - Camp {camp} {title}", "collecting_orgs": orgs, "target": target,
                    "reserve": n - target, "daily_rate_usd": rate, "start": start.isoformat(), "end": end.isoformat(),
                    "months": months,
                    "cycles": [{"cycle_id": f"{pid}-{m:02d}", "month": f"2022-{m:02d}", "fund_code": f"FND-2022-{prog}-{m:02d}",
                                "start": date(2022, m, 1).isoformat(), "end": month_end(2022, m).isoformat()} for m in months],
                    "target_list": [{"position": k + 1, "individual_id": p["individual_id"]} for k, p in enumerate(chosen)]}
            # remove accidental repeats of the same person within one list
            seen, clean = set(), []
            for e in proj["target_list"]:
                if e["individual_id"] not in seen:
                    seen.add(e["individual_id"])
                    clean.append(e)
            for k, e in enumerate(clean):
                e["position"] = k + 1
            proj["target_list"] = clean
            self.projects.append(proj)

    # ---------- attendance ----------
    def deo_list(self, org: str) -> list[str]:
        if org not in self.deos:
            dom = next(o[2] for o in C.ORGANISATIONS if o[0] == org)
            self.deos[org] = [(f"deo{k}@{dom}", f"collect:{self.r.getrandbits(40):010x}") for k in range(1, C.DEOS_PER_ORG + 1)]
        return self.deos[org]

    def submit(self, proj, d: date, ind: str, minute: int, typo: bool = False, method: str | None = None):
        p = self.people[ind]
        org = self.r.choice(proj["collecting_orgs"])
        deo, device = self.r.choice(self.deo_list(org))
        method = method or ("qr" if self.r.random() < 0.85 else "manual")
        typed = None
        qr = None
        if method == "qr":
            qr = json.dumps({"name": p["name"], "individual_id": ind, "family_case_id": p["family_case_id"],
                             "gender": p["sex"], "date_of_birth": p["date_of_birth"]})
        else:
            typed = ind.replace("IND-", "").lstrip("0") if self.r.random() < 0.3 else ind
            if typo:
                digits = list(ind[4:])
                k = self.r.randrange(len(digits))
                digits[k] = str((int(digits[k]) + self.r.randint(1, 9)) % 10)
                typed = "IND-" + "".join(digits)
        ts = datetime(d.year, d.month, d.day, 7, 30) + timedelta(minutes=minute)
        iid = self.uid()
        self.submissions.append({
            "__id": f"uuid:{iid}",
            "__system": {"submissionDate": ts.isoformat() + "+06:00", "submitterName": deo, "deviceId": device},
            "meta": {"instanceID": f"uuid:{iid}"},
            "project_id": proj["project_id"],
            "attendance_date": d.isoformat(),
            "scan": {"method": method, "qr_code": qr, "individual_id_typed": typed},
        })

    def simulate(self):
        entries = [dict(e, project_id=p["project_id"]) for p in self.projects for e in p["target_list"]]
        meta = {p["project_id"]: {"programme": p["programme"], "start": p["start"], "end": p["end"]} for p in self.projects}
        fam = {k: v["family_case_id"] for k, v in self.people.items()}
        st = assess(entries, meta, fam, C.DUPLICATES_ALLOWED)
        for proj in self.projects:
            pid = proj["project_id"]
            lst = sorted(proj["target_list"], key=lambda e: e["position"])
            ok = [e["individual_id"] for e in lst if st[(pid, e["individual_id"])] == "eligible"]
            blocked = [e["individual_id"] for e in lst if st[(pid, e["individual_id"])] != "eligible"]
            active, reserve = ok[:proj["target"]], ok[proj["target"]:]
            shift = self.r.uniform(-0.06, 0.01)  # some projects keep people coming better than others
            rel = {i: min(0.995, self.r.uniform(0.88, 0.99) + shift) for i in ok}
            drop = {i: self.r.randrange(5, 60) for i in ok if self.r.random() < 0.06}
            miss = {i: 0 for i in active}
            start_day = {i: 0 for i in active}
            days = workdays(proj["months"])
            for n, d in enumerate(days):
                for i in list(active):
                    if start_day[i] > n:
                        continue
                    p_att = 0.03 if i in drop and n >= drop[i] else rel[i]
                    if self.r.random() < p_att:
                        miss[i] = 0
                        minute = self.r.randint(0, 240)
                        if self.r.random() < 0.03:  # typed with a wrong digit, then corrected
                            self.submit(proj, d, i, minute, typo=True, method="manual")
                            self.submit(proj, d, i, minute + 1, method="manual")
                        else:
                            self.submit(proj, d, i, minute)
                        if self.r.random() < 0.015:  # scanned again later the same day
                            self.submit(proj, d, i, minute + self.r.randint(2, 40))
                    else:
                        miss[i] += 1
                        if miss[i] >= C.NO_SHOW_DAYS:
                            active.remove(i)
                            new = reserve.pop(0) if reserve else None
                            self.replacements.append({"project_id": pid, "date": d.isoformat(), "out": i, "in": new})
                            if new:
                                active.append(new)
                                miss[new] = 0
                                start_day[new] = n + 1
                for i in blocked:
                    if self.r.random() < 0.05:
                        self.submit(proj, d, i, self.r.randint(0, 240))
                for i in reserve:
                    if self.r.random() < 0.002:
                        self.submit(proj, d, i, self.r.randint(0, 240))
        self.submissions.sort(key=lambda s: s["__system"]["submissionDate"])

    def run(self):
        self.build_registry()
        self.build_lists()
        self.simulate()
        return self

    def export(self, out: Path):
        out.mkdir(parents=True, exist_ok=True)
        meta = {"exported_on": END.isoformat(), "source": "Digital Attendance Management (fictional data)"}
        registry = [{"family_case_id": h["family_case_id"], "camp": h["camp"], "block": h["block"],
                     "members": [{k: m[k] for k in ("individual_id", "name", "sex", "date_of_birth", "relationship")} for m in h["members"]]}
                    for h in self.households]
        users = [{"email": e, "name": n, "role": r, "scope": s} for e, n, r, s in C.USERS]
        for org, lst in self.deos.items():
            for k, (email, _) in enumerate(lst):
                users.append({"email": email, "name": f"Data entry operator {k + 1}", "role": "data_entry", "scope": org})
        files = {
            "registry.json": registry,
            "programmes.json": [{"programme_id": a, "name": b, "duplicates_allowed": a in C.DUPLICATES_ALLOWED} for a, b in C.PROGRAMMES],
            "organisations.json": [{"org_id": a, "name": b, "email_domain": c, "type": t} for a, b, c, t in C.ORGANISATIONS],
            "projects.json": [{k: v for k, v in p.items() if k != "months"} for p in self.projects],
            "users.json": users,
            "odk_submissions.json": self.submissions,
        }
        for name, records in files.items():
            with open(out / name, "w") as f:
                json.dump({"meta": meta, "value": records}, f, indent=None if name == "odk_submissions.json" else 1)
        # the simulator's own replacement log, used by the tests to check the pipeline gets the same answer
        with open(out / "_simulator_replacements.json", "w") as f:
            json.dump(self.replacements, f)
        return files


def main(out_dir: str = "data/raw", seed: int = 11):
    g = Generator(seed).run()
    g.export(Path(out_dir))
    print(f"Registry {len(g.people)} people / {len(g.households)} households; {len(g.projects)} projects; "
          f"{len(g.submissions)} ODK submissions; {len(g.replacements)} no-show replacements")


if __name__ == "__main__":
    main()
