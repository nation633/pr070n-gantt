# Changelog

## 1.1.0.0 (2026-12-02)

Status-tracker design refresh. Every 1.0 feature (fx, icons, data labels, selection, keyboard, high contrast) is kept.

- New data roles: **Owner**, **Status**, **Deadline** and **Days left** (override).
- Left grid columns: Project / Task, Owner, Status (coloured pills) and Days left (`Nd`, `-Nd` when overdue, `—` when complete; orange/red at the at-risk threshold, default 4 days).
- Group header rows draw a light teal band across the grid and timeline. They collapse with ▾/▸.
- Bars are coloured by status (In Progress, Testing, Overdue, Completed; names and colours are configurable, with fx). The darker part shows time elapsed (or progress, depending on *Shading mode*), and the lighter tint shows the time remaining. The % label is centred in white in the darker part.
- Indicators:
  - deadline diamond
  - completed check badge
  - overdue extension: red diamond, a dashed line to today and a red "!" marker
  - at-risk warning triangle
- Today marker is a dark dashed line with a dark green TODAY pill. The header shows months above weeks, with weekly gridlines.
- Bottom legend with status dots, indicator keys, the dependency arrow and the shading note. Toggle it in the format pane (*Legend*).
- New format cards: Status, Grid columns, Indicators, Legend.
- Owner, Status, Deadline, Days left and Time elapsed added to tooltips.
- New sample: `sample-data/reference_tasks.csv`, plus harness scenario `ref`.

## 1.0.0.0 (2026-12-02)

First release.

- Tasks with start and end dates, an inclusive end date option, and sorting by start date or data order.
- Progress fill. 0-1 and 0-100 values are detected automatically.
- Milestones: start equals end, or a Milestone flag field. Shown as diamonds, with an optional default icon.
- Finish-to-start dependency arrows from a Predecessors field. References match a Task ID first, then a Task name.
- Collapsible groups (category, owner, phase) with summary bars that show the span and duration-weighted progress.
- Today line, plus Fit / Day / Week / Month zoom in the format pane and on the visual's toolbar.
- Bundled SVG icons and emoji, from an Icon field or measure. The icon can sit at the bar start, the bar end, inside the bar, or in the task list.
- Data labels with a choice of content (name, progress, duration, dates, or a custom field), position, font, display units, decimals and a prefix/suffix template.
- Conditional formatting (fx) for bar color, progress color, milestone color, data label color and icon color.
- Tooltips, including the Tooltips field and report page tooltips. Also cross-filter selection, context menu, highlight support, keyboard navigation, high contrast mode, a landing page, a warning icon for rows that can't be drawn, rendering events and localization (en-US).
- Only visible rows are rendered, so 10,000 rows still scroll at 60 fps in the test harness.
