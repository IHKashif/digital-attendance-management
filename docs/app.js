/* Digital Attendance Management dashboard. Reads data/app.json (built by attendance/pipeline.py).
   All data is fictional. Submissions added in the data entry form stay in this browser only. */
{
const LOCAL = "att-demo-subs-v1", ME = "att-demo-me";
const ST = ["Accepted", "Repeat scan blocked", "Household duplicate blocked", "Cross-project duplicate blocked", "Not on the active list", "ID not in registry"];
const AGE_GROUPS = [["Under 18", 0, 17], ["18-24", 18, 24], ["25-34", 25, 34], ["35-44", 35, 44], ["45-54", 45, 54], ["55+", 55, 200]];
const BLUE = "#007dbc", INK = "#1b1b1b", LIGHT = "#8cc3e6", GREY = "#b8b8b8", RED = "#b42318";

let D, me = null, page = "overview", F = null, local = [], charts = [], mapMetric = "rate", mapCamp = null, report = "project", flash = null, deo = {};
const app = document.getElementById("app");

// ---------- helpers ----------
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fmt = (v, d = 0) => (+v || 0).toLocaleString("en-GB", {maximumFractionDigits: d, minimumFractionDigits: d});
const pct = (a, b) => b ? (a / b * 100) : null;
const dfmt = s => new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"});
const tag = (t, k = "") => `<span class="tag ${k}">${esc(t)}</span>`;
let P, AGE, IDX, ORG, PROG, PJ, EXP;

function prep() {
  P = D.people;
  const asOf = new Date(D.asOf);
  AGE = P.map(p => Math.floor((asOf - new Date(p[3])) / 31557600000));
  IDX = new Map(P.map((p, i) => [p[0], i]));
  ORG = Object.fromEntries(D.orgs.map(o => [o[0], o]));
  PROG = Object.fromEntries(D.programmes.map(p => [p[0], p[1]]));
  PJ = Object.fromEntries(D.projects.map((p, i) => [p.id, i]));
  // expected attendance per project per working day, from the list's active periods
  EXP = D.projects.map(p => D.dates.map(d => d < p.start || d > p.end ? 0 :
    D.lists[p.id].filter(e => e[4] && e[4] <= d && (!e[5] || e[5] >= d)).length));
}
const person = i => i >= 0 ? {id: P[i][0], name: P[i][1], sex: P[i][2], dob: P[i][3], fam: P[i][4], camp: P[i][5], age: AGE[i]} : null;
const user = e => D.users.find(u => u[0] === e);
const role = () => user(me)[2];
const scope = () => user(me)[3];
function roleLabel(u) {
  if (u[2] === "wfp_admin") return "WFP admin, all data";
  if (u[2] === "wfp_programme") return `WFP ${PROG[u[3]]} programme`;
  if (u[2] === "cp") return `Partner: ${ORG[u[3]][1]}`;
  return `Data entry operator, ${ORG[u[3]][1]}`;
}

// ---------- scope and filters ----------
function scopeProjects() {
  const r = role(), s = scope();
  return D.projects.filter(p => r === "wfp_admin" || (r === "wfp_programme" && p.prog === s) || ((r === "cp" || r === "data_entry") && p.orgs.includes(s)));
}
function fProjects() {
  return scopeProjects().filter(p => (!F.prog || p.prog === F.prog) && (!F.proj || p.id === F.proj) && (!F.camp || p.camp === +F.camp));
}
function fSubs() {
  const ids = new Set(fProjects().map(p => PJ[p.id]));
  const a = D.dates.indexOf(F.from), b = D.dates.indexOf(F.to), r = role(), s = scope();
  const orgI = F.org ? D.orgs.findIndex(o => o[0] === F.org) : -1, myOrg = D.orgs.findIndex(o => o[0] === s);
  return allSubs().filter(x => x[0] >= a && x[0] <= b && ids.has(x[1]) && (orgI < 0 || x[3] === orgI) && (r !== "cp" || x[3] === myOrg));
}
const allSubs = () => D.subs.concat(local);
function dateRangeIdx() { return [D.dates.indexOf(F.from), D.dates.indexOf(F.to)]; }

// ---------- boot ----------
async function boot() {
  D = await (await fetch("data/app.json")).json();
  prep();
  try { local = JSON.parse(localStorage.getItem(LOCAL)) || []; me = localStorage.getItem(ME) || null; } catch (e) {}
  if (me && !user(me)) me = null;
  resetFilters();
  render();
}
function resetFilters() { F = {from: D.dates[0], to: D.dates[D.dates.length - 1], prog: "", proj: "", camp: "", org: ""}; }
function save() { try { localStorage.setItem(LOCAL, JSON.stringify(local)); localStorage.setItem(ME, me || ""); } catch (e) {} }

// ---------- render ----------
function render() {
  charts.forEach(c => c.destroy()); charts = [];
  if (!me) { app.innerHTML = loginPage(); return; }
  const r = role(), u = user(me);
  const nav = r === "data_entry" ? [["record", "Record attendance"], ["mine", "My submissions"]]
    : [["overview", "Overview"], ["duplicates", "Duplicates"], ["noshows", "No-shows"], ["map", "Camp map"], ["reports", "Reports"]];
  if (!nav.some(n => n[0] === page)) page = nav[0][0];
  app.innerHTML = `<div class="layout"><aside>
    <div class="brand">Digital Attendance Management</div>
    <nav>${nav.map(([k, l]) => `<button class="${k === page ? "on" : ""}" data-go="${k}">${l}</button>`).join("")}</nav>
    <div class="who"><b>${esc(u[1])}</b><br><span class="mut">${esc(u[0])}</span><br>${esc(roleLabel(u))}</div>
    <div class="foot"><button data-act="logout">Switch user</button>
      <span>Fictional data. Portfolio project by Ilhamul Huq, not affiliated with WFP or UNHCR.</span>
      <a href="https://github.com/IHKashif/digital-attendance-management">Code on GitHub</a></div>
  </aside><main>
    ${flash ? `<p class="note ${flash[1]}" role="status">${esc(flash[0])}</p>` : ""}
    ${r === "data_entry" ? "" : filtersBar()}
    <div id="page">${PAGES[page]()}</div>
  </main></div>`;
  flash = null;
  (AFTER[page] || (() => {}))();
}

function filtersBar() {
  const sp = scopeProjects(), r = role();
  const progs = [...new Set(sp.map(p => p.prog))], camps = [...new Set(sp.map(p => p.camp))].sort((a, b) => a - b);
  const orgs = [...new Set(sp.flatMap(p => p.orgs))];
  const projs = sp.filter(p => !F.prog || p.prog === F.prog);
  return `<form class="filters" data-form="filters">
    <label>From<input type="date" name="from" value="${F.from}" min="${D.dates[0]}" max="${D.dates.at(-1)}"></label>
    <label>To<input type="date" name="to" value="${F.to}" min="${D.dates[0]}" max="${D.dates.at(-1)}"></label>
    ${progs.length > 1 ? `<label>Programme<select name="prog"><option value="">All</option>${progs.map(p => `<option value="${p}" ${F.prog === p ? "selected" : ""}>${esc(PROG[p])}</option>`).join("")}</select></label>` : ""}
    <label>Project<select name="proj"><option value="">All projects</option>${projs.map(p => `<option value="${p.id}" ${F.proj === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
    <label>Camp<select name="camp"><option value="">All</option>${camps.map(c => `<option ${+F.camp === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
    ${r !== "cp" && orgs.length > 1 ? `<label>Collected by<select name="org"><option value="">All organisations</option>${orgs.map(o => `<option value="${o}" ${F.org === o ? "selected" : ""}>${esc(ORG[o][1])}</option>`).join("")}</select></label>` : ""}
    <button type="button" data-act="clearf">Reset filters</button>
  </form>`;
}

// ---------- shared computations ----------
function stats(subs) {
  const acc = subs.filter(s => s[4] === 0);
  const people = new Set(acc.map(s => s[2])), fams = new Set([...people].map(i => P[i][4]));
  const [a, b] = dateRangeIdx();
  const projs = fProjects();
  let expected = 0;
  projs.forEach(p => { for (let k = a; k <= b; k++) expected += EXP[PJ[p.id]][k]; });
  const blocked = [0, 0, 0, 0, 0, 0];
  subs.forEach(s => blocked[s[4]]++);
  const pay = acc.reduce((t, s) => t + D.projects[s[1]].rate, 0);
  const ids = new Set(projs.map(p => PJ[p.id]));
  const reps = D.reps.filter(r => ids.has(r[0]) && r[1] >= F.from && r[1] <= F.to);
  return {acc, people, fams, expected, blocked, pay, reps};
}
function kpis(list) { return `<div class="kpis">${list.map(([v, l]) => `<div><b>${v}</b><span>${esc(l)}</span></div>`).join("")}</div>`; }
function table(cols, rows, limit = 200) {
  return `<div class="scroll"><table><thead><tr>${cols.map(c => `<th class="${c[2] || ""}">${esc(c[0])}</th>`).join("")}</tr></thead><tbody>
  ${rows.slice(0, limit).map(r => `<tr>${cols.map(c => `<td class="${c[2] || ""}">${c[1](r)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length}" class="mut">Nothing in this selection.</td></tr>`}
  </tbody></table></div>${rows.length > limit ? `<p class="small mut">Showing ${limit} of ${fmt(rows.length)} rows. Use Reports to download everything.</p>` : ""}`;
}
const pname = i => { const p = person(i); return p ? `${esc(p.name)} <span class="mut">${esc(p.id)}</span>` : `<span class="bad">unknown</span>`; };
function chart(id, cfg) {
  const el = document.getElementById(id);
  if (!el || !window.Chart) return;
  Chart.defaults.font.family = '"Source Sans 3", system-ui, sans-serif';
  Chart.defaults.color = "#333";
  charts.push(new Chart(el, cfg));
}

// ---------- pages ----------
const PAGES = {
  overview() {
    const subs = fSubs(), s = stats(subs), cp = role() === "cp";
    const rate = pct(s.acc.length, s.expected);
    return `<h1>Attendance overview</h1><p class="mut">${dfmt(F.from)} to ${dfmt(F.to)} · ${fProjects().length} project(s)${cp ? " · only submissions your organisation collected" : ""}</p>
    ${kpis([[fmt(s.people.size), "individuals reached"], [fmt(s.fams.size), "households reached"],
            [rate == null ? "-" : fmt(rate, 1) + "%", cp ? "of expected attendance, recorded by you" : "attendance rate (present / expected)"],
            [fmt(s.blocked[1] + s.blocked[2] + s.blocked[3]), "duplicates blocked"], [fmt(s.reps.length), "no-shows replaced from reserve"],
            ["USD " + fmt(s.pay), "to release (days x daily rate)"]])}
    <div class="cols">
      <section class="block"><h2>Daily attendance</h2><p class="small mut">Accepted scans per working day against the number of people expected.</p><div class="chart"><canvas id="c-daily"></canvas></div></section>
      <section class="block"><h2>Who was reached, by age and sex</h2><p class="small mut">Unique individuals with at least one accepted scan. Women on the left, men on the right.</p><div class="chart"><canvas id="c-pyr"></canvas></div></section>
      <section class="block"><h2>Reach by programme</h2><div class="chart"><canvas id="c-prog"></canvas></div></section>
      <section class="block"><h2>Scans blocked, by week</h2><p class="small mut">Every scan is checked before it counts. These are the ones that did not.</p><div class="chart"><canvas id="c-block"></canvas></div></section>
    </div>
    <section class="block"><h2>Projects</h2>${projectTable(subs)}</section>`;
  },

  duplicates() {
    const subs = fSubs(), s = stats(subs), projs = fProjects(), pids = new Set(projs.map(p => p.id));
    const attempts = code => { const m = new Map(); subs.filter(x => x[4] === code).forEach(x => { const k = x[1] + ":" + x[2]; m.set(k, (m.get(k) || 0) + 1); }); return m; };
    const hhA = attempts(2), xpA = attempts(3);
    const hh = [], xp = [];
    projs.forEach(p => D.lists[p.id].forEach(e => {
      if (e[2] === 1) { const kept = D.lists[p.id].find(o => o[2] === 0 && P[o[0]][4] === P[e[0]][4]); hh.push({p, e, kept, n: hhA.get(PJ[p.id] + ":" + e[0]) || 0}); }
      if (e[2] === 2) { const other = D.projects.find(q => q.id !== p.id && D.lists[q.id].some(o => o[0] === e[0] && o[2] === 0)); xp.push({p, e, other, n: xpA.get(PJ[p.id] + ":" + e[0]) || 0}); }
    }));
    const rep = new Map();
    subs.filter(x => x[4] === 1).forEach(x => { const k = `${x[0]}:${x[1]}:${x[2]}`; rep.set(k, (rep.get(k) || 1) + 1); });
    const repRows = [...rep.entries()].map(([k, n]) => { const [d, j, i] = k.split(":").map(Number); return {d, j, i, n}; }).sort((a, b) => b.d - a.d);
    const nut = [];
    D.projects.filter(p => p.prog === "NUT" && pids.has(p.id)).forEach(p => D.lists[p.id].forEach(e => {
      D.projects.filter(q => q.id !== p.id && q.start <= p.end && p.start <= q.end).forEach(q => { const o = D.lists[q.id].find(x => x[0] === e[0]); if (o) nut.push({p, q, i: e[0]}); });
    }));
    const flags = D.flags.filter(f => pids.has(f[1]) || pids.has(f[2]));
    const unk = subs.filter(x => x[4] === 5).sort((a, b) => b[0] - a[0]);
    return `<h1>Duplicates and errors</h1><p class="mut">Every scan is checked against the registry and the target lists before it counts. Nutrition is exempt from the duplicate rules.</p>
    ${kpis([[fmt(s.blocked[1]), "repeat scans blocked"], [fmt(s.blocked[2]), "household duplicate scans blocked"], [fmt(s.blocked[3]), "cross-project duplicate scans blocked"],
            [fmt(s.blocked[5]), "typed IDs not in the registry"], [fmt(s.blocked[4]), "people not on the active list"]])}
    <section class="block"><h2>Household duplicates</h2><p class="small mut">Only one member of a family case per project. The second member on the list is blocked and the next person on the reserve list is used instead.</p>
    ${table([["Project", r => esc(r.p.name)], ["Blocked member", r => pname(r.e[0])], ["Family case", r => esc(P[r.e[0]][4])], ["Member kept on the list", r => r.kept ? pname(r.kept[0]) : "-"], ["Scans blocked", r => fmt(r.n), "n"]], hh)}</section>
    <section class="block"><h2>Same person on two projects at once</h2><p class="small mut">A person already on another project's list at the same time is blocked on the project that started later.</p>
    ${table([["Blocked on", r => esc(r.p.name)], ["Person", r => pname(r.e[0])], ["Already on", r => r.other ? esc(r.other.name) : "-"], ["Scans blocked", r => fmt(r.n), "n"]], xp)}</section>
    <section class="block"><h2>Households in two projects at once</h2><p class="small mut">Not blocked, but flagged for review, because the aim was to reach as many households as possible.</p>
    ${table([["Family case", r => esc(r[0])], ["Project A", r => esc(D.projects[PJ[r[1]]].name)], ["Project B", r => esc(D.projects[PJ[r[2]]].name)], ["Members", r => r[3].map(pname).join("<br>")]], flags)}</section>
    <section class="block"><h2>Repeat scans</h2><p class="small mut">The same person scanned again for the same project on the same day. Only the first scan counts.</p>
    ${table([["Date", r => dfmt(D.dates[r.d])], ["Project", r => esc(D.projects[r.j].name)], ["Person", r => pname(r.i)], ["Times scanned", r => fmt(r.n), "n"]], repRows, 100)}</section>
    <section class="block"><h2>Allowed duplicates in Nutrition</h2><p class="small mut">People on a Nutrition list and another list at the same time. Allowed by design.</p>
    ${table([["Nutrition project", r => esc(r.p.name)], ["Also on", r => esc(r.q.name)], ["Person", r => pname(r.i)]], nut, 50)}</section>
    <section class="block"><h2>Typed IDs not found</h2><p class="small mut">Usually one wrong digit. The operator re-typed the ID and the corrected scan counted.</p>
    ${table([["Date", r => dfmt(D.dates[r[0]])], ["Project", r => esc(D.projects[r[1]].name)], ["Typed", r => `<code>${esc(r[7])}</code>`], ["Collected by", r => esc(D.orgs[r[3]][1])]], unk, 100)}</section>`;
  },

  noshows() {
    const projs = fProjects(), ids = new Set(projs.map(p => PJ[p.id]));
    const reps = D.reps.filter(r => ids.has(r[0]) && r[1] >= F.from && r[1] <= F.to).sort((a, b) => b[1].localeCompare(a[1]));
    const subs = allSubs(), [, b] = dateRangeIdx();
    const risk = [];
    projs.forEach(p => {
      const j = PJ[p.id], end = D.dates[b];
      if (end < p.start || end > p.end) return;
      const acc = new Set(subs.filter(s => s[1] === j && s[4] === 0 && s[0] <= b).map(s => s[0] + ":" + s[2]));
      D.lists[p.id].filter(e => e[4] && e[4] <= end && (!e[5] || e[5] > end)).forEach(e => {
        let k = b, miss = 0;
        while (k >= 0 && D.dates[k] >= e[4] && !acc.has(k + ":" + e[0]) && miss < 3) { miss++; k--; }
        if (miss === D.noShowDays - 1) risk.push({p, i: e[0], miss, last: (() => { for (let x = b; x >= 0; x--) if (acc.has(x + ":" + e[0])) return D.dates[x]; return null; })()});
      });
    });
    risk.sort((a, b) => b.miss - a.miss);
    const res = projs.map(p => { const L = D.lists[p.id], elig = L.filter(e => e[2] === 0).length, called = L.filter(e => e[3] === 1).length, left = L.filter(e => e[3] === 2).length;
      const unfilled = D.reps.filter(r => r[0] === PJ[p.id] && r[3] < 0).length; return {p, reserve: Math.max(0, elig - p.target), called, left, unfilled}; });
    return `<h1>No-shows and the reserve list</h1><p class="mut">After ${D.noShowDays} missed working days in a row, the next eligible person on the reserve list is brought in from the following working day. Each list holds 20% more people than the project needs.</p>
    ${kpis([[fmt(reps.length), "replaced in this period"], [fmt(risk.length), `at risk: missed ${D.noShowDays - 1} days in a row on ${dfmt(F.to)}`],
            [fmt(res.reduce((t, r) => t + r.left, 0)), "people still on reserve"], [fmt(res.filter(r => r.unfilled).length), "projects that ran out of reserve"]])}
    <section class="block"><h2>At risk on ${dfmt(F.to)}</h2><p class="small mut">Active people who have missed ${D.noShowDays - 1} working days in a row up to the end of the selected period. One more missed day and the next person on the reserve list is brought in.</p>
    ${table([["Project", r => esc(r.p.name)], ["Person", r => pname(r.i)], ["Missed in a row", r => tag(r.miss + " days", "bad"), "n"], ["Last attended", r => r.last ? dfmt(r.last) : "never"]], risk, 100)}</section>
    <section class="block"><h2>Replacements</h2>
    ${table([["Date", r => dfmt(r[1])], ["Project", r => esc(D.projects[r[0]].name)], ["Removed after 3 missed days", r => pname(r[2])], ["Brought in from reserve", r => r[3] >= 0 ? pname(r[3]) : tag("reserve list empty", "bad")]], reps)}</section>
    <section class="block"><h2>Reserve list by project</h2>
    ${table([["Project", r => esc(r.p.name)], ["Needed", r => fmt(r.p.target), "n"], ["Eligible reserves", r => fmt(r.reserve), "n"], ["Called in", r => fmt(r.called), "n"], ["Still waiting", r => fmt(r.left), "n"],
             ["Status", r => r.unfilled ? tag(`${r.unfilled} place(s) left empty`, "bad") : r.left ? tag("ok", "ok") : tag("used up", "bad")]], res)}</section>`;
  },

  map() {
    const subs = fSubs(), per = campStats(subs);
    const metrics = {rate: "Attendance rate", people: "Individuals reached", dup: "Duplicates blocked", reps: "No-shows replaced"};
    return `<h1>Camp map</h1><p class="mut">Ukhia, Kutupalong and Teknaf camps. Click a camp for its projects. Schematic grid, not to scale and not real boundaries.</p>
    <div class="filters" style="border:0;padding:0"><label>Colour camps by<select data-act="metric">${Object.entries(metrics).map(([k, l]) => `<option value="${k}" ${k === mapMetric ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <div class="cols"><div class="map">${mapSvg(per)}</div><div id="campinfo">${campInfo(per)}</div></div>`;
  },

  reports() {
    const types = {project: "Attendance by project", individual: "Attendance by individual", payment: "Payment list (fund release)", daily: "Daily register by project", errors: "Duplicate and error log", noshow: "No-show log"};
    const {cols, rows} = buildReport(report);
    return `<h1>Reports</h1><p class="mut">Every report follows the date range and filters above. ${dfmt(F.from)} to ${dfmt(F.to)}.</p>
    <div class="filters" style="border:0;padding:0"><label>Report<select data-act="report">${Object.entries(types).map(([k, l]) => `<option value="${k}" ${k === report ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <button class="pri" data-act="csv">Download CSV (${fmt(rows.length)} rows)</button></div>
    ${table(cols.map(c => [c[0], r => esc(typeof r[c[1]] === "number" ? fmt(r[c[1]], c[2] || 0) : r[c[1]]), c[3] ? "n" : ""]), rows, 300)}`;
  },

  record() {
    const projs = scopeProjects(), org = ORG[scope()];
    const p = D.projects.find(x => x.id === deo.proj) || projs[0];
    deo.proj = p.id;
    const date = deo.date || (D.asOf >= p.start && D.asOf <= p.end ? D.asOf : p.end);
    const found = deo.found;
    return `<h1>Record attendance</h1><p class="mut">An ODK-style form for ${esc(org[1])}. Scan a beneficiary QR code or type the individual ID; everything else is pulled from the registry.</p>
    <form class="form card" data-form="record">
      <label>Project<select name="proj" data-act="deoproj">${projs.map(x => `<option value="${x.id}" ${x.id === p.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      <label>Attendance date<input type="date" name="date" value="${date}" min="${p.start}" max="${p.end}" required></label>
      <div class="radio"><label><input type="radio" name="method" value="qr" ${deo.method !== "manual" ? "checked" : ""}> Scan QR code</label><label><input type="radio" name="method" value="manual" ${deo.method === "manual" ? "checked" : ""}> Type individual ID</label></div>
      ${deo.method === "manual" ? `<label>Individual ID<input name="typed" value="${esc(deo.typed || "")}" placeholder="IND-1001234 or 1001234" autocomplete="off"></label>`
        : `<div><button type="button" data-act="scan">Scan a QR code</button> <span class="small mut">Picks a person from this project's area, as a camera scan would.</span>
           ${deo.qr ? `<pre class="small" style="white-space:pre-wrap;background:#f6f6f6;padding:8px">${esc(deo.qr)}</pre>` : ""}</div>`}
      ${found ? personCard(found, p) : ""}
      <div class="radio"><button type="button" data-act="lookup">Look up</button><button class="pri" type="submit">Submit attendance</button></div>
    </form>
    <p class="small mut" style="margin-top:14px">Try: scan until you get someone on the reserve list or a second household member, submit the same person twice, or type an ID with a wrong digit.</p>`;
  },

  mine() {
    const mineSubs = local.filter(s => s[8] === me).slice().reverse();
    return `<h1>My submissions</h1><p class="mut">Submissions you made in this browser. They also appear in the dashboards for your organisation and WFP.</p>
    ${table([["Date", r => dfmt(D.dates[r[0]])], ["Project", r => esc(D.projects[r[1]].name)], ["Person", r => r[2] >= 0 ? pname(r[2]) : `<code>${esc(r[7])}</code>`],
             ["Method", r => r[5] ? "typed" : "QR"], ["Result", r => r[4] === 0 ? tag(ST[0], "ok") : tag(ST[r[4]], "bad")]], mineSubs)}`;
  },
};

function projectTable(subs) {
  const [a, b] = dateRangeIdx();
  const rows = fProjects().map(p => {
    const j = PJ[p.id], s = subs.filter(x => x[1] === j), acc = s.filter(x => x[4] === 0);
    let exp = 0; for (let k = a; k <= b; k++) exp += EXP[j][k];
    const ppl = new Set(acc.map(x => x[2]));
    return {p, exp, acc: acc.length, ppl: ppl.size, f: [...ppl].filter(i => P[i][2] === "F").length, dup: s.filter(x => x[4] >= 1 && x[4] <= 3).length, rate: pct(acc.length, exp)};
  });
  return table([["Project", r => `${esc(r.p.name)}<br><span class="small mut">${esc(r.p.orgs.map(o => ORG[o][1]).join(", "))}</span>`],
    ["Expected", r => fmt(r.exp), "n"], ["Present", r => fmt(r.acc), "n"], ["Rate", r => r.rate == null ? "-" : fmt(r.rate, 1) + "%", "n"],
    ["People", r => fmt(r.ppl), "n"], ["Women", r => fmt(r.f), "n"], ["Men", r => fmt(r.ppl - r.f), "n"], ["Duplicates blocked", r => fmt(r.dup), "n"]], rows);
}

function personCard(found, p) {
  if (!found.p) return `<p class="note err">${esc(found.id)} is not in the registry. Check the digits and try again.</p>`;
  const x = found.p, e = D.lists[p.id].find(y => y[0] === found.i);
  const status = !e ? "Not on this project's list" : e[2] === 1 ? "Blocked: another member of this household is on the list" : e[2] === 2 ? "Blocked: already on another project at the same time"
    : !e[4] ? "On the reserve list, not called in yet" : e[5] ? `Active from ${dfmt(e[4])}, replaced on ${dfmt(e[5])}` : `Active from ${dfmt(e[4])}`;
  return `<div class="card" style="background:#fafafa"><b>${esc(x.name)}</b> · ${esc(x.id)}<br><span class="small">${x.sex === "F" ? "Female" : "Male"}, ${x.age} · family case ${esc(x.fam)} · camp ${x.camp}</span><br><span class="small">${esc(status)}</span></div>`;
}

// ---------- map ----------
function campStats(subs) {
  const per = {};
  const [a, b] = dateRangeIdx();
  fProjects().forEach(p => { const c = per[p.camp] = per[p.camp] || {projects: [], exp: 0, acc: 0, people: new Set(), dup: 0, reps: 0}; c.projects.push(p);
    for (let k = a; k <= b; k++) c.exp += EXP[PJ[p.id]][k];
    c.reps += D.reps.filter(r => r[0] === PJ[p.id] && r[1] >= F.from && r[1] <= F.to).length; });
  subs.forEach(s => { const c = per[D.projects[s[1]].camp]; if (!c) return; if (s[4] === 0) { c.acc++; c.people.add(s[2]); } else if (s[4] <= 3) c.dup++; });
  Object.values(per).forEach(c => { c.rate = pct(c.acc, c.exp); c.peopleN = c.people.size; });
  return per;
}
function metricVal(c) { return !c ? null : mapMetric === "rate" ? c.rate : mapMetric === "people" ? c.peopleN : mapMetric === "dup" ? c.dup : c.reps; }
function mapSvg(per) {
  const vals = Object.values(per).map(metricVal).filter(v => v != null);
  const lo = mapMetric === "rate" ? Math.min(...vals, 80) : 0, hi = Math.max(...vals, 1);
  const col = v => { if (v == null) return "#eeeeee"; const t = hi > lo ? (v - lo) / (hi - lo) : 1; const mix = (x, y) => Math.round(x + (y - x) * t);
    return `rgb(${mix(220, 0)},${mix(236, 96)},${mix(247, 154)})`; };
  const layout = [["Kutupalong", D.areas.Kutupalong, 4], ["Balukhali", D.areas.Balukhali, 4], ["Ukhia south", D.areas["Ukhia south"], 4], ["Teknaf", D.areas.Teknaf, 4]];
  const cw = 64, ch = 46, gap = 6, left = 150;
  let y = 30, out = [];
  layout.forEach(([name, camps, per_row], ai) => {
    const rows = Math.ceil(camps.length / per_row);
    out.push(`<text x="${left - 16}" y="${y + rows * (ch + gap) / 2}" text-anchor="end" font-size="15" font-weight="700" fill="#111">${name}</text>`);
    camps.forEach((c, k) => {
      const x = left + (k % per_row) * (cw + gap), yy = y + Math.floor(k / per_row) * (ch + gap), v = metricVal(per[c]);
      out.push(`<g data-camp="${c}"><rect class="camp ${mapCamp === c ? "sel" : ""}" x="${x}" y="${yy}" width="${cw}" height="${ch}" fill="${col(v)}"><title>Camp ${c}${v != null ? ": " + fmt(v, mapMetric === "rate" ? 1 : 0) : ": no projects in this selection"}</title></rect>
        <text x="${x + cw / 2}" y="${yy + 19}" text-anchor="middle" font-size="13" font-weight="700" fill="${v != null && (v - lo) / ((hi - lo) || 1) > 0.55 ? "#fff" : "#111"}" pointer-events="none">${c}</text>
        <text x="${x + cw / 2}" y="${yy + 36}" text-anchor="middle" font-size="11" fill="${v != null && (v - lo) / ((hi - lo) || 1) > 0.55 ? "#fff" : "#555"}" pointer-events="none">${v != null ? fmt(v, mapMetric === "rate" ? 0 : 0) + (mapMetric === "rate" ? "%" : "") : ""}</text></g>`);
    });
    y += rows * (ch + gap) + (ai === 2 ? 70 : 22);
  });
  const w = left + 4 * (cw + gap) + 110;
  out.push(`<line x1="${left - 6}" y1="20" x2="${left - 6}" y2="${y - 10}" stroke="#999" stroke-dasharray="5 5"/><text x="12" y="${y - 6}" font-size="12" fill="#555">Cox's Bazar to Teknaf road (west)</text>`);
  out.push(`<text x="${w - 40}" y="${(y) / 2}" font-size="12" fill="${BLUE}" transform="rotate(90 ${w - 40} ${y / 2})">Naf River (east)</text>`);
  out.push(`<text x="${w - 70}" y="22" font-size="13" font-weight="700" fill="#111">N ↑</text>`);
  return `<svg viewBox="0 0 ${w} ${y + 10}" role="img" aria-label="Schematic grid of camps 1 to 32 coloured by the selected measure">${out.join("")}</svg>
    <div class="legend"><span><i style="background:rgb(220,236,247)"></i>${mapMetric === "rate" ? fmt(lo) + "%" : "low"}</span><span><i style="background:rgb(0,96,154)"></i>${mapMetric === "rate" ? fmt(hi, 0) + "%" : "high (" + fmt(hi) + ")"}</span><span><i style="background:#eee"></i>no projects in this selection</span></div>`;
}
function campInfo(per) {
  if (!mapCamp || !per[mapCamp]) return `<p class="mut">Select a coloured camp to see its projects.</p>
    <h3>Camps with projects</h3>${table([["Camp", r => r[0]], ["Projects", r => r[1].projects.length, "n"], ["Rate", r => r[1].rate == null ? "-" : fmt(r[1].rate, 1) + "%", "n"], ["People", r => fmt(r[1].peopleN), "n"], ["Duplicates", r => fmt(r[1].dup), "n"], ["No-shows", r => fmt(r[1].reps), "n"]],
      Object.entries(per).sort((a, b) => a[0] - b[0]))}`;
  const c = per[mapCamp];
  return `<h2>Camp ${mapCamp}</h2>${kpis([[c.rate == null ? "-" : fmt(c.rate, 1) + "%", "attendance rate"], [fmt(c.peopleN), "individuals reached"], [fmt(c.dup), "duplicates blocked"], [fmt(c.reps), "no-shows replaced"]])}
    <h3>Projects</h3><ul>${c.projects.map(p => `<li>${esc(p.name)} <span class="mut small">(${esc(p.orgs.map(o => ORG[o][1]).join(", "))})</span></li>`).join("")}</ul>
    <button class="link" data-act="campclear">Show all camps</button>`;
}

// ---------- reports ----------
function buildReport(type) {
  const subs = fSubs(), [a, b] = dateRangeIdx(), projs = fProjects();
  if (type === "project") {
    const rows = projs.map(p => { const j = PJ[p.id], s = subs.filter(x => x[1] === j), acc = s.filter(x => x[4] === 0), ppl = new Set(acc.map(x => x[2]));
      let exp = 0; for (let k = a; k <= b; k++) exp += EXP[j][k];
      return {project: p.name, programme: PROG[p.prog], camp: p.camp, expected: exp, present: acc.length, rate: exp ? +(acc.length / exp * 100).toFixed(1) : "", individuals: ppl.size,
        households: new Set([...ppl].map(i => P[i][4])).size, women: [...ppl].filter(i => P[i][2] === "F").length, men: [...ppl].filter(i => P[i][2] === "M").length,
        repeat_blocked: s.filter(x => x[4] === 1).length, household_blocked: s.filter(x => x[4] === 2).length, cross_project_blocked: s.filter(x => x[4] === 3).length, amount_usd: acc.length * p.rate}; });
    return {cols: [["Project", "project"], ["Camp", "camp", 0, 1], ["Expected", "expected", 0, 1], ["Present", "present", 0, 1], ["Rate %", "rate", 1, 1], ["Individuals", "individuals", 0, 1], ["Households", "households", 0, 1], ["Women", "women", 0, 1], ["Men", "men", 0, 1], ["Repeat", "repeat_blocked", 0, 1], ["Household", "household_blocked", 0, 1], ["Cross-project", "cross_project_blocked", 0, 1], ["USD", "amount_usd", 0, 1]], rows};
  }
  if (type === "individual" || type === "payment") {
    const rows = [];
    projs.forEach(p => { const j = PJ[p.id], acc = subs.filter(x => x[1] === j && x[4] === 0), days = new Map(), last = new Map();
      acc.forEach(x => { days.set(x[2], (days.get(x[2]) || 0) + 1); if (!last.has(x[2]) || x[0] > last.get(x[2])) last.set(x[2], x[0]); });
      D.lists[p.id].filter(e => e[4]).forEach(e => { let exp = 0; for (let k = a; k <= b; k++) { const d = D.dates[k]; if (d >= p.start && d <= p.end && d >= e[4] && (!e[5] || e[5] >= d)) exp++; }
        const n = days.get(e[0]) || 0; if (!exp && !n) return; const x = person(e[0]);
        rows.push({individual_id: x.id, name: x.name, family_case_id: x.fam, sex: x.sex, age: x.age, project: p.name, fund_codes: p.cycles.filter(c => c[1] >= F.from.slice(0, 7) && c[1] <= F.to.slice(0, 7)).map(c => c[2]).join(" "),
          days_expected: exp, days_present: n, rate: exp ? +(n / exp * 100).toFixed(1) : "", last_attended: last.has(e[0]) ? D.dates[last.get(e[0])] : "", daily_rate_usd: p.rate, amount_usd: n * p.rate,
          status: e[5] ? `replaced ${e[5]}` : e[3] === 1 ? "called from reserve" : "active"}); }); });
    if (type === "payment") return {cols: [["Individual ID", "individual_id"], ["Name", "name"], ["Family case", "family_case_id"], ["Project", "project"], ["Fund code", "fund_codes"], ["Days", "days_present", 0, 1], ["Rate USD", "daily_rate_usd", 2, 1], ["Amount USD", "amount_usd", 2, 1]], rows: rows.filter(r => r.days_present > 0)};
    return {cols: [["Individual ID", "individual_id"], ["Name", "name"], ["Sex", "sex"], ["Age", "age", 0, 1], ["Project", "project"], ["Expected", "days_expected", 0, 1], ["Present", "days_present", 0, 1], ["Rate %", "rate", 1, 1], ["Last attended", "last_attended"], ["Status", "status"]], rows};
  }
  if (type === "daily") {
    const acc = new Map(); subs.filter(x => x[4] === 0).forEach(x => { const k = x[1] + ":" + x[0]; acc.set(k, (acc.get(k) || 0) + 1); });
    const rows = []; for (let k = a; k <= b; k++) projs.forEach(p => { const j = PJ[p.id], e = EXP[j][k]; if (!e) return; const n = acc.get(j + ":" + k) || 0;
      rows.push({date: D.dates[k], project: p.name, expected: e, present: n, rate: +(n / e * 100).toFixed(1)}); });
    return {cols: [["Date", "date"], ["Project", "project"], ["Expected", "expected", 0, 1], ["Present", "present", 0, 1], ["Rate %", "rate", 1, 1]], rows};
  }
  if (type === "errors") {
    const rows = subs.filter(x => x[4] > 0).map(x => { const p = person(x[2]); return {date: D.dates[x[0]], time: `${String(Math.floor(x[6] / 60)).padStart(2, "0")}:${String(x[6] % 60).padStart(2, "0")}`,
      project: D.projects[x[1]].name, individual_id: p ? p.id : x[7], name: p ? p.name : "", result: ST[x[4]], method: x[5] ? "typed" : "QR", collected_by: D.orgs[x[3]][1]}; });
    return {cols: [["Date", "date"], ["Time", "time"], ["Project", "project"], ["Individual ID", "individual_id"], ["Name", "name"], ["Result", "result"], ["Method", "method"], ["Collected by", "collected_by"]], rows};
  }
  const ids = new Set(projs.map(p => PJ[p.id]));
  const rows = D.reps.filter(r => ids.has(r[0]) && r[1] >= F.from && r[1] <= F.to).map(r => ({date: r[1], project: D.projects[r[0]].name, removed: person(r[2]).id, removed_name: person(r[2]).name,
    replacement: r[3] >= 0 ? person(r[3]).id : "reserve list empty", replacement_name: r[3] >= 0 ? person(r[3]).name : ""}));
  return {cols: [["Date", "date"], ["Project", "project"], ["Removed", "removed"], ["Name", "removed_name"], ["Brought in", "replacement"], ["Name", "replacement_name"]], rows};
}
function downloadCsv() {
  const {rows} = buildReport(report);
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const q = v => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [keys.join(","), ...rows.map(r => keys.map(k => q(r[k])).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], {type: "text/csv"}));
  a.download = `${report}_${F.from}_${F.to}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
}

// ---------- charts after render ----------
const AFTER = {
  overview() {
    const subs = fSubs(), [a, b] = dateRangeIdx(), projs = fProjects();
    const labels = [], present = [], expected = [];
    const acc = new Array(D.dates.length).fill(0); subs.forEach(s => { if (s[4] === 0) acc[s[0]]++; });
    for (let k = a; k <= b; k++) { labels.push(D.dates[k].slice(5)); present.push(acc[k]); expected.push(projs.reduce((t, p) => t + EXP[PJ[p.id]][k], 0)); }
    chart("c-daily", {type: "line", data: {labels, datasets: [{label: "Present", data: present, borderColor: BLUE, backgroundColor: BLUE, pointRadius: 0, borderWidth: 2},
      {label: "Expected", data: expected, borderColor: INK, borderDash: [5, 4], pointRadius: 0, borderWidth: 1.5}]},
      options: {maintainAspectRatio: false, interaction: {mode: "index", intersect: false}, scales: {x: {ticks: {maxTicksLimit: 10}, grid: {display: false}}, y: {beginAtZero: true}}}});
    const ppl = new Set(subs.filter(s => s[4] === 0).map(s => s[2]));
    const fem = AGE_GROUPS.map(() => 0), mal = AGE_GROUPS.map(() => 0);
    ppl.forEach(i => { const g = AGE_GROUPS.findIndex(([, lo, hi]) => AGE[i] >= lo && AGE[i] <= hi); if (P[i][2] === "F") fem[g]++; else mal[g]++; });
    chart("c-pyr", {type: "bar", data: {labels: AGE_GROUPS.map(g => g[0]), datasets: [{label: "Women", data: fem.map(v => -v), backgroundColor: BLUE}, {label: "Men", data: mal, backgroundColor: INK}]},
      options: {indexAxis: "y", maintainAspectRatio: false, scales: {x: {stacked: true, ticks: {callback: v => Math.abs(v)}}, y: {stacked: true, reverse: true, grid: {display: false}}},
        plugins: {tooltip: {callbacks: {label: c => `${c.dataset.label}: ${Math.abs(c.raw)}`}}}}});
    const progs = [...new Set(projs.map(p => p.prog))];
    const byProg = progs.map(g => { const ids = new Set(projs.filter(p => p.prog === g).map(p => PJ[p.id])); const pp = new Set(subs.filter(s => s[4] === 0 && ids.has(s[1])).map(s => s[2]));
      return [pp.size, new Set([...pp].map(i => P[i][4])).size]; });
    chart("c-prog", {type: "bar", data: {labels: progs.map(g => PROG[g]), datasets: [{label: "Individuals", data: byProg.map(x => x[0]), backgroundColor: BLUE}, {label: "Households", data: byProg.map(x => x[1]), backgroundColor: LIGHT}]},
      options: {maintainAspectRatio: false, scales: {x: {grid: {display: false}}, y: {beginAtZero: true}}}});
    const weeks = [], wk = {};
    for (let k = a; k <= b; k++) { const d = new Date(D.dates[k] + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7)); const key = d.toISOString().slice(0, 10); if (!(key in wk)) { wk[key] = weeks.length; weeks.push(key); } }
    const series = [1, 2, 3, 5].map(() => weeks.map(() => 0));
    subs.forEach(s => { const pos = [1, 2, 3, 5].indexOf(s[4]); if (pos < 0) return; const d = new Date(D.dates[s[0]] + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7)); series[pos][wk[d.toISOString().slice(0, 10)]]++; });
    chart("c-block", {type: "bar", data: {labels: weeks.map(w => w.slice(5)), datasets: [["Repeat scan", BLUE], ["Household duplicate", INK], ["Cross-project", LIGHT], ["ID not in registry", GREY]].map(([l, c], k) => ({label: l, data: series[k], backgroundColor: c}))},
      options: {maintainAspectRatio: false, scales: {x: {stacked: true, grid: {display: false}}, y: {stacked: true, beginAtZero: true}}}});
  },
};

// ---------- login ----------
function loginPage() {
  const g = (r) => D.users.filter(u => u[2] === r);
  const deos = D.orgs.filter(o => o[3] === "CP").map(o => D.users.find(u => u[2] === "data_entry" && u[3] === o[0])).filter(Boolean);
  const row = u => `<button class="acct" data-login="${esc(u[0])}"><b>${esc(u[1])}</b><span>${esc(u[0])}</span><span style="grid-column:1/-1">${esc(roleLabel(u))}</span></button>`;
  return `<div class="login"><div>
    <h1>Digital Attendance Management</h1>
    <p>A mini version of the attendance system used for WFP self-reliance, nutrition, engineering and disaster risk reduction projects in Cox's Bazar: ODK Collect scans from Android phones in, duplicates blocked, no-shows replaced from the reserve list, and payments worked out from the days people attended.</p>
    <p class="mut">What you see depends on who you are. WFP admin sees everything. A programme account sees its own projects. A partner organisation sees only the data its own staff collected, across any WFP programme. A data entry operator records attendance.</p>
    <form class="form" data-form="login"><label>Email<input name="email" type="email" required placeholder="name@organisation.example" autocomplete="off"></label><button class="pri" type="submit">Sign in</button></form>
    <p class="small mut">Fictional data from September to November 2022. Portfolio project by Ilhamul Huq, not affiliated with WFP or UNHCR. <a href="https://github.com/IHKashif/digital-attendance-management">Code on GitHub</a></p>
  </div><div>
    <h2>Demo accounts</h2><p class="small mut">Click to sign in.</p>
    <h3 style="margin-top:14px">WFP</h3>${g("wfp_admin").concat(g("wfp_programme")).map(row).join("")}
    <h3 style="margin-top:18px">Partner organisations</h3>${g("cp").map(row).join("")}
    <h3 style="margin-top:18px">Data entry operators</h3>${deos.map(row).join("")}
  </div></div>`;
}

// ---------- data entry rules (same as the pipeline) ----------
function normaliseId(t) {
  const x = String(t || "").trim().toUpperCase().replace(/\s/g, "");
  if (!x) return null;
  const digits = x.startsWith("IND-") ? x.slice(4) : x;
  return /^\d+$/.test(digits) ? "IND-" + String(+digits).padStart(7, "0") : x;
}
function evaluate(pid, date, id) {
  const p = D.projects.find(x => x.id === pid), j = PJ[pid], i = IDX.has(id) ? IDX.get(id) : -1;
  const k = D.dates.indexOf(date);
  if (i < 0) return {i, code: 5, k};
  const e = D.lists[pid].find(y => y[0] === i);
  if (!e) return {i, code: 4, k};
  if (e[2] === 1) return {i, code: 2, k};
  if (e[2] === 2) return {i, code: 3, k};
  if (!e[4] || e[4] > date || (e[5] && e[5] < date)) return {i, code: 4, k};
  if (allSubs().some(s => s[0] === k && s[1] === j && s[2] === i && s[4] === 0)) return {i, code: 1, k};
  return {i, code: 0, k};
}
const REASON = ["Attendance recorded.", "Already recorded for this person today. Repeat scan blocked.", "Blocked: another member of this household is on the list for this project.",
  "Blocked: this person is on another project at the same time.", "Not on the active list for this project on this date.", "This ID is not in the registry. Check the digits."];

// ---------- events ----------
app.addEventListener("click", e => {
  const t = e.target.closest("[data-go],[data-act],[data-login],[data-camp]");
  if (!t) return;
  if (t.dataset.go) { page = t.dataset.go; render(); window.scrollTo(0, 0); return; }
  if (t.dataset.login) { me = t.dataset.login; page = role() === "data_entry" ? "record" : "overview"; resetFilters(); deo = {}; save(); render(); return; }
  if (t.dataset.camp) { mapCamp = +t.dataset.camp; render(); return; }
  const a = t.dataset.act;
  if (a === "logout") { me = null; save(); render(); }
  else if (a === "clearf") { resetFilters(); render(); }
  else if (a === "csv") downloadCsv();
  else if (a === "campclear") { mapCamp = null; render(); }
  else if (a === "scan") {
    const f = app.querySelector("[data-form=record]"); deo.date = f.date.value;
    const p = D.projects.find(x => x.id === deo.proj), L = D.lists[p.id], roll = Math.random();
    let i;
    if (roll < 0.7) {
      const k = D.dates.indexOf(deo.date), j = PJ[p.id], done = new Set(allSubs().filter(s => s[0] === k && s[1] === j && s[4] === 0).map(s => s[2]));
      const act = L.filter(x => x[4] && x[4] <= deo.date && (!x[5] || x[5] >= deo.date)), waiting = act.filter(x => !done.has(x[0]));
      const pool = waiting.length ? waiting : act; i = pool[Math.floor(Math.random() * pool.length)]?.[0];
    }
    else if (roll < 0.85) { const odd = L.filter(x => x[2] !== 0 || !x[4]); i = odd[Math.floor(Math.random() * odd.length)]?.[0]; }
    else { const same = D.people.map((x, k) => k).filter(k => P[k][5] === p.camp); i = same[Math.floor(Math.random() * same.length)]; }
    if (i == null) i = L[0][0];
    const x = person(i);
    deo.qr = JSON.stringify({name: x.name, individual_id: x.id, family_case_id: x.fam, gender: x.sex, date_of_birth: x.dob});
    deo.found = {id: x.id, i, p: x}; render();
  }
  else if (a === "lookup") {
    const f = app.querySelector("[data-form=record]"); deo.date = f.date.value;
    const id = deo.method === "manual" ? normaliseId(f.typed.value) : (deo.qr ? JSON.parse(deo.qr).individual_id : null);
    if (deo.method === "manual") deo.typed = f.typed.value;
    if (!id) { flash = ["Scan a QR code or type an ID first.", "err"]; render(); return; }
    const i = IDX.has(id) ? IDX.get(id) : -1; deo.found = {id, i, p: person(i)}; render();
  }
});
app.addEventListener("change", e => {
  const t = e.target;
  if (t.closest("[data-form=filters]")) {
    const f = t.form; const v = n => f[n] ? f[n].value : "";
    let from = v("from") || F.from, to = v("to") || F.to;
    if (from > to) [from, to] = [to, from];
    const snap = d => { if (D.dates.includes(d)) return d; const after = D.dates.find(x => x >= d); return after || D.dates.at(-1); };
    F = {from: snap(from), to: snap(to) < snap(from) ? snap(from) : snap(to), prog: v("prog"), proj: v("proj"), camp: v("camp"), org: v("org")};
    if (F.proj && F.prog && D.projects.find(p => p.id === F.proj).prog !== F.prog) F.proj = "";
    render(); return;
  }
  if (t.dataset.act === "metric") { mapMetric = t.value; render(); }
  if (t.dataset.act === "report") { report = t.value; render(); }
  if (t.dataset.act === "deoproj") { deo = {proj: t.value, method: deo.method}; render(); }
  if (t.name === "method") { deo.method = t.value; deo.found = null; deo.qr = null; render(); }
});
app.addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.form === "login") {
    const em = f.email.value.trim().toLowerCase();
    if (!user(em)) { app.querySelector("[data-form=login]").insertAdjacentHTML("beforeend", `<p class="note err">No account with ${esc(em)}. Pick one of the demo accounts.</p>`); return; }
    me = em; page = role() === "data_entry" ? "record" : "overview"; resetFilters(); deo = {}; save(); render();
  }
  if (f.dataset.form === "record") {
    const date = f.date.value, p = D.projects.find(x => x.id === f.proj.value);
    if (!D.dates.includes(date) || date < p.start || date > p.end) { flash = ["Pick a working day inside the project's dates (Friday is the weekend).", "err"]; deo.date = date; render(); return; }
    const id = deo.method === "manual" ? normaliseId(f.typed.value) : (deo.qr ? JSON.parse(deo.qr).individual_id : null);
    if (!id) { flash = ["Scan a QR code or type an ID first.", "err"]; render(); return; }
    if (deo.method === "manual") deo.typed = f.typed.value;
    const r = evaluate(p.id, date, id), now = new Date();
    local.push([r.k, PJ[p.id], r.i, D.orgs.findIndex(o => o[0] === scope()), r.code, deo.method === "manual" ? 1 : 0, now.getHours() * 60 + now.getMinutes(), r.i < 0 ? id : null, me]);
    save();
    const x = person(r.i);
    flash = [`${x ? x.name + " (" + x.id + ")" : id}: ${REASON[r.code]}`, r.code === 0 ? "" : "err"];
    deo = {proj: p.id, method: deo.method, date, qr: deo.qr, found: deo.found, typed: deo.typed};
    render();
  }
});

boot().catch(err => { app.innerHTML = `<p style="padding:40px">The data could not be loaded (${esc(err.message)}). If you opened this file directly, serve the docs folder: <code>python -m http.server -d docs</code>.</p>`; });
}
