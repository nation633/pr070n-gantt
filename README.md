# PR070N Gantt by Abenathi: a custom visual for Power BI

PR070N Gantt by Abenathi is a fast, offline Gantt chart visual for Power BI. It is being prepared for submission to AppSource (the Power BI visuals marketplace).

![Overview](assets/appsource/screenshot1_overview.png)

## Features

| Area | What you get |
| --- | --- |
| Tasks | Start and end dates. End dates can be treated as inclusive or exclusive. Sort tasks by start date or by data order. |
| Progress | A darker fill shows % complete. 0-1 and 0-100 values are detected automatically. |
| Milestones | A diamond is drawn when start equals end, or when a Milestone flag field is true. You can add an optional default icon. |
| Dependencies | Finish-to-start arrows from a Predecessors field (comma or semicolon list of Task IDs or names). |
| Grouping | Collapsible group rows by category, owner or phase. Each group gets a summary bar and a weighted % complete. "Expand all" and "Collapse all" are on the toolbar. |
| Timeline | A today line, weekend shading, and Fit / Day / Week / Month zoom from the format pane or the on-visual toolbar. |
| Icons | 13 bundled SVG icons, or any emoji, from an Icon field or a DAX measure (KPI-style rules). Place them at the bar start, the bar end, inside the bar, or in the task list. |
| Data labels | Choose the content (task name, progress, duration, dates, start, end, name + progress, or a custom field or measure), position, font, color, display units, decimals and a prefix/suffix template. |
| Conditional formatting | The fx button works for bar color, progress color, milestone color, data label color and icon color. You can use rules, a gradient or a field value. |
| Interaction | Tooltips (default fields, the Tooltips field and report page tooltips), cross-filter selection (Ctrl-click to multi-select), the context menu, highlights from other visuals, and bookmarks. |
| Accessibility | Keyboard navigation (arrow keys, PgUp/PgDn, Home/End, Enter, Esc, Shift+F10), ARIA labels, and high contrast mode. |
| Performance | Only the rows in view are rendered. 10,000 tasks still scroll at 60 fps in the harness, and the package is about 30 KB. |
| Safety | No network calls, no `eval`, and no `innerHTML` with data. `privileges: []` is set. `pbiviz package --certification-audit` passes. |

## Quick start (Power BI Desktop)

1. Download `release/PR070N_Gantt_1.1.2.0.pbiviz`, or the same file from the [v1.1.2.0 GitHub release](https://github.com/nation633/pr070n-gantt/releases/tag/v1.1.2.0).
2. In Power BI Desktop, open the Visualizations pane, choose **...**, then **Import a visual from a file**, and pick the file.
3. Load `sample-data/project_tasks.csv`. Then fill the field wells: **Task** = Task, **Task ID** = TaskID, **Group** = Phase, **Start date** = Start, **End date** = End, **Progress %** = Progress, **Milestone flag** = Milestone, **Predecessors** = Predecessors, **Icon** = Icon, **Custom label** = Budget, **Tooltips** = Owner, Status, Notes.
4. If Power BI adds a *Date Hierarchy* to Start or End, open the field's dropdown and pick the plain date field instead.

The full guide is in [docs/USER_GUIDE.md](docs/USER_GUIDE.md).

## Build from source

Requirements: Node.js 18 or later (tested with 24) and `npm i -g powerbi-visuals-tools` (tested with 7.2.1).

```bash
npm install
npm run lint                 # ESLint with eslint-plugin-powerbi-visuals
pbiviz package               # writes dist/<guid>.1.1.2.0.pbiviz
pbiviz package --certification-audit
pbiviz start                 # dev server for Power BI service Developer Visual
```

Local test harness (no Power BI needed):

```bash
pbiviz package && npm run harness        # copies .tmp/drop into harness/build
(cd tools && npm install)                # puppeteer-core, uses /usr/bin/google-chrome
node tools/screenshots.mjs               # 15 scenario screenshots into docs/screenshots
node tools/listing.mjs                   # AppSource screenshots (1366x768) into assets/appsource
node tools/edge-tests.mjs                # robustness tests (unusual data)
node tools/perf.mjs                      # 2k / 10k row render and scroll timings
node tools/render-assets.mjs             # icon.png (20x20) and logo_300x300.png from assets/src/*.svg
```

To open the harness by hand, use `harness/index.html?scenario=overview`. The available scenarios are overview, day, month, fit, owner, cf, labels, inside, iconlist, selection, highlight, highcontrast, keyboard, empty and large.

## Project layout

```
src/visual.ts        rendering, interaction, keyboard, tooltips, selection
src/model.ts         DataView -> task model (dates, progress, milestones, groups, links, fx colors)
src/settings.ts      formatting model (format pane cards, fx-enabled color pickers)
src/icons.ts         bundled icon paths and name aliases
capabilities.json    data roles, mapping, objects, feature flags
stringResources/     localization (en-US)
harness/             mock Power BI host and DataView builder for local testing
tools/               screenshot, listing, asset, perf and edge-case scripts
sample-data/         project_tasks.csv (26 tasks), large_2000_tasks.csv, generate.py
assets/              icon.png (20x20), appsource/ logo + screenshots, src/ SVG sources
docs/                user guide, Partner Center guide, checklist, privacy, support, handover, test report
release/             the packaged .pbiviz for submission
```

## License

MIT. See [LICENSE](LICENSE). For the AppSource EULA, use Microsoft's standard Power BI visuals contract (see docs/SUBMISSION_CHECKLIST.md).


## What's new in 1.1.2.0

The name shown in Power BI's Visualizations pane is now **PR070N Gantt by Abenathi**.

## What's new in 1.1.1.0

Fix for Power BI Desktop: the visual no longer shows the landing page when Task, Start date and End date are bound. The data mapping is now a table (so a Progress measure can sit alongside grouping and date columns), dates are parsed more robustly, and if nothing can be drawn a message names the field that failed. See the CHANGELOG and `docs/USER_GUIDE.md` (troubleshooting).

## What's new in 1.1.0.0

- Status-tracker layout: Owner, Status pill and Days left columns.
- Status-coloured bars with elapsed shading and deadline/overdue/completed/at-risk indicators.
- TODAY pill and a bottom legend.

Bind **Owner**, **Status** and (optionally) **Deadline**. See `docs/screenshots/ref_match.png` and the CHANGELOG.
