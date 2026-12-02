# PR070N Gantt: user guide

## 1. Fields

| Field well | Required | What to put in it |
| --- | --- | --- |
| Task | Yes | Task name. Use one row per task. If two tasks share a name, add a Task ID. |
| Start date | Yes* | A date or date/time column, or text in ISO format (2026-12-01). Choose the plain date field, not the *Date Hierarchy*. |
| End date | Yes* | Same rules as Start date. If you leave it empty, or it equals Start, the row is drawn as a milestone. |
| Task ID | No | A unique ID that Predecessors can refer to, e.g. T01. |
| Group (category / owner) | No | Phase, category, owner, workstream and so on. Creates collapsible group rows. |
| Progress % | No | 0-1 or 0-100. The scale is detected automatically: if any value is above 1, it is read as 0-100. |
| Milestone flag | No | Marks a milestone when it is true, 1, yes, y or x. |
| Predecessors | No | IDs or names of tasks that must finish first, e.g. `T03;T05`. Separate them with commas, semicolons or `\|`. |
| Icon | No | An icon name or an emoji. See section 4. A DAX measure works well here. |
| Custom label | No | Any text or number to show as the data label when Data labels > Content = *Custom label field*. |
| Tooltips | No | Extra fields to show in the tooltip. Report page tooltips are supported too. |

\*You need at least one of Start date or End date.

Rows with no dates are hidden. A warning icon in the visual header tells you how many were hidden, and also lists predecessor references that couldn't be matched.

## 2. Using the visual

- **Zoom:** use the toolbar's Fit / Day / Week / Month buttons. Your choice is saved in the report, the same as Format > Timeline > Zoom.
- **Today:** scrolls back to today's date.
- **Groups:** click a group header (▼/▶) to collapse or expand it, or use *Collapse all* / *Expand all*.
- **Select:** click a bar or a task name to cross-filter other visuals. Ctrl-click (or Shift-click) adds more tasks. Click an empty area, or press Esc, to clear.
- **Right-click:** opens the Power BI context menu (drill through, include/exclude, and so on).
- **Keyboard:** Tab into the chart. Then:
  - ↑/↓ move between rows, and PgUp/PgDn/Home/End jump.
  - ←/→ scroll the timeline.
  - Enter or Space selects a task or toggles a group.
  - Shift+F10 or the Menu key opens the context menu.
  - Esc clears the selection.
- **Scroll:** use the mouse wheel or trackpad to move vertically. Shift+wheel, or a horizontal trackpad swipe, moves along the timeline.

## 3. Format pane reference

**Timeline:** Zoom; Show zoom toolbar; Show today line; Today line color; Gridlines; Shade weekends (applies when zoomed to day or week); End date is inclusive (on by default, so Mon-Fri covers 5 full days).

**Bars:** Color by group (uses the report theme palette); Bar color (fx); Show progress fill; Progress color (fx; leave empty for an automatic darker shade); Milestone color (fx); Bar height (% of row); Corner radius.

**Rows & task list:** Row height; Task list width (0 hides the list); Font (family, size, bold, italic, underline); Text color; Sort tasks by (start date or data order); Group rows on/off; Sort groups by (name, earliest start, data order); Group header background; Group summary bar.

**Data labels:** On/off; Position (inside start, inside end, outside left, outside right); Content; Font; Color (fx); Display units, Decimal places and Prefix/suffix (for the custom label field; `#` stands for the value, e.g. `R #` or `# hrs`). If a label doesn't fit inside its bar, it moves outside automatically. Inside labels pick black or white text automatically for contrast.

**Icons:** On/off; Position (bar start, bar end, inside bar, task list); Size; Icon color (fx); Default milestone icon (none, flag, star, check).

**Dependency arrows:** On/off; Arrow color; Line width.

## 4. Icons

These names are built in (not case-sensitive): `flag`, `star`, `warning`, `check`, `circle`, `cross`, `arrow`, `up`, `down`, `clock`, `info`, `diamond`, `person`.

These aliases also work: done/complete/ok → check; risk/at risk/alert → warning; blocked/late/error/x → cross; pending/waiting → clock; increase → up; decrease → down; priority/important → star; owner/user → person; goal → flag.

Any other value of up to 3 characters, such as an emoji (🚀 ✅ ⚠️) or a symbol (★), is drawn as text. All icons are bundled in the visual, and nothing is downloaded.

**KPI-style icon rules with a measure.** Power BI's fx dialog only controls colors, so choose icons with a measure like this one:

