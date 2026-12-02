// Produces the AppSource listing screenshots (exactly 1366x768 PNG, < 1 MB) with feature callouts.
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = path.join(root, "assets", "appsource");
fs.mkdirSync(out, { recursive: true });

// target: [selector, index] or {x,y}; bubble: [left, top] in page px.
const shots = [
  { file: "screenshot1_overview.png", scenario: "overview", callouts: [
    { text: "Day / Week / Month zoom right on the visual", target: [".gantt-btn.active", 0], bubble: [420, 14], w: 380 },
    { text: "Finish-to-start dependency arrows", target: ["path.dep", 1], bubble: [250, 640] },
    { text: "Milestones as diamonds", target: ["g.task path.milestone:not([display])", 2], bubble: [1110, 470] },
    { text: "Progress % fill", target: ["g.task rect.progress:not([display])", 6], bubble: [560, 580] },
    { text: "Today line", target: ["g.today rect", 0], bubble: [1000, 170] } ] },
  { file: "screenshot2_conditional_formatting.png", scenario: "cf", callouts: [
    { text: "Conditional formatting (fx): color bars, milestones, icons and labels by rules or field values", target: ["g.task rect.bar", 9], bubble: [760, 600], w: 330 },
    { text: "Bundled icons (flag, star, warning, check...) or emoji from a field or DAX measure", target: ["g.task g.icon path", 6], bubble: [880, 300], w: 300 } ] },
  { file: "screenshot3_custom_labels.png", scenario: "labels", callouts: [
    { text: "Custom data labels: any field or measure, display units, prefix/suffix, font and fx color", target: ["g.task text.label", 6], bubble: [800, 440], w: 330 } ] },
  { file: "screenshot4_grouping.png", scenario: "owner", callouts: [
    { text: "Group by category or owner. Click a header to collapse; summary bars show the span and weighted progress", target: ["g.lrow", 0], bubble: [330, 560], w: 360 } ] },
  { file: "screenshot5_scale.png", scenario: "large", callouts: [
    { text: "2,000+ tasks with smooth, virtualised scrolling. Tooltips, cross-filtering, keyboard navigation and high contrast built in", target: ["g.lrow", 0], bubble: [700, 420], w: 380 } ] }
];

const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
const results = [];
for (const s of shots) {
  await page.goto("file://" + path.join(root, "harness", "index.html") + `?scenario=${s.scenario}&layout=listing`);
  await page.waitForFunction(() => window.__ready === true);
  const missing = await page.evaluate((callouts) => {
    const miss = [];
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "1366"); svg.setAttribute("height", "768");
    svg.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;z-index:20";
    document.body.appendChild(svg);
    for (const c of callouts) {
      let tx, ty;
      if (Array.isArray(c.target)) {
        const els = document.querySelectorAll(c.target[0]);
        const el = els[c.target[1]];
        if (!el) { miss.push(c.target[0]); continue; }
        const r = el.getBoundingClientRect(); tx = r.left + r.width / 2; ty = r.top + r.height / 2;
      } else { tx = c.target.x; ty = c.target.y; }
      const b = document.createElement("div");
      b.textContent = c.text;
      b.style.cssText = `position:absolute;left:${c.bubble[0]}px;top:${c.bubble[1]}px;max-width:${c.w || 240}px;background:#252423;color:#fff;font:600 14px 'Segoe UI',Arial,sans-serif;line-height:1.35;padding:9px 13px;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.25);z-index:21`;
      document.body.appendChild(b);
      const br = b.getBoundingClientRect();
      const bx = Math.max(br.left, Math.min(tx, br.right)), by = Math.max(br.top, Math.min(ty, br.bottom));
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", bx); line.setAttribute("y1", by); line.setAttribute("x2", tx); line.setAttribute("y2", ty);
      line.setAttribute("stroke", "#252423"); line.setAttribute("stroke-width", "2");
      svg.appendChild(line);
      const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      dot.setAttribute("cx", tx); dot.setAttribute("cy", ty); dot.setAttribute("r", "5");
      dot.setAttribute("fill", "#fff"); dot.setAttribute("stroke", "#252423"); dot.setAttribute("stroke-width", "2.5");
      svg.appendChild(dot);
    }
    return miss;
  }, s.callouts);
  const file = path.join(out, s.file);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 1366, height: 768 } });
  results.push({ file: path.relative(root, file), kb: Math.round(fs.statSync(file).size / 1024), missing });
}
console.log(JSON.stringify(results, null, 1));
await browser.close();
