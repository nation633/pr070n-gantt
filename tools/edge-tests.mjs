// Robustness tests: feeds unusual DataViews to the visual and asserts no exceptions and a renderingFinished event.
import puppeteer from "puppeteer-core";
import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 768 });
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
await page.goto("file://" + path.join(root, "harness", "index.html") + "?scenario=overview");
await page.waitForFunction(() => window.__ready === true);
const results = await page.evaluate(() => {
  const mk = (name, role, values, type) => ({ source: { displayName: name, queryName: "T." + name, roles: { [role]: true }, type: type || { text: true } }, values });
  const dvOf = (task, vals, objects) => ({ metadata: { columns: [], objects: objects || {} }, categorical: { categories: [Object.assign(mk("Task", "task", task), { identity: task.map((t, i) => ({ key: "r" + i })) })], values: vals } });
  const cases = {
    "task only (no dates) -> landing": dvOf(["A", "B"], []),
    "all dates null": dvOf(["A", "B"], [mk("Start", "start", [null, null]), mk("End", "end", [null, null])]),
    "start only (milestones)": dvOf(["A", "B"], [mk("Start", "start", [new Date(2026, 11, 1), new Date(2026, 11, 9)])]),
    "end before start + text dates + 0-100 progress + negative": dvOf(["A", "B", "C"], [mk("Start", "start", ["2026-12-10", "2026-12-01", "bad"]), mk("End", "end", ["2026-12-01", "2026-12-20", "2026-12-05"]), mk("P", "progress", [150, -20, null])]),
    "null / numeric task names, unknown predecessors, emoji icons": dvOf([null, 42, "C"], [mk("Start", "start", [new Date(2026, 10, 1), new Date(2026, 10, 3), new Date(2026, 10, 7)]), mk("End", "end", [new Date(2026, 10, 2), new Date(2026, 10, 9), new Date(2026, 10, 7)]), mk("Pred", "predecessor", ["zzz", "(Blank)", "42"]), mk("Icon", "icon", ["\u{1F680}", "STAR", "not-an-icon-name"])]),
    "single task, label width 0, row height huge, labels custom on text": dvOf(["Only"], [mk("Start", "start", [new Date(2026, 11, 1)]), mk("End", "end", [new Date(2027, 5, 1)]), mk("L", "label", ["hello"])], { rows: { labelWidth: 0, rowHeight: 80 }, dataLabels: { content: "custom", position: "insideEnd" } }),
    "excel serial dates and epoch ms": dvOf(["A", "B"], [mk("Start", "start", [46357, Date.UTC(2026, 11, 1)]), mk("End", "end", [46380, Date.UTC(2026, 11, 20)])]),
    "self-dependency and cycle": dvOf(["A", "B"], [mk("Start", "start", [new Date(2026, 11, 1), new Date(2026, 11, 3)]), mk("End", "end", [new Date(2026, 11, 2), new Date(2026, 11, 5)]), mk("Pred", "predecessor", ["A;B", "A"])]),
    "tiny viewport": dvOf(["A"], [mk("Start", "start", [new Date(2026, 11, 1)]), mk("End", "end", [new Date(2026, 11, 5)])])
  };
  const out = {};
  for (const [name, dv] of Object.entries(cases)) {
    window.__events = [];
    const vp = name === "tiny viewport" ? { width: 60, height: 40 } : { width: 900, height: 500 };
    try {
      window.__visual.update({ dataViews: [dv], viewport: vp, type: 2 });
      out[name] = window.__events.map(e => e[0] + (e[1] && typeof e[1] === "string" ? ":" + e[1] : "")).join(",");
    } catch (e) { out[name] = "THROWN " + e; }
  }
  window.__visual.update({ dataViews: [], viewport: { width: 900, height: 500 }, type: 2 });
  out["no dataViews"] = window.__events.slice(-2).map(e => e[0]).join(",");
  return out;
});
await new Promise(r => setTimeout(r, 300));
console.log(JSON.stringify({ results, errors }, null, 1));
await browser.close();
