// Measures initial render and scroll re-render cost with the 2,000-task dataset (and a 10,000-row synthetic copy).
import puppeteer from "puppeteer-core";
import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--allow-file-access-from-files"] });
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 768 });
const results = {};
for (const mult of [1, 5]) {
  await page.goto("file://" + path.join(root, "harness", "index.html") + "?scenario=large&mult=" + mult);
  await page.waitForFunction(() => window.__ready === true);
  const r = await page.evaluate(async (mult) => {
    // Re-run update with a multiplied dataset to test 10k rows.
    const dv = window.__dv;
    if (mult > 1) {
      const cat = dv.categorical.categories[0];
      const n = cat.values.length;
      const rep = (a) => { const o = []; for (let k = 0; k < mult; k++) for (let i = 0; i < n; i++) o.push(a[i]); return o; };
      cat.values = rep(cat.values).map((v, i) => v + " #" + i);
      cat.identity = cat.values.map((v, i) => ({ key: "row" + i }));
      dv.categorical.values.forEach(c => { c.values = rep(c.values); });
    }
    const vis = document.getElementById("visual");
    const t0 = performance.now();
    window.__visual.update({ dataViews: [dv], viewport: { width: vis.clientWidth, height: vis.clientHeight }, type: 2 });
    const updateMs = performance.now() - t0;
    const sc = vis.querySelector(".gantt-scroller");
    const times = [];
    for (let i = 0; i < 60; i++) {
      sc.scrollTop += 400; sc.scrollLeft += 15;
      const a = performance.now();
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      times.push(performance.now() - a);
    }
    times.sort((x, y) => x - y);
    return { rows: dv.categorical.categories[0].values.length, updateMs: Math.round(updateMs), frameMedianMs: Math.round(times[30] * 10) / 10, frameP95Ms: Math.round(times[57] * 10) / 10, domNodes: vis.querySelectorAll("*").length };
  }, mult);
  results["x" + mult] = r;
}
console.log(JSON.stringify(results, null, 1));
await browser.close();
