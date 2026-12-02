# Test report: 1.0.0.0 (2 Dec 2026, local box)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass |
| `npm run lint` (eslint-plugin-powerbi-visuals recommended) | 0 problems |
| `npm run eslint` (certification command) | 0 problems |
| `npm audit` | 0 vulnerabilities |
| `pbiviz package --certification-audit` | "No external requests found in the visual." |
| `pbiviz package` | Build completed successfully. No warnings (localization added). The optional features left unused are Analytics pane, drill-down, fetch more data, file download, launch URL, local storage and modal dialog. All are deliberately unused, and none are required for this visual. pbiviz's text check also lists *Conditional Formatting*, because minification renames `createDataViewWildcardSelector`, but conditional formatting is implemented (settings.ts). |
| Package size | ~30 KB (.pbiviz) |
| Bundle scan | no eval / Function / fetch / XMLHttpRequest / WebSocket / localStorage. The only URLs are XML namespace strings inside d3. |

## Harness scenarios (docs/screenshots/)
01 overview · 02 day zoom · 03 month zoom · 04 fit · 05 group by owner with collapsed groups · 06 conditional formatting · 07 custom labels · 08 inside labels · 09 icons in task list · 10 selection + tooltip · 11 highlight · 12 high contrast · 13 keyboard focus · 14 landing page · 15 2,000 tasks

Every scenario fired renderingStarted and then renderingFinished, with no console errors.

## Edge cases (tools/edge-tests.mjs)
All of these ended with started,finished and no errors: task only, all dates null, start-only milestones, end before start, text dates, progress 150 and -20, null and numeric task names, unknown predecessors, emoji icons, label width 0, custom text label inside end, Excel serial and epoch dates, self-dependency and cycles, a 60x40 viewport, and no dataViews.

## Performance (tools/perf.mjs, headless Chrome, 1366x768)
| Rows | update() | Scroll frame (median / p95 across 2 rAFs) | DOM nodes |
| --- | --- | --- | --- |
| 2,000 | 18 ms | 33.3 / 33.6 ms (= 2 frames at 60 Hz, no dropped frames) | ~650 |
| 10,000 | 46 ms | 33.3 / 33.7 ms | ~720 |
