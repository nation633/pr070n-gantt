# PR070N Gantt: Support

Thanks for using PR070N Gantt by Abenathi for Power BI.

## Getting started
1. Add the visual from AppSource (Power BI: Visualizations > ... > Get more visuals > search "PR070N Gantt").
2. Put fields in **Task**, **Start date** and **End date**. Everything else is optional: Task ID, Group, Progress %, Milestone flag, Predecessors, Icon, Custom label, Tooltips.
3. Use the toolbar to zoom (Fit / Day / Week / Month) and click group headers to collapse them.

## Frequently asked questions
**My bars don't appear.** Make sure Start and End use the plain date field, not the *Date Hierarchy*. Rows with no dates are hidden, and the warning icon in the visual header says how many.

**Dependency arrows are missing.** Predecessors must contain Task IDs (or exact task names) separated by commas or semicolons. If you use IDs, also add the Task ID field. Arrows to tasks inside a collapsed group are hidden.

**Progress shows 100% for everything.** If your values are 0-100, that's fine, because the scale is detected automatically. If they are fractions stored as text, convert the column to a number.

**How do I color bars by status?** Format > Bars > Bar color > **fx**. Use rules, a gradient, or *Field value* with a measure that returns a hex color.

**Can icons change based on a KPI?** Yes. Put a DAX measure in the **Icon** field that returns an icon name (check, warning, cross, flag, star, circle, up, down, clock, info, arrow, diamond, person) or an emoji.

**Does the visual send my data anywhere?** No. It makes no network calls. See the privacy policy.

## Contact
- Open an issue at https://github.com/nation633/pr070n-gantt/issues
- Please include your Power BI version (Desktop or Service), the visual version (1.1.2.0) and, if you can, a screenshot or a sample .pbix with dummy data.
- We aim to reply within 3 business days.

## Release notes
- **1.1.2.0:** Visualizations pane name is now PR070N Gantt by Abenathi.
- **1.1.1.0:** Power BI Desktop fix: table data mapping, robust date parsing, and a diagnostic message when nothing can be drawn.
- **1.1.0.0:** status-tracker design (owner/status/days grid, status bars, indicators, legend).
- **1.0.0.0:** first release.
