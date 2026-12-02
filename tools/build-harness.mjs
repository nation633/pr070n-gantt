// Copies the compiled visual and sample CSVs into harness/ so the local test page works from file://.
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const drop = path.join(root, ".tmp", "drop");
const out = path.join(root, "harness", "build");
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(path.join(drop, "visual.js"), path.join(out, "visual.js"));
fs.copyFileSync(path.join(drop, "visual.css"), path.join(out, "visual.css"));
const csv = (f) => fs.readFileSync(path.join(root, "sample-data", f), "utf8");
fs.writeFileSync(path.join(out, "data.js"),
  "window.SAMPLE_CSV = " + JSON.stringify(csv("project_tasks.csv")) + ";\n" +
  "window.REF_CSV = " + JSON.stringify(csv("reference_tasks.csv")) + ";\n" +
  "window.LARGE_CSV = " + JSON.stringify(csv("large_2000_tasks.csv")) + ";\n");
console.log("harness build ready:", out);
