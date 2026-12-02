# Changelog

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
