// Feeds the visual DataViews shaped like real Power BI Desktop output (table mapping) and checks what is drawn.
// Covers date, datetime, text and numeric dates, date hierarchy, a DAX measure for Progress and failure diagnostics.
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const shotDir = path.join(root, "docs", "screenshots");
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.setViewport({ width: 1100, height: 520 });
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
await page.goto("file://" + path.join(root, "harness", "index.html") + "?scenario=empty&w=1100&h=520");
await page.waitForFunction(() => window.__ready === true);
const caseNames = await page.evaluate(() => {
  const D = (y, m, d, h) => new Date(y, m - 1, d, h || 0);
  const names = ["Data warehouse refresh", "Customer portal", "Risk dashboard", "Mobile onboarding", "Reporting automation", "Access review"];
  const teams = ["Platform", "Digital", "Platform", "Digital", "Analytics", "Analytics"];
  const starts = [D(2026, 10, 12), D(2026, 11, 2), D(2026, 11, 16), D(2026, 11, 23), D(2026, 12, 1), D(2026, 12, 7)];
  const ends = [D(2026, 11, 27), D(2026, 12, 18), D(2026, 12, 11), D(2027, 1, 15), D(2026, 12, 24), D(2027, 1, 8)];
  const prog = [0.9, 0.45, 0.7, 0.1, 0.35, 0];
  const col = (name, roles, type, measure) => ({ displayName: name, queryName: "T." + name, roles, type, isMeasure: !!measure, index: 0 });
  // Table dataView like Desktop: columns carry roles, rows are arrays of cells.
  const table = (cols, rows) => ({ metadata: { columns: cols }, table: { columns: cols.map((c, i) => Object.assign({}, c, { index: i })), rows, identity: rows.map((r, i) => ({ key: "k" + i })) } });
  const base = (startCols, startVals, endCols, endVals) => {
    const cols = [col("ProjectName", { task: true }, { text: true }), col("Team", { group: true }, { text: true })]
      .concat(startCols, endCols, [col("Elapsed Progress %", { progress: true }, { numeric: true }, true)]);
    const rows = names.map((n, i) => [n, teams[i]].concat(startVals(i), endVals(i), [prog[i]]));
    return table(cols, rows);
  };
  const dateCol = (n, role, dt) => col(n, { [role]: true }, dt ? { dateTime: true } : { text: true });
  const fmt2 = n => String(n).padStart(2, "0");
  const cases = {
    "date columns + measure (user case)": base([dateCol("Date Received", "start", true)], i => [starts[i]], [dateCol("Business Deadline", "end", true)], i => [ends[i]]),
    "datetime values with time": base([dateCol("Date Received", "start", true)], i => [new Date(starts[i].getTime() + 9.5 * 3600e3)], [dateCol("Business Deadline", "end", true)], i => [new Date(ends[i].getTime() + 17 * 3600e3)]),
    "text dd/mm/yyyy": base([dateCol("Date Received", "start")], i => [fmt2(starts[i].getDate()) + "/" + fmt2(starts[i].getMonth() + 1) + "/" + starts[i].getFullYear()], [dateCol("Business Deadline", "end")], i => [fmt2(ends[i].getDate()) + "/" + fmt2(ends[i].getMonth() + 1) + "/" + ends[i].getFullYear()]),
    "text yyyy/mm/dd and ISO datetime": base([dateCol("Date Received", "start")], i => [starts[i].getFullYear() + "/" + fmt2(starts[i].getMonth() + 1) + "/" + fmt2(starts[i].getDate())], [dateCol("Business Deadline", "end")], i => [ends[i].getFullYear() + "-" + fmt2(ends[i].getMonth() + 1) + "-" + fmt2(ends[i].getDate()) + "T00:00:00"]),
    "text '15 Jan 2026' and 'January 15, 2026'": base([dateCol("Date Received", "start")], i => [starts[i].getDate() + " " + starts[i].toLocaleString("en-US", { month: "short" }) + " " + starts[i].getFullYear()], [dateCol("Business Deadline", "end")], i => [ends[i].toLocaleString("en-US", { month: "long" }) + " " + ends[i].getDate() + ", " + ends[i].getFullYear()]),
    "numbers: yyyymmdd and Excel serial": base([dateCol("Date Received", "start")], i => [starts[i].getFullYear() * 10000 + (starts[i].getMonth() + 1) * 100 + starts[i].getDate()], [dateCol("Business Deadline", "end")], i => [Math.round((ends[i].getTime() - Date.UTC(1899, 11, 30)) / 864e5 - 0.08)]),
    "epoch seconds and ms": base([dateCol("Date Received", "start")], i => [Math.floor(starts[i].getTime() / 1000)], [dateCol("Business Deadline", "end")], i => [ends[i].getTime()]),
    "date hierarchy (Year/Quarter/Month/Day) for start": base(
      [col("Date Received Year", { start: true }, { integer: true }), col("Date Received Quarter", { start: true }, { text: true }), col("Date Received Month", { start: true }, { text: true }), col("Date Received Day", { start: true }, { integer: true })],
      i => [starts[i].getFullYear(), "Qtr " + (Math.floor(starts[i].getMonth() / 3) + 1), starts[i].toLocaleString("en-US", { month: "long" }), starts[i].getDate()],
      [dateCol("Business Deadline", "end", true)], i => [ends[i]]),
    "only Task + Start + End bound": table([col("ProjectName", { task: true }, { text: true }), dateCol("Start", "start", true), dateCol("End", "end", true)], names.map((n, i) => [n, starts[i], ends[i]])),
    "blank group/progress and a bad row": base([dateCol("Date Received", "start")], i => [i === 2 ? null : starts[i]], [dateCol("Business Deadline", "end")], i => [i === 2 ? null : ends[i]]),
    "end before start": base([dateCol("Date Received", "start", true)], i => [ends[i]], [dateCol("Business Deadline", "end", true)], i => [starts[i]]),
    "progress 0-100": (() => { const v = base([dateCol("Date Received", "start", true)], i => [starts[i]], [dateCol("Business Deadline", "end", true)], i => [ends[i]]); v.table.rows.forEach((r, i) => { r[r.length - 1] = prog[i] * 100; }); return v; })(),
    "FAIL: unreadable start text": base([dateCol("Date Received", "start")], i => ["not a date " + i], [dateCol("Business Deadline", "end")], i => ["??"]),
    "FAIL: all dates blank": base([dateCol("Date Received", "start", true)], i => [null], [dateCol("Business Deadline", "end", true)], i => [null]),
    "FAIL: zero rows": table([col("ProjectName", { task: true }, { text: true }), dateCol("Start", "start", true)], []),
    "Task only (asks for dates)": table([col("ProjectName", { task: true }, { text: true })], names.map(n => [n])),
    "Start/End without Task": table([dateCol("Start", "start", true), dateCol("End", "end", true)], starts.map((s, i) => [s, ends[i]])),
    "nothing bound -> landing": { metadata: { columns: [] } }
  };
  window.__cases = cases;
  return Object.keys(cases);
});
const shots = { "date columns + measure (user case)": "17_desktop_dates.png", "date hierarchy (Year/Quarter/Month/Day) for start": "18_desktop_hierarchy.png", "FAIL: unreadable start text": "19_desktop_diagnostic.png" };
const results = {};
for (const name of caseNames) {
  results[name] = await page.evaluate(n => {
    window.__events = []; window.__log = [];
    window.__visual.update({ dataViews: [window.__cases[n]], viewport: { width: 1100, height: 480 }, type: 2 });
    const vis = document.getElementById("visual");
    const text = sel => { const e = vis.querySelector(sel); return e && getComputedStyle(e).display !== "none" ? e.textContent : null; };
    const chartShown = getComputedStyle(vis.querySelector(".gantt-scroller")).display !== "none";
    const w = window.__log.filter(l => l[0] === "warning").slice(-1).map(l => l[2])[0] || null;
    return {
      events: window.__events.map(e => e[0]).join(","),
      tasks: chartShown ? vis.querySelectorAll("g.task").length : 0,
      groups: chartShown ? vis.querySelectorAll("g.lrow[role=button]").length : 0,
      geom: chartShown ? [...vis.querySelectorAll("g.task .bar")].map(b => Math.round(+b.getAttribute("x")) + ":" + Math.round(+b.getAttribute("width"))).sort().join(",") : "",
      landing: !!text(".gantt-landing"), diag: text(".gantt-diag"), warn: w
    };
  }, name);
  if (shots[name]) { await new Promise(r => setTimeout(r, 200)); await page.screenshot({ path: path.join(shotDir, shots[name]) }); }
}
fs.writeFileSync(path.join(root, "docs", "desktop-tests.json"), JSON.stringify({ errors, results }, null, 2));
let bad = 0;
const expectTasks = {
  "date columns + measure (user case)": 6, "datetime values with time": 6, "text dd/mm/yyyy": 6, "text yyyy/mm/dd and ISO datetime": 6,
  "text '15 Jan 2026' and 'January 15, 2026'": 6, "numbers: yyyymmdd and Excel serial": 6, "epoch seconds and ms": 6,
  "date hierarchy (Year/Quarter/Month/Day) for start": 6, "only Task + Start + End bound": 6, "blank group/progress and a bad row": 5,
  "end before start": 6, "progress 0-100": 6
};
for (const [k, r] of Object.entries(results)) {
  const exp = expectTasks[k];
  const ok = exp !== undefined ? (r.tasks === exp && !r.landing && !r.diag && r.events === "started,finished") : (k.startsWith("nothing") ? r.landing : (!!r.diag && !r.landing && r.tasks === 0));
  if (!ok) bad++;
  console.log((ok ? "PASS " : "FAIL ") + k + " -> tasks=" + r.tasks + " groups=" + r.groups + " landing=" + r.landing + (r.diag ? " diag=" + r.diag : "") + (r.warn ? " warn=" + r.warn : ""));
}
// Parsed dates must give the same bars as the plain Date baseline (day-level tolerance of 1px*zoom is not needed: same pixels).
const baseGeom = results["date columns + measure (user case)"].geom;
for (const k of ["text dd/mm/yyyy", "text yyyy/mm/dd and ISO datetime", "text '15 Jan 2026' and 'January 15, 2026'", "numbers: yyyymmdd and Excel serial", "epoch seconds and ms", "date hierarchy (Year/Quarter/Month/Day) for start"]) {
  const same = results[k].geom === baseGeom;
  if (!same) bad++;
  console.log((same ? "PASS " : "FAIL ") + "same bars as Date baseline: " + k + (same ? "" : "\n   " + results[k].geom + "\n   " + baseGeom));
}
console.log("errors:", JSON.stringify(errors));
await browser.close();
process.exit(bad || errors.length ? 1 : 0);
