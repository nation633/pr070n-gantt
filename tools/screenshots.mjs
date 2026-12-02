// Renders every harness scenario in headless Chrome and saves screenshots.
// Usage: node tools/screenshots.mjs [outDir] [layout] [scenario...]
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const outDir = path.resolve(process.argv[2] || path.join(root, "docs", "screenshots"));
const layout = process.argv[3] || "bare";
let only = process.argv.slice(4);
fs.mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu", "--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
const errors = [];
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", e => errors.push(String(e)));
const url = (s) => "file://" + path.join(root, "harness", "index.html") + `?scenario=${s}&layout=${layout}`;
await page.goto(url("overview"));
const all = await page.evaluate(() => window.__scenarios);
if (!only.length) only = all;
const report = [];
let n = 1;
for (const s of only) {
  await page.goto(url(s));
  await page.waitForFunction(() => window.__ready === true, { timeout: 15000 });
  const info = await page.evaluate(() => ({ renderMs: window.__renderMs, events: window.__events.map(e => e[0]), log: window.__log, nodes: document.querySelectorAll("#visual *").length }));
  const file = path.join(outDir, `${String(n++).padStart(2, "0")}_${s}.png`);
  await page.screenshot({ path: file });
  report.push({ scenario: s, file: path.relative(root, file), ...info });
}
fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify({ errors, report }, null, 2));
console.log(JSON.stringify({ errors, report: report.map(r => ({ s: r.scenario, ms: Math.round(r.renderMs), ev: r.events.join(","), nodes: r.nodes, log: r.log.map(l => l[0]).join(",") })) }, null, 1));
await browser.close();
