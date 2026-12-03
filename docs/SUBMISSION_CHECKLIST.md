# AppSource submission checklist: PR070N Gantt 1.0.0.0

✅ = done in this repo · ⬜ = you need to do this · ⚠️ = placeholder to replace

## Account (see PARTNER_CENTER_GUIDE.md)
- ⬜ Work account (Microsoft Entra tenant) created with a business email
- ⬜ Enrolled in the Microsoft AI Cloud Partner Program + the **Microsoft 365 and Copilot** program (formerly the Office Store program)
- ⬜ All verification checks passed (email, identity, employment, business)
- ⬜ Publisher name chosen (e.g. "PR070N")

## Package (.pbiviz)
- ✅ `release/PR070N_Gantt_1.0.0.0.pbiviz`, `release/PR070N_Gantt_1.1.0.0.pbiviz` and `release/PR070N_Gantt_1.1.1.0.pbiviz` and `release/PR070N_Gantt_1.1.2.0.pbiviz`, built with powerbi-visuals-tools 7.2.1, API 5.11.1
- ✅ pbiviz.json: name `pr070nGantt`, displayName `PR070N Gantt by Abenathi`, GUID `pr070nGanttA3F9C2D17B4E4E6A9C51D2E8F0B7A615`, version `1.1.2.0`, description
- ✅ pbiviz.json `supportUrl` = https://github.com/nation633/pr070n-gantt/issues
- ✅ pbiviz.json `author.email` = 56834716+nation633@users.noreply.github.com
- ✅ Icon 20x20 PNG (`assets/icon.png`)
- ✅ `npm run lint` / `npm run eslint`: 0 problems
- ✅ `npm audit`: 0 vulnerabilities
- ✅ `pbiviz package --certification-audit`: "No external requests found"
- ✅ privileges: [] (no web access, downloads or local storage)
- ✅ Rendering events, landing page, high contrast, keyboard focus, context menu, tooltips, selection, highlights, localization, warning icon

## Sample report (.pbix), required
- ⬜ Build `PR070N_Gantt_Sample.pbix` in Power BI Desktop (USER_GUIDE section 6). It must work offline and include a "Hints" page.

## Listing assets
- ✅ Logo: `assets/appsource/logo_300x300.png` (PNG, exactly 300x300)
- ✅ Screenshots, PNG, exactly 1366x768, each under 1 MB, with explanatory callouts:
  - `assets/appsource/screenshot1_overview.png`
  - `assets/appsource/screenshot2_conditional_formatting.png`
  - `assets/appsource/screenshot3_custom_labels.png`
  - `assets/appsource/screenshot4_grouping.png`
  - `assets/appsource/screenshot5_scale.png`
- ⬜ Optional: retake the screenshots inside Power BI Desktop once the .pbix exists. Reviewers like seeing the real canvas.
- ⬜ Optional video URL (https)

## URLs (all must start with https://)
- ⬜ Privacy policy: publish `docs/PRIVACY_POLICY.md`
- ⬜ Support page: publish `docs/SUPPORT_PAGE.md`
- ⬜ EULA: choose **Standard contract** (Microsoft Power BI visuals contract) in Partner Center. You don't need your own file.

## Listing text (paste into Partner Center)

**Name:** PR070N Gantt by Abenathi

**Summary (short):** A fast Gantt chart with progress, milestones, dependency arrows, collapsible groups, icons, data labels and conditional formatting.

**Description:**
> PR070N Gantt turns a simple task table into a clear project timeline.
>
> - Tasks with start and end dates and a % complete fill
> - Milestones as diamonds (start = end or a flag field)
> - Finish-to-start dependency arrows from a Predecessors column
> - Collapsible groups by phase, category or owner, with summary bars
> - Today line and Fit / Day / Week / Month zoom right on the visual
> - Icons (flag, star, warning, check... or emoji) driven by a field or DAX measure
> - Custom data labels: name, progress, duration, dates or any field, with display units and prefix/suffix
> - Conditional formatting (fx) for bar, progress, milestone, label and icon colors
> - Tooltips, cross-filtering, context menu, keyboard navigation and high contrast
> - Renders thousands of tasks smoothly. Works fully offline, with no external calls.
>
> Fields: Task, Start date, End date, plus optional Task ID, Group, Progress %, Milestone flag, Predecessors, Icon, Custom label, Tooltips.

**Search keywords:** Gantt; project; timeline; schedule; roadmap; milestones

**Categories:** Data visualization / Productivity (choose whatever Partner Center offers)

## Partner Center offer steps
- ⬜ Marketplace offers > Microsoft 365 and Copilot > + New offer > **Power BI visual**
- ⬜ Upload the .pbiviz + .pbix > Listings > Availability (Free) > Legal (Standard contract) > Review and publish
- ⬜ Leave *Request certification* off for v1 (optional later; see PARTNER_CENTER_GUIDE section D)

## After approval
- New visuals appear on AppSource within hours, and in Desktop/Service after roughly 10-14 days.
- For updates, **keep the same GUID** and raise the version (e.g. 1.0.1.0) in both `pbiviz.json` and `package.json`.
- Don't remove or rename existing `capabilities.json` objects or properties. That would break existing reports.
