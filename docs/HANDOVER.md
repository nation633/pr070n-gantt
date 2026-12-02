# Handover: PR070N Gantt

## How it works

```
Power BI DataView (categorical)
  └─ model.ts  buildModel()  → tasks[], groups[], links[]
       - maps columns by role (category = Task; Start/End/Progress/... bound as values)
       - parses dates (Date, ISO text, epoch ms, Excel serial), progress scale (0-1 vs 0-100)
       - milestones, inclusive end (+1 day), predecessor resolution (ID first, then name)
       - fx results: categories[0].objects[i].{bars,dataLabels,icons}.<prop>.solid.color
  └─ visual.ts update()
       - populate formatting model (settings.ts), palette (normal / high contrast)
       - buildRows() flattens groups + tasks, honouring the collapsed state
       - layout(): time domain, px/day for the zoom level, sizer size, initial scroll
       - renderAll(): only rows in the viewport (+2 overscan) are joined with d3
```

**Virtualization.** `.gantt-scroller` (overflow: auto) contains `.gantt-sizer`, which has the full content width and height. The SVG is `position: sticky; top: 0; left: 0`, so it always covers the viewport. Every scroll event schedules one `requestAnimationFrame` re-render, and coordinates are computed relative to scrollTop/scrollLeft. The DOM stays at about 600-700 nodes whether the data has 26 rows or 10,000.

**Conditional formatting.** Color pickers in settings.ts use `instanceKind: ConstantOrRule` and the `dataViewWildcard` selector (InstancesAndTotals). The constant value comes from metadata objects. Rule results arrive per row on the category column objects and override the constant.

**Selection.** Selection IDs are created with `withCategory(taskColumn, rowIndex)`. `syncSelection()` keeps a key set, which also restores bookmarks via `getSelectionIds()`. Rows that aren't selected or highlighted get 35% opacity.

**Security.** All text goes through `.text()` or `textContent`. The toolbar and landing page are built with createElement. There are no network APIs. d3-selection's unused `.html()` method is present in the bundle but never called.

## Release process
1. Bump `version` in `pbiviz.json` (visual.version and the root version) and in `package.json`. Use four parts: 1.0.1.0.
2. Run `npm run lint`, `npm audit`, `pbiviz package --certification-audit` and `pbiviz package`.
3. Run `npm run harness`, `node tools/edge-tests.mjs` and `node tools/screenshots.mjs`, and look at the screenshots.
4. Copy `dist/*.pbiviz` to `release/PR070N_Gantt_<version>.pbiviz`, update CHANGELOG.md, and commit.
5. Partner Center: open the offer and upload the new package (and .pbix if it changed). **Never change the GUID.**

Don't rename or remove properties in `capabilities.json`, because existing reports depend on them. Only add new ones.

## Testing
- `harness/`: a mock host (selection, tooltips, palette, persistProperties, localization, warning icon) plus a DataView builder from the sample CSV. Scenarios are listed in README.
- `tools/edge-tests.mjs`: unusual inputs. Every case must end with `started,finished` and produce no console errors.
- `tools/perf.mjs`: render and scroll timings for 2k and 10k rows.
- The harness doesn't cover: the real Power BI format pane UI, the fx dialog, report page tooltips, or the drill-through context menu. Test these in Power BI Desktop with the sample .pbix before you submit.

## Ideas for v1.1
- Start-to-start and finish-to-finish dependencies (e.g. `T03SS+2`).
- Several bars per row (resource view) and a baseline bar (planned vs actual).
- `fetchMoreData` for more than 30k rows; drill-down hierarchy for groups.
- Persist the collapsed groups in the report.
- More languages in `stringResources/`.
