// Renders assets/src/*.svg to the PNG sizes required by pbiviz (20x20 icon) and AppSource (300x300 logo).
import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const jobs = [
  { src: "assets/src/logo.svg", out: "assets/appsource/logo_300x300.png", w: 300, h: 300 },
  { src: "assets/src/icon.svg", out: "assets/icon.png", w: 20, h: 20 },
  { src: "assets/src/icon.svg", out: "assets/src/icon_preview_200.png", w: 200, h: 200 }
];
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage();
for (const j of jobs) {
  await page.setViewport({ width: j.w, height: j.h, deviceScaleFactor: 1 });
  const svg = fs.readFileSync(path.join(root, j.src), "utf8").replace(/width="\d+" height="\d+"/, `width="${j.w}" height="${j.h}"`);
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.screenshot({ path: path.join(root, j.out), omitBackground: true, clip: { x: 0, y: 0, width: j.w, height: j.h } });
  console.log("wrote", j.out);
}
await browser.close();