```DAX
Task Icon =
VAR p = MAX ( Tasks[Progress] )
VAR e = MAX ( Tasks[End] )
RETURN
    SWITCH (
        TRUE (),
        p >= 100, "check",
        e < TODAY (), "cross",
        MAX ( Tasks[Status] ) = "At risk", "warning",
        "circle"
    )
```

## 5. Conditional formatting (fx)

Open Format > Bars > **Bar color** > **fx**. The same steps work for Progress color, Milestone color, Data labels > Color and Icons > Icon color.

- **Rules:** for example, *Progress* is 1 → green; *Progress* is between 0 and 0.5 → amber.
- **Gradient:** color by a numeric field, such as Budget or float days.
- **Field value:** use a measure that returns a hex color:

```DAX
Status Color =
SWITCH (
    MAX ( Tasks[Status] ),
    "Done", "#1AAB40",
    "On track", "#118DFF",
    "At risk", "#D9B300",
    "Late", "#D64550",
    "#A19F9D"
)
```

When fx is active for the bar color, it takes priority over *Color by group*.

## 6. Building the sample report (.pbix) for AppSource

AppSource needs a sample .pbix that works offline. Power BI Desktop is Windows-only, so you have to build it yourself. It takes about 15 minutes:

1. Open Power BI Desktop and choose **Get data > Text/CSV** > `sample-data/project_tasks.csv`. Check that Start and End are typed as *Date* and Progress as *Whole number*. Click **Load**, then rename the table to `Tasks`.
2. Add the two measures from sections 4 and 5 (`Task Icon` and `Status Color`).
3. Import the visual (Visualizations > ... > Import a visual from a file > the .pbiviz).
4. **Page 1 "Overview":** add the Gantt with all the fields from the README quick start, Group = Phase, Zoom = Week. Add a slicer on Owner and a card showing average Progress.
5. **Page 2 "Conditional formatting":** add a copy of the Gantt with *Color by group* off, Bar color fx = Field value → `Status Color`, Icon = `Task Icon`, Icon color fx = `Status Color`, and Data labels content = Task name + progress.
6. **Page 3 "Labels & owners":** Group = Owner, Data labels = Custom label field (Budget), Display units = Thousands, Prefix/suffix = `R #`.
7. **Page 4 "Hints":** add a text box with tips: use the plain date field rather than the Date Hierarchy; add Task IDs for dependencies; zoom from the toolbar; a measure can drive the icons.
8. Save the file as `PR070N_Gantt_Sample.pbix`. Then **File > Options > Current file > Data load**, and make sure the report doesn't refresh from a web source. A CSV import is embedded once it's loaded, but check the report still opens with the CSV moved somewhere else.

## 7. Limits and tips

- Up to 30,000 rows are loaded (Power BI data reduction window). Rendering stays smooth because only visible rows are drawn.
- Only finish-to-start arrows are drawn in v1.
- Each task row is one bar. To show several bars on one line (for example, by resource), give the tasks the same Group and collapse it to see the summary bar.
- Dates are shown in the report locale and the viewer's local time zone.


## Status tracker fields (1.1)

| Field well | Purpose |
|---|---|
| Owner | Shown in the Owner column and tooltip. |
| Status | Text such as In Progress / Testing / Overdue / Completed. Synonyms are recognised: Done, Late, QA, UAT, Active, On track. Drives bar and pill colours. |
| Deadline | Optional. Draws the deadline diamond; defaults to End. Overdue = not completed and deadline before today. |
| Days left | Optional numeric override for the Days left column. |

Format pane:

- **Status**: names and colours per state, plus pill colour (fx).
- **Grid columns**: show/width per column, at-risk threshold and colours.
- **Indicators**: deadline diamond, completed check, overdue extension, at-risk warning.
- **Bars → Shading mode**: time elapsed (default), progress or none.
- **Legend**: show, show note, font size.


## Troubleshooting: nothing is drawn

| Message | What to do |
|---|---|
| Landing page ("Add a field to Task") | No field is bound yet. |
| Task is not bound | Add a field to **Task**. |
| Add a field to Start date and/or End date | Bind at least one date field. |
| Start/End date values could not be read as dates (sample value shown) | Change the column type to Date in Power Query, or bind the plain date column. Text such as `15/01/2026`, `2026-01-15`, `15 Jan 2026` is accepted. |
| The bound fields returned no rows | Check report, page and visual filters. |

Tips:

- Bind the plain date column. If Power BI adds a Date Hierarchy (Year, Quarter, Month, Day), the visual rebuilds the date from the levels, but the plain field is exact.
- Progress can be a column or a DAX measure (0-1 or 0-100).
- Each distinct combination of the bound fields is one row. Add a Task ID if two tasks share a name.
- After a data refresh, if the chart is blank, remove and re-add Start date and End date.
