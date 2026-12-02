/*
 *  PR070N Gantt - Power BI custom visual
 *  Copyright (c) PR070N. MIT License.
 *
 *  Rendering strategy (performance first):
 *  - One SVG sized to the viewport, pinned with position: sticky inside a scroll container whose
 *    "sizer" child has the full content size. Only rows and time ticks inside the viewport are
 *    rendered (row virtualisation), so 10k+ tasks scroll smoothly.
 *  - All text is set through textContent (d3 .text()), never innerHTML. No network access.
 */
"use strict";

import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import { select, Selection } from "d3-selection";
import { timeDay, timeMonday, timeMonth, timeYear, TimeInterval } from "d3-time";
import "./../style/visual.less";

import { GanttSettingsModel, ZOOM_ITEMS } from "./settings";
import { buildModel, GanttModel, GanttTask, GanttGroup, DAY_MS, StatusKey, StatusNames } from "./model";
import { ICON_PATHS, ResolvedIcon } from "./icons";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import IVisualEventService = powerbi.extensibility.IVisualEventService;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ISelectionId = powerbi.visuals.ISelectionId;
import VisualTooltipDataItem = powerbi.extensibility.VisualTooltipDataItem;

type AnySel = Selection<any, any, any, any>;

interface Row {
    kind: "group" | "task";
    group?: GanttGroup;
    task?: GanttTask;
    key: string;
}

interface Palette {
    highContrast: boolean;
    foreground: string;
    background: string;
    selected: string;
    text: string;
    subtleText: string;
    grid: string;
    stripe: string;
    weekend: string;
    headerBg: string;
    groupBg: string;
}

interface GridColumn {
    key: "task" | "owner" | "status" | "days";
    title: string;
    x: number;
    w: number;
}

interface TickPlan {
    top: TimeInterval;
    topFmt: Intl.DateTimeFormat;
    bottom: TimeInterval;
    bottomFmt: (d: Date) => string;
}

const TOOLBAR_H = 30;
const HEADER_H = 44;
const LEGEND_H = 30;
let instanceCounter = 0;

export class Visual implements IVisual {
    private host: IVisualHost;
    private events: IVisualEventService;
    private selectionManager: ISelectionManager;
    private formattingSettingsService: FormattingSettingsService;
    private settings: GanttSettingsModel;

    private root: HTMLElement;
    private toolbar: HTMLDivElement;
    private scroller: HTMLDivElement;
    private sizer: HTMLDivElement;
    private landing: HTMLDivElement;
    private diag: HTMLDivElement;
    private legend: HTMLDivElement;
    private columns: GridColumn[] = [];
    private todayMs = Date.now();
    private svg: AnySel;
    private layers: { [name: string]: AnySel } = {};

    private model: GanttModel | null = null;
    private rows: Row[] = [];
    private rowIndexByTask = new Map<GanttTask, number>();
    private collapsed = new Set<string>();
    private selectedKeys = new Set<string>();
    private zoom = "week";
    private lastZoomApplied = "";
    private lastDomainKey = "";
    private pxPerMs = 1;
    private t0 = 0;
    private t1 = 0;
    private viewW = 0;
    private viewH = 0;
    private labelW = 220;
    private rowH = 28;
    private rafPending = false;
    private focusRow = -1;
    private hasFocus = false;
    private palette: Palette;
    private groupColors = new Map<string, string>();
    private fmtCache = new Map<string, Intl.DateTimeFormat>();
    private uid: string;
    private loc: powerbi.extensibility.ILocalizationManager;

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.events = options.host.eventService;
        this.selectionManager = options.host.createSelectionManager();
        this.formattingSettingsService = new FormattingSettingsService();
        this.root = options.element;
        this.loc = options.host.createLocalizationManager();
        this.uid = "pr070n-gantt-" + (++instanceCounter);

        const container = document.createElement("div");
        container.className = "gantt-root";
        this.root.appendChild(container);

        this.toolbar = document.createElement("div");
        this.toolbar.className = "gantt-toolbar";
        this.toolbar.setAttribute("role", "toolbar");
        this.toolbar.setAttribute("aria-label", this.t("Toolbar_Aria", "Gantt zoom"));
        container.appendChild(this.toolbar);

        this.scroller = document.createElement("div");
        this.scroller.className = "gantt-scroller";
        this.scroller.tabIndex = 0;
        this.scroller.setAttribute("role", "grid");
        this.scroller.setAttribute("aria-label", this.t("Chart_Aria", "Gantt chart. Arrow keys move between rows, Enter selects or expands, Escape clears."));
        container.appendChild(this.scroller);

        this.sizer = document.createElement("div");
        this.sizer.className = "gantt-sizer";
        this.scroller.appendChild(this.sizer);

        this.svg = select(this.sizer).append("svg").attr("class", "gantt-svg");
        const defs = this.svg.append("defs");
        defs.append("clipPath").attr("id", this.uid + "-chart").append("rect").attr("class", "clip-chart");
        defs.append("clipPath").attr("id", this.uid + "-head").append("rect").attr("class", "clip-head");
        defs.append("marker")
            .attr("id", this.uid + "-arrow")
            .attr("viewBox", "0 0 10 10").attr("refX", 9).attr("refY", 5)
            .attr("markerWidth", 7).attr("markerHeight", 7).attr("orient", "auto-start-reverse")
            .append("path").attr("d", "M0,0 L10,5 L0,10 z").attr("class", "arrow-head");

        const chart = this.svg.append("g").attr("class", "chart").attr("clip-path", `url(#${this.uid}-chart)`);
        this.layers.bg = chart.append("g").attr("class", "layer-bg");
        this.layers.groupBars = chart.append("g").attr("class", "layer-groups");
        this.layers.todayLine = chart.append("g").attr("class", "layer-today-line");
        this.layers.deps = chart.append("g").attr("class", "layer-deps");
        this.layers.bars = chart.append("g").attr("class", "layer-bars");
        this.layers.today = chart.append("g").attr("class", "layer-today");
        this.layers.header = this.svg.append("g").attr("class", "layer-header");
        this.layers.headerBg = this.layers.header.append("g").attr("class", "layer-header-bg");
        this.layers.headerTicks = this.layers.header.append("g").attr("clip-path", `url(#${this.uid}-head)`);
        this.layers.list = this.svg.append("g").attr("class", "layer-list");
        this.layers.corner = this.svg.append("g").attr("class", "layer-corner");

        this.legend = document.createElement("div");
        this.legend.className = "gantt-legend";
        container.appendChild(this.legend);

        this.landing = document.createElement("div");
        this.landing.className = "gantt-landing";
        container.appendChild(this.landing);
        this.diag = document.createElement("div");
        this.diag.className = "gantt-diag";
        this.diag.setAttribute("role", "alert");
        container.appendChild(this.diag);
        this.buildLanding();

        this.scroller.addEventListener("scroll", () => this.scheduleRender(), { passive: true });
        this.scroller.addEventListener("keydown", (e) => this.onKeyDown(e));
        this.scroller.addEventListener("focus", () => {
            this.hasFocus = true;
            if (this.focusRow < 0 && this.rows.length) {
                this.focusRow = 0;
            }
            this.scheduleRender();
        });
        this.scroller.addEventListener("blur", () => { this.hasFocus = false; this.scheduleRender(); });

        // Clicking empty space clears the selection; right-click on empty space opens the visual context menu.
        this.svg.on("click", () => {
            if (this.allowInteractions()) {
                this.selectionManager.clear().then(() => this.syncSelection([]));
            }
        });
        this.svg.on("contextmenu", (event: MouseEvent) => {
            this.selectionManager.showContextMenu({}, { x: event.clientX, y: event.clientY });
            event.preventDefault();
        });

        this.selectionManager.registerOnSelectCallback((ids: ISelectionId[]) => this.syncSelection(ids));
    }

    public update(options: VisualUpdateOptions): void {
        this.events.renderingStarted(options);
        try {
            const dataView = options.dataViews && options.dataViews[0];
            this.settings = this.formattingSettingsService.populateFormattingSettingsModel(GanttSettingsModel, dataView);
            this.palette = this.buildPalette();
            this.zoom = String(this.settings.timeline.zoom.value ? this.settings.timeline.zoom.value.value : "week");

            this.model = buildModel(dataView, this.host, {
                endInclusive: this.settings.timeline.endInclusive.value,
                sortBy: String(this.settings.rows.sortBy.value ? this.settings.rows.sortBy.value.value : "start"),
                groupSort: String(this.settings.rows.groupSort.value ? this.settings.rows.groupSort.value.value : "name"),
                todayMs: this.todayMs = Date.now(),
                atRiskDays: Math.max(0, this.settings.grid.atRiskDays.value),
                statusNames: this.statusNames()
            });
            this.applyFormattingPaneVisibility();

            const empty = !this.model || this.model.tasks.length === 0;
            this.landing.style.display = !this.model ? "flex" : "none";
            this.showDiagnostic(this.model && empty ? this.model.diagnostic || "No tasks could be drawn from the bound fields." : null);
            this.scroller.style.display = empty ? "none" : "block";
            this.toolbar.style.display = !empty && this.settings.timeline.showToolbar.value ? "flex" : "none";
            this.legend.style.display = !empty && this.settings.legend.show.value ? "flex" : "none";
            this.viewW = Math.max(50, options.viewport.width);
            this.viewH = Math.max(50, options.viewport.height);
            if (empty) {
                this.events.renderingFinished(options);
                return;
            }

            this.groupColors.clear();
            for (const g of this.model.groups) {
                this.groupColors.set(g.key, this.host.colorPalette.getColor(g.key).value);
            }

            this.showDataWarnings();
            this.requestMoreData(dataView);
            this.syncSelection(this.selectionManager.getSelectionIds() as ISelectionId[], false);
            this.buildRows();
            this.buildToolbar();
            this.buildLegend();
            this.layout();
            this.renderAll();
            this.events.renderingFinished(options);
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            this.landing.style.display = "none";
            this.scroller.style.display = "none";
            this.showDiagnostic("The visual could not draw the data: " + msg);
            this.events.renderingFailed(options, msg);
        }
    }

    /** Shows a short explanation in place of the chart (null hides it). Text only, never HTML. */
    private showDiagnostic(text: string | null): void {
        const d = this.diag;
        while (d.firstChild) {
            d.removeChild(d.firstChild);
        }
        if (!text) {
            d.style.display = "none";
            return;
        }
        const title = document.createElement("div");
        title.className = "diag-title";
        title.textContent = this.t("Diag_Title", "PR070N Gantt: nothing to draw yet");
        const body = document.createElement("div");
        body.className = "diag-body";
        body.textContent = text;
        d.appendChild(title);
        d.appendChild(body);
        d.style.display = "flex";
    }

    /** Large datasets arrive in segments; ask the host for the next one after the first render. */
    private requestMoreData(dataView: powerbi.DataView | undefined): void {
        try {
            if (dataView && dataView.metadata && dataView.metadata.segment && this.host.fetchMoreData) {
                this.host.fetchMoreData(true);
            }
        } catch (e) {
            // Non-fatal: the rows received so far stay on screen.
        }
    }

    public getFormattingModel(): powerbi.visuals.FormattingModel {
        return this.formattingSettingsService.buildFormattingModel(this.settings);
    }

    // ---------------------------------------------------------------- setup helpers

    /** Localised string with an English fallback (stringResources/<locale>/resources.resjson). */
    private t(key: string, fallback: string): string {
        const v = this.loc ? this.loc.getDisplayName(key) : "";
        return v && v !== key ? v : fallback;
    }

    /** Uses the host warning icon (visual header) to explain rows that could not be drawn. */
    private showDataWarnings(): void {
        const m = this.model;
        const unresolved = m.tasks.reduce((n, t) => n + t.predecessors.length, 0) - m.links.length;
        const parts: string[] = [];
        if (m.skipped > 0) {
            parts.push(m.skipped + " " + this.t("Warn_NoDates", "task(s) have no start or end date and are hidden."));
        }
        if (unresolved > 0) {
            parts.push(unresolved + " " + this.t("Warn_Links", "predecessor reference(s) did not match a Task ID or Task name."));
        }
        for (const note of m.notes || []) {
            parts.push(note);
        }
        if (parts.length && this.host.displayWarningIcon) {
            this.host.displayWarningIcon(this.t("Warn_Title", "Some data could not be shown"), parts.join(" "));
        }
    }

    private allowInteractions(): boolean {
        const caps = this.host.hostCapabilities;
        return !caps || caps.allowInteractions !== false;
    }

    private buildPalette(): Palette {
        const cp = this.host.colorPalette;
        if (cp && cp.isHighContrast) {
            const fg = cp.foreground.value;
            const bg = cp.background.value;
            return {
                highContrast: true, foreground: fg, background: bg, selected: cp.foregroundSelected.value,
                text: fg, subtleText: fg, grid: fg, stripe: bg, weekend: bg, headerBg: bg, groupBg: bg
            };
        }
        return {
            highContrast: false, foreground: "#252423", background: "#FFFFFF", selected: "#252423",
            text: this.settings.rows.fontColor.value.value || "#252423", subtleText: "#6B7280", grid: "#E8EAED",
            stripe: "#FFFFFF", weekend: "#F7F7F7", headerBg: "#FFFFFF",
            groupBg: this.settings.rows.groupHeaderFill.value.value || "#F3F2F1"
        };
    }

    private applyFormattingPaneVisibility(): void {
        const m = this.model;
        const s = this.settings;
        s.bars.progressFill.visible = !m || m.hasProgress;
        s.bars.showProgress.visible = !m || m.hasProgress;
        s.rows.showGroups.visible = !m || m.hasGroups;
        s.rows.groupHeaderFill.visible = !m || m.hasGroups;
        s.rows.groupSummaryBar.visible = !m || m.hasGroups;
        s.rows.groupSort.visible = !m || m.hasGroups;
        s.bars.colorByGroup.visible = !m || m.hasGroups;
        s.timeline.todayColor.visible = s.timeline.showToday.value;
        const custom = !!s.dataLabels.content.value && s.dataLabels.content.value.value === "custom";
        s.dataLabels.displayUnits.visible = custom;
        s.dataLabels.formatString.visible = custom;
        s.grid.showOwner.visible = !m || m.hasOwner;
        s.grid.ownerWidth.visible = (!m || m.hasOwner) && s.grid.showOwner.value;
        s.grid.showStatus.visible = !m || m.hasStatus;
        s.grid.statusWidth.visible = (!m || m.hasStatus) && s.grid.showStatus.value;
        s.grid.daysWidth.visible = s.grid.showDaysLeft.value;
    }

    private buildLanding(): void {
        const svg = select(this.landing).append("svg").attr("class", "landing-art").attr("viewBox", "0 0 120 60");
        const bars: [number, number, number, string][] = [[8, 6, 40, "#118DFF"], [30, 20, 50, "#12239E"], [60, 34, 44, "#E66C37"]];
        for (const b of bars) {
            svg.append("rect").attr("x", b[0]).attr("y", b[1]).attr("width", b[2]).attr("height", 10).attr("rx", 3).attr("fill", b[3]);
        }
        svg.append("path").attr("d", "M110 44 l7 7 l-7 7 l-7 -7z").attr("fill", "#6B007B");
        const title = document.createElement("div");
        title.className = "landing-title";
        title.textContent = this.t("Landing_Title", "PR070N Gantt");
        const sub = document.createElement("div");
        sub.className = "landing-sub";
        sub.textContent = this.t("Landing_Sub", "Plan and track work on a timeline.");
        const list = document.createElement("ol");
        const steps = [
            this.t("Landing_Step1", "Add a field to Task."),
            this.t("Landing_Step2", "Add Start date and End date (same date, or a Milestone flag, draws a milestone)."),
            this.t("Landing_Step3", "Optional: Group, Progress %, Predecessors, Icon, Custom label and Tooltips.")
        ];
        for (const s of steps) {
            const li = document.createElement("li");
            li.textContent = s;
            list.appendChild(li);
        }
        this.landing.appendChild(title);
        this.landing.appendChild(sub);
        this.landing.appendChild(list);
    }

    private buildToolbar(): void {
        const tb = this.toolbar;
        while (tb.firstChild) {
            tb.removeChild(tb.firstChild);
        }
        const addBtn = (label: string, title: string, pressed: boolean | null, onClick: () => void) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "gantt-btn" + (pressed ? " active" : "");
            b.textContent = label;
            b.title = title;
            if (pressed !== null) {
                b.setAttribute("aria-pressed", String(pressed));
            }
            b.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
            tb.appendChild(b);
        };
        for (const item of ZOOM_ITEMS) {
            const v = String(item.value);
            const label = this.t("Zoom_" + v, v === "fit" ? "Fit" : String(item.displayName));
            addBtn(label, this.t("Zoom_Title", "Zoom") + ": " + label, this.zoom === v, () => this.setZoom(v));
        }
        const sep = document.createElement("span");
        sep.className = "gantt-sep";
        tb.appendChild(sep);
        addBtn(this.t("Today", "Today"), this.t("Today_Title", "Scroll to today"), null, () => this.scrollToTime(Date.now(), 0.33));
        if (this.model && this.model.hasGroups && this.settings.rows.showGroups.value) {
            const allCollapsed = this.model.groups.every(g => this.collapsed.has(g.key));
            addBtn(allCollapsed ? this.t("Expand_All", "Expand all") : this.t("Collapse_All", "Collapse all"), this.t("Expand_Title", "Expand or collapse all groups"), null, () => {
                if (allCollapsed) {
                    this.collapsed.clear();
                } else {
                    this.model.groups.forEach(g => this.collapsed.add(g.key));
                }
                this.relayout();
            });
        }
    }

    private relayout(): void {
        this.buildRows();
        this.buildToolbar();
        this.layout();
        this.renderAll();
    }

    private setZoom(z: string): void {
        this.zoom = z;
        const item = ZOOM_ITEMS.find(i => i.value === z);
        if (item) {
            this.settings.timeline.zoom.value = item;
        }
        this.buildToolbar();
        this.layout();
        this.renderAll();
        // Persist so the choice survives reloads (also mirrors the Format pane > Timeline > Zoom option).
        this.host.persistProperties({ merge: [{ objectName: "timeline", selector: null, properties: { zoom: z } }] });
    }

    private buildRows(): void {
        const m = this.model;
        const rows: Row[] = [];
        this.rowIndexByTask.clear();
        if (m.hasGroups && this.settings.rows.showGroups.value) {
            for (const g of m.groups) {
                rows.push({ kind: "group", group: g, key: "g:" + g.key });
                if (!this.collapsed.has(g.key)) {
                    for (const t of g.tasks) {
                        this.rowIndexByTask.set(t, rows.length);
                        rows.push({ kind: "task", task: t, key: "t:" + t.index });
                    }
                }
            }
        } else {
            for (const t of m.tasks) {
                this.rowIndexByTask.set(t, rows.length);
                rows.push({ kind: "task", task: t, key: "t:" + t.index });
            }
        }
        this.rows = rows;
        if (this.focusRow >= rows.length) {
            this.focusRow = rows.length - 1;
        }
    }

    // ---------------------------------------------------------------- layout

    /** Left grid columns. Widths shrink proportionally when they would take more than 65% of the visual. */
    private buildColumns(): GridColumn[] {
        const g = this.settings.grid;
        const m = this.model;
        const cols: GridColumn[] = [];
        const taskW = Math.max(0, this.settings.rows.labelWidth.value);
        if (taskW <= 0) {
            return cols;
        }
        cols.push({ key: "task", title: g.taskTitle.value || this.t("Col_Task", "Project / Task"), x: 0, w: taskW });
        if (m && m.hasOwner && g.showOwner.value) {
            cols.push({ key: "owner", title: m.columnNames.owner || this.t("Col_Owner", "Owner"), x: 0, w: g.ownerWidth.value });
        }
        if (m && m.hasStatus && g.showStatus.value) {
            cols.push({ key: "status", title: m.columnNames.status || this.t("Col_Status", "Status"), x: 0, w: g.statusWidth.value });
        }
        if (g.showDaysLeft.value) {
            cols.push({ key: "days", title: this.t("Col_Days", "Days left"), x: 0, w: g.daysWidth.value });
        }
        const total = cols.reduce((a, c) => a + c.w, 0);
        const max = Math.floor(this.viewW * 0.65);
        const k = total > max ? max / total : 1;
        let x = 0;
        for (const c of cols) {
            c.w = Math.floor(c.w * k);
            c.x = x;
            x += c.w;
        }
        return cols;
    }

    private layout(): void {
        const toolbarH = (this.settings.timeline.showToolbar.value ? TOOLBAR_H : 0) + (this.settings.legend.show.value ? LEGEND_H : 0);
        this.scroller.style.height = Math.max(0, this.viewH - toolbarH) + "px";
        this.scroller.style.width = this.viewW + "px";

        this.rowH = Math.max(16, this.settings.rows.rowHeight.value);
        this.columns = this.buildColumns();
        this.labelW = this.columns.length ? this.columns[this.columns.length - 1].x + this.columns[this.columns.length - 1].w : 0;

        const m = this.model;
        const span = Math.max(DAY_MS, m.maxMs - m.minMs);
        const pad = this.zoom === "day" ? 2 * DAY_MS : this.zoom === "month" ? 20 * DAY_MS : this.zoom === "week" ? 7 * DAY_MS : span * 0.03;
        this.t0 = timeDay.floor(new Date(m.minMs - pad)).getTime();
        this.t1 = timeDay.ceil(new Date(m.maxMs + pad)).getTime();

        const contentH = HEADER_H + this.rows.length * this.rowH;
        const willScrollY = contentH > this.viewH - toolbarH;
        const availW = Math.max(40, this.viewW - this.labelW - (willScrollY ? 12 : 0));
        let pxPerDay: number;
        switch (this.zoom) {
            case "day": pxPerDay = 30; break;
            case "week": pxPerDay = 11; break;
            case "month": pxPerDay = 3.4; break;
            default: pxPerDay = availW / ((this.t1 - this.t0) / DAY_MS);
        }
        this.pxPerMs = pxPerDay / DAY_MS;
        const timelineW = this.zoom === "fit" ? availW : Math.ceil((this.t1 - this.t0) * this.pxPerMs);
        this.sizer.style.width = (this.labelW + timelineW) + "px";
        this.sizer.style.height = contentH + "px";

        // On first render or after a zoom change, bring today (or the project start) into view.
        const domainKey = this.t0 + ":" + this.t1;
        if (this.lastZoomApplied !== this.zoom || this.lastDomainKey !== domainKey) {
            const now = Date.now();
            const todayVisible = now >= this.t0 && now <= this.t1;
            this.lastZoomApplied = this.zoom;
            this.lastDomainKey = domainKey;
            // Show the earliest bar of the first screen of rows; prefer today when both fit.
            const screenRows = Math.ceil((this.viewH - toolbarH - HEADER_H) / this.rowH);
            let firstStart = Infinity;
            for (let r = 0; r < Math.min(this.rows.length, screenRows); r++) {
                const row = this.rows[r];
                firstStart = Math.min(firstStart, row.kind === "task" ? row.task.startMs : row.group.startMs);
            }
            const visibleMs = (this.viewW - this.labelW) / this.pxPerMs;
            const todayLeft = now - visibleMs * 0.33;
            let target = todayVisible ? todayLeft : m.minMs;
            if (isFinite(firstStart) && firstStart < target) {
                target = firstStart - visibleMs * 0.02;
            }
            this.scrollToTime(target, 0, false);
        }
    }

    private scrollToTime(ms: number, frac: number, render = true): void {
        const x = (ms - this.t0) * this.pxPerMs;
        const visible = this.scroller.clientWidth - this.labelW;
        this.scroller.scrollLeft = Math.max(0, x - visible * frac);
        if (render) {
            this.scheduleRender();
        }
    }

    private scheduleRender(): void {
        if (this.rafPending) {
            return;
        }
        this.rafPending = true;
        requestAnimationFrame(() => {
            this.rafPending = false;
            if (this.model && this.model.tasks.length) {
                this.renderAll();
            }
        });
    }

    // ---------------------------------------------------------------- rendering

    /** Data-join key; tolerant of stale indices bound to nodes from a previous (longer) row list. */
    private rowKey(r: number): string {
        const row = this.rows[r];
        return row ? row.key : "stale:" + r;
    }

    private x(ms: number): number {
        return this.labelW + (ms - this.t0) * this.pxPerMs - this.scroller.scrollLeft;
    }

    private rowY(r: number): number {
        return HEADER_H + r * this.rowH - this.scroller.scrollTop;
    }

    private dateFmt(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
        const key = JSON.stringify(opts);
        let f = this.fmtCache.get(key);
        if (!f) {
            f = new Intl.DateTimeFormat(this.host.locale || "en-US", opts);
            this.fmtCache.set(key, f);
        }
        return f;
    }

    private renderAll(): void {
        const w = this.scroller.clientWidth;
        const h = this.scroller.clientHeight;
        this.svg.attr("width", w).attr("height", h);
        this.svg.select(".clip-chart").attr("x", this.labelW).attr("y", HEADER_H).attr("width", Math.max(0, w - this.labelW)).attr("height", Math.max(0, h - HEADER_H));
        this.svg.select(".clip-head").attr("x", this.labelW).attr("y", 0).attr("width", Math.max(0, w - this.labelW)).attr("height", HEADER_H);

        const first = Math.max(0, Math.floor(this.scroller.scrollTop / this.rowH) - 2);
        const last = Math.min(this.rows.length - 1, Math.ceil((this.scroller.scrollTop + h - HEADER_H) / this.rowH) + 2);
        const visibleRows: number[] = [];
        for (let r = first; r <= last; r++) {
            visibleRows.push(r);
        }
        const tA = this.t0 + this.scroller.scrollLeft / this.pxPerMs;
        const tB = tA + (w - this.labelW) / this.pxPerMs;

        this.renderBackground(visibleRows, tA, tB, w, h);
        this.renderBars(visibleRows);
        this.renderGroupBars(visibleRows);
        this.renderDependencies(first, last);
        this.renderToday(h);
        this.renderHeader(tA, tB, w);
        this.renderList(visibleRows, h);
    }

    private tickPlan(): TickPlan {
        const pxPerDay = this.pxPerMs * DAY_MS;
        const monthYear = this.dateFmt({ month: "long", year: "numeric" });
        if (pxPerDay >= 20) {
            const dayFmt = this.dateFmt({ day: "numeric" });
            const wdFmt = this.dateFmt({ weekday: "narrow" });
            return { top: timeMonth, topFmt: monthYear, bottom: timeDay, bottomFmt: d => (pxPerDay >= 26 ? wdFmt.format(d) + " " : "") + dayFmt.format(d) };
        }
        if (pxPerDay >= 5) {
            const f = pxPerDay >= 9 ? this.dateFmt({ day: "numeric", month: "short" }) : this.dateFmt({ day: "numeric" });
            return { top: timeMonth, topFmt: monthYear, bottom: timeMonday, bottomFmt: d => f.format(d) };
        }
        const yearFmt = this.dateFmt({ year: "numeric" });
        if (pxPerDay >= 1.2) {
            const f = this.dateFmt({ month: pxPerDay >= 2.2 ? "short" : "narrow" });
            return { top: timeYear, topFmt: yearFmt, bottom: timeMonth, bottomFmt: d => f.format(d) };
        }
        return { top: timeYear, topFmt: yearFmt, bottom: timeMonth.every(3), bottomFmt: d => "Q" + (Math.floor(d.getMonth() / 3) + 1) };
    }

    private renderBackground(visibleRows: number[], tA: number, tB: number, w: number, h: number): void {
        const pal = this.palette;
        const layer = this.layers.bg;
        layer.selectAll<SVGRectElement, number>("rect.row-bg")
            .data(visibleRows, (r: number) => String(r))
            .join("rect")
            .attr("class", "row-bg")
            .attr("x", this.labelW).attr("width", Math.max(0, w - this.labelW))
            .attr("y", r => this.rowY(r)).attr("height", this.rowH)
            .attr("fill", r => this.rows[r].kind === "group" ? pal.groupBg : (r % 2 ? pal.stripe : pal.background))
            .attr("stroke", pal.highContrast ? pal.foreground : null)
            .attr("stroke-width", pal.highContrast ? 0.5 : null);
        const lineRows = this.settings.bars.showRowLines.value && !pal.highContrast ? visibleRows : [];
        layer.selectAll<SVGLineElement, number>("line.row-line")
            .data(lineRows, (r: number) => String(r))
            .join("line")
            .attr("class", "row-line")
            .attr("x1", 0).attr("x2", w)
            .attr("y1", r => Math.round(this.rowY(r) + this.rowH) - 0.5).attr("y2", r => Math.round(this.rowY(r) + this.rowH) - 0.5)
            .attr("stroke", "#EEF0F2");

        const pxPerDay = this.pxPerMs * DAY_MS;
        const weekends: Date[] = [];
        if (this.settings.timeline.shadeWeekends.value && pxPerDay >= 8 && !pal.highContrast) {
            for (const d of timeDay.range(timeDay.floor(new Date(tA)), new Date(tB + DAY_MS))) {
                const wd = d.getDay();
                if (wd === 0 || wd === 6) {
                    weekends.push(d);
                }
            }
        }
        layer.selectAll<SVGRectElement, Date>("rect.weekend")
            .data(weekends, (d: Date) => String(d.getTime()))
            .join("rect")
            .attr("class", "weekend")
            .attr("x", d => this.x(d.getTime())).attr("width", pxPerDay)
            .attr("y", HEADER_H).attr("height", Math.max(0, h - HEADER_H))
            .attr("fill", pal.weekend).attr("opacity", 0.6);

        const plan = this.tickPlan();
        const ticks = this.settings.timeline.showGridlines.value ? plan.bottom.range(new Date(tA - DAY_MS * 31), new Date(tB + DAY_MS)) : [];
        layer.selectAll<SVGLineElement, Date>("line.grid")
            .data(ticks, (d: Date) => String(d.getTime()))
            .join("line")
            .attr("class", "grid")
            .attr("x1", d => Math.round(this.x(d.getTime())) + 0.5).attr("x2", d => Math.round(this.x(d.getTime())) + 0.5)
            .attr("y1", HEADER_H).attr("y2", h)
            .attr("stroke", pal.grid).attr("stroke-width", 1)
            .attr("stroke-dasharray", pal.highContrast ? "2,4" : null);
    }

    private statusColor(key: string): string {
        const st = this.settings.status;
        switch (key) {
            case "inProgress": return st.inProgressColor.value.value || "#1F9E8F";
            case "testing": return st.testingColor.value.value || "#3B82D6";
            case "overdue": return st.overdueColor.value.value || "#E04A4A";
            case "completed": return st.completedColor.value.value || "#2F6B4A";
            default: return st.otherColor.value.value || "#8A8886";
        }
    }

    private barColor(t: GanttTask): string {
        const pal = this.palette;
        if (pal.highContrast) {
            return pal.background;
        }
        if (t.cf.fill) {
            return t.cf.fill;
        }
        if (this.settings.bars.colorByStatus.value && (this.model.hasStatus || this.model.hasProgress)) {
            return this.statusColor(t.statusKey);
        }
        if (this.settings.bars.colorByGroup.value && t.group !== null && this.groupColors.has(t.group)) {
            return this.groupColors.get(t.group);
        }
        return this.settings.bars.fill.value.value || "#118DFF";
    }

    private pillColor(t: GanttTask): string {
        return t.cf.pillFill || this.settings.status.pillFill.value.value || t.cf.fill || this.statusColor(t.statusKey);
    }

    private progressColor(t: GanttTask, base: string): string {
        if (this.palette.highContrast) {
            return this.palette.foreground;
        }
        return t.cf.progressFill || this.settings.bars.progressFill.value.value || shade(base, -0.35);
    }

    private isDimmed(t: GanttTask): boolean {
        if (this.selectedKeys.size > 0) {
            return !this.selectedKeys.has(t.selectionId.getKey());
        }
        return this.model.hasHighlights && !t.highlighted;
    }

    private renderBars(visibleRows: number[]): void {
        const s = this.settings;
        const pal = this.palette;
        const rowH = this.rowH;
        const barH = Math.max(4, Math.round(rowH * s.bars.barHeight.value / 100));
        const radius = Math.min(s.bars.cornerRadius.value, barH / 2);
        const msSize = Math.min(rowH * 0.7, barH + 6);
        const shading = String(s.bars.shadingMode.value ? s.bars.shadingMode.value.value : "elapsed");
        const showShade = shading !== "none" && (shading === "elapsed" || (s.bars.showProgress.value && this.model.hasProgress));
        const labelsOn = s.dataLabels.show.value;
        const iconsOn = s.icons.show.value;
        const iconPos = String(s.icons.position.value ? s.icons.position.value.value : "end");
        const iconSize = s.icons.size.value;
        const labelFont = s.dataLabels.font;
        const labelSize = labelFont.fontSize.value;
        const labelPos = String(s.dataLabels.position.value ? s.dataLabels.position.value.value : "insideDone");
        const defaultLabelColor = s.dataLabels.color.value.value || "#605E5C";
        const autoContrast = defaultLabelColor.toUpperCase() === "#605E5C";
        const msIconName = String(s.icons.milestoneIcon.value ? s.icons.milestoneIcon.value.value : "none");
        const msDefaultIcon: ResolvedIcon | null = ICON_PATHS[msIconName] ? { path: ICON_PATHS[msIconName] } : null;
        const ind = s.indicators;
        const overdueColor = pal.highContrast ? pal.foreground : this.statusColor("overdue");
        const warnColor = pal.highContrast ? pal.foreground : (ind.warningColor.value.value || "#F28C28");
        const hitW = Math.max(0, (this.t1 - this.t0) * this.pxPerMs);
        const hitX = this.labelW - this.scroller.scrollLeft;
        const xToday = this.x(this.todayMs);

        const taskRows = visibleRows.filter(r => this.rows[r].kind === "task");
        const sel = this.layers.bars.selectAll<SVGGElement, number>("g.task")
            .data(taskRows, (r: number) => this.rowKey(r))
            .join(enter => {
                const g = enter.append("g").attr("class", "task");
                g.append("rect").attr("class", "hit").attr("fill", "transparent");
                g.append("g").attr("class", "ext");
                g.append("rect").attr("class", "bar");
                g.append("rect").attr("class", "progress");
                g.append("path").attr("class", "milestone");
                g.append("g").attr("class", "marks");
                g.append("g").attr("class", "icon");
                g.append("text").attr("class", "label").attr("dy", "0.35em");
                g.append("rect").attr("class", "focus-ring").attr("fill", "none").attr("stroke-width", 1.5).attr("stroke-dasharray", "3,2");
                return g;
            });

        const self = this;
        sel.each(function (r: number) {
            const t = self.rows[r].task;
            const g = select(this);
            const y = self.rowY(r);
            const cy = y + rowH / 2;
            const ms = t.milestone;
            const x0 = self.x(t.startMs);
            const x1 = ms ? x0 : Math.max(x0 + 2, self.x(t.endMs));
            const color = self.barColor(t);
            const selected = self.selectedKeys.has(t.selectionId.getKey());
            const outline = pal.highContrast ? (selected ? pal.selected : pal.foreground) : (selected ? "#1F2933" : null);
            g.attr("opacity", self.isDimmed(t) ? 0.35 : 1)
                .attr("aria-label", self.ariaLabel(t))
                .attr("aria-selected", selected ? "true" : "false");
            g.select(".hit").attr("x", hitX).attr("y", y).attr("width", hitW).attr("height", rowH);

            // Shading: darker = elapsed time (or work completed), lighter tint = remaining.
            let frac = 1;
            if (showShade) {
                frac = shading === "elapsed" ? t.elapsed : (t.progress || 0);
            }
            const light = pal.highContrast ? pal.background : (showShade ? (t.cf.progressFill ? color : shade(color, 0.68)) : color);
            const dark = pal.highContrast ? pal.foreground : (showShade ? (t.cf.progressFill || s.bars.progressFill.value.value || color) : color);
            const doneW = Math.max(0, (x1 - x0) * frac);
            g.select(".bar")
                .attr("display", ms ? "none" : null)
                .attr("x", x0).attr("y", cy - barH / 2).attr("width", x1 - x0).attr("height", barH)
                .attr("rx", radius).attr("ry", radius)
                .attr("fill", light)
                .attr("stroke", outline)
                .attr("stroke-width", outline ? 1.5 : null);
            g.select(".progress")
                .attr("display", ms || !showShade || doneW <= 0 ? "none" : null)
                .attr("x", x0).attr("y", cy - barH / 2).attr("width", doneW).attr("height", barH)
                .attr("rx", radius).attr("ry", radius)
                .attr("fill", dark);

            const msColor = pal.highContrast ? pal.foreground : (t.cf.milestoneFill || (s.bars.colorByStatus.value && self.model.hasStatus ? color : (s.bars.milestoneFill.value.value || "#E66C37")));
            g.select(".milestone")
                .attr("display", ms ? null : "none")
                .attr("d", diamondPath(x0, cy, msSize / 2))
                .attr("fill", msColor)
                .attr("stroke", selected ? "#1F2933" : (pal.highContrast ? pal.background : "#FFFFFF"))
                .attr("stroke-width", 1.5);

            // Status indicators: deadline diamond, overdue extension, completed badge, at-risk warning.
            const ext = g.select<SVGGElement>(".ext");
            const marks = g.select<SVGGElement>(".marks");
            ext.selectAll("*").remove();
            marks.selectAll("*").remove();
            let endX = ms ? x0 + msSize / 2 : x1;
            const dHalf = Math.max(5, barH * 0.55);
            const xd = ms ? x0 : self.x(t.deadlineDrawMs);
            if (!ms && t.overdue && ind.showOverdueExtension.value && xToday > xd + dHalf) {
                const rr = Math.max(6, barH / 2 + 1);
                ext.append("line")
                    .attr("x1", Math.max(x1, xd)).attr("x2", xToday - rr).attr("y1", cy).attr("y2", cy)
                    .attr("stroke", overdueColor).attr("stroke-width", 1.75).attr("stroke-dasharray", "5,3");
                marks.append("circle").attr("cx", xToday).attr("cy", cy).attr("r", rr).attr("fill", overdueColor).attr("stroke", "#FFFFFF").attr("stroke-width", 1.25);
                marks.append("text").attr("x", xToday).attr("y", cy).attr("dy", "0.36em").attr("text-anchor", "middle")
                    .attr("fill", pal.highContrast ? pal.background : "#FFFFFF").style("font-size", Math.round(rr * 1.5) + "px").style("font-weight", "700").text("!");
                endX = Math.max(endX, xToday + rr);
            }
            if (!ms && !t.completed && ind.showDeadline.value) {
                const dc = t.overdue ? overdueColor : (pal.highContrast ? pal.foreground : color);
                marks.append("path").attr("class", "deadline").attr("d", diamondPath(xd, cy, dHalf))
                    .attr("fill", dc).attr("stroke", pal.highContrast ? pal.background : "#FFFFFF").attr("stroke-width", 1.5);
                endX = Math.max(endX, xd + dHalf);
            }
            if (!ms && t.completed && ind.showCompletedCheck.value) {
                const rr = Math.max(6, barH / 2 + 2);
                const cx = x1;
                marks.append("circle").attr("cx", cx).attr("cy", cy).attr("r", rr)
                    .attr("fill", pal.highContrast ? pal.background : "#FFFFFF").attr("stroke", pal.highContrast ? pal.foreground : color).attr("stroke-width", 1.75);
                marks.append("path")
                    .attr("d", `M${cx - rr * 0.45},${cy + rr * 0.02} L${cx - rr * 0.1},${cy + rr * 0.38} L${cx + rr * 0.5},${cy - rr * 0.35}`)
                    .attr("fill", "none").attr("stroke", pal.highContrast ? pal.foreground : color).attr("stroke-width", Math.max(1.6, rr * 0.28))
                    .attr("stroke-linecap", "round").attr("stroke-linejoin", "round");
                endX = Math.max(endX, cx + rr);
            }
            if (!ms && t.atRisk && !t.overdue && ind.showAtRiskWarning.value) {
                const sz = Math.max(10, Math.min(rowH - 6, barH + 4));
                const wx = Math.max(endX, xd + dHalf) + 3;
                drawIcon(marks, { path: ICON_PATHS.warning }, wx, cy - sz / 2, sz, warnColor);
                endX = wx + sz;
            }

            // Icon from the Icon field (or default milestone icon).
            const iconG = g.select<SVGGElement>(".icon");
            iconG.selectAll("*").remove();
            const icon = t.icon || (ms ? msDefaultIcon : null);
            let offStart = 0;
            let offInside = 0;
            if (iconsOn && icon && iconPos !== "taskList") {
                let ix: number;
                if (iconPos === "start") {
                    ix = x0 - (ms ? msSize / 2 : 0) - 3 - iconSize;
                    offStart = iconSize + 3;
                } else if (iconPos === "inside" && !ms) {
                    ix = x0 + 3;
                    offInside = iconSize + 3;
                } else {
                    ix = endX + 3;
                    endX = ix + iconSize;
                }
                const iconColor = pal.highContrast ? pal.foreground : (t.cf.iconColor || s.icons.color.value.value || "#605E5C");
                drawIcon(iconG, icon, ix, cy - iconSize / 2, iconSize, iconColor);
            }

            // Data label.
            const label = g.select<SVGTextElement>(".label");
            const text = labelsOn ? self.labelText(t) : "";
            if (!text) {
                label.attr("display", "none");
            } else {
                const approxW = text.length * labelSize * 1.333 * 0.56;
                let pos = labelPos;
                if (pos === "insideDone" && (ms || approxW + 8 > (showShade ? doneW : x1 - x0))) {
                    pos = !ms && approxW + 10 + offInside <= x1 - x0 ? "insideStart" : "outside";
                }
                if ((pos === "insideStart" || pos === "insideEnd") && (ms || approxW + 10 + offInside > x1 - x0)) {
                    pos = "outside";
                }
                let lx: number;
                let anchor: string;
                switch (pos) {
                    case "insideDone": lx = x0 + (showShade ? doneW : x1 - x0) / 2; anchor = "middle"; break;
                    case "insideStart": lx = x0 + 6 + offInside; anchor = "start"; break;
                    case "insideEnd": lx = x1 - 6; anchor = "end"; break;
                    case "left": lx = x0 - (ms ? msSize / 2 : 0) - 4 - offStart; anchor = "end"; break;
                    default: lx = endX + 5; anchor = "start";
                }
                let fill = pal.highContrast ? pal.foreground : (t.cf.labelColor || defaultLabelColor);
                if (pal.highContrast && showShade && (pos === "insideDone" || (pos === "insideStart" && frac >= 0.35) || (pos === "insideEnd" && frac >= 0.9))) {
                    fill = pal.background;
                }
                if (!pal.highContrast && !t.cf.labelColor && autoContrast) {
                    if (pos === "insideDone") {
                        fill = contrastText(dark);
                    } else if (pos === "insideStart") {
                        fill = contrastText(frac >= 0.35 ? dark : light);
                    } else if (pos === "insideEnd") {
                        fill = contrastText(frac >= 0.9 ? dark : light);
                    }
                }
                label.attr("display", null)
                    .attr("x", lx).attr("y", cy)
                    .attr("text-anchor", anchor)
                    .style("font-family", labelFont.fontFamily.value)
                    .style("font-size", labelSize + "pt")
                    .style("font-weight", labelFont.bold.value || pos === "insideDone" ? "600" : "normal")
                    .style("font-style", labelFont.italic.value ? "italic" : "normal")
                    .style("text-decoration", labelFont.underline.value ? "underline" : "none")
                    .attr("fill", fill)
                    .text(text);
            }

            const focused = self.hasFocus && self.focusRow === r;
            g.select(".focus-ring")
                .attr("display", focused ? null : "none")
                .attr("x", self.labelW + 1).attr("y", y + 1).attr("width", Math.max(0, self.scroller.clientWidth - self.labelW - 2)).attr("height", rowH - 2)
                .attr("stroke", pal.highContrast ? pal.selected : "#252423");
        });

        this.bindTaskEvents(sel);
    }

    private renderGroupBars(visibleRows: number[]): void {
        const pal = this.palette;
        const rowH = this.rowH;
        const showProgress = this.settings.bars.showProgress.value && this.model.hasProgress;
        const groupRows = this.settings.rows.groupSummaryBar.value ? visibleRows.filter(r => this.rows[r].kind === "group") : [];
        const gsel = this.layers.groupBars.selectAll<SVGGElement, number>("g.gsum")
            .data(groupRows, (r: number) => this.rowKey(r))
            .join(enter => {
                const g = enter.append("g").attr("class", "gsum");
                g.append("path").attr("class", "gbar");
                g.append("rect").attr("class", "gprog");
                g.append("text").attr("class", "glabel").attr("dy", "0.35em");
                g.append("rect").attr("class", "focus-ring").attr("fill", "none").attr("stroke-width", 1.5).attr("stroke-dasharray", "3,2");
                return g;
            });
        const self = this;
        gsel.each(function (r: number) {
            const grp = self.rows[r].group;
            const g = select(this);
            const y = self.rowY(r);
            const x0 = self.x(grp.startMs);
            const x1 = Math.max(x0 + 2, self.x(grp.endMs));
            const hgt = Math.max(4, rowH * 0.24);
            const top = y + rowH / 2 - hgt / 2 - 2;
            const base = self.settings.bars.colorByGroup.value ? (self.groupColors.get(grp.key) || "#605E5C") : "#605E5C";
            const col = pal.highContrast ? pal.foreground : shade(base, -0.2);
            const tip = Math.min(5, (x1 - x0) / 2);
            g.select(".gbar")
                .attr("d", `M${x0},${top} H${x1} V${top + hgt + 5} L${x1 - tip},${top + hgt} H${x0 + tip} L${x0},${top + hgt + 5} Z`)
                .attr("fill", col).attr("opacity", pal.highContrast ? 1 : 0.55);
            const hasP = grp.progress !== null && showProgress;
            g.attr("opacity", grp.tasks.every(t => self.isDimmed(t)) ? 0.35 : 1);
            g.select(".gprog")
                .attr("display", hasP ? null : "none")
                .attr("x", x0).attr("y", top).attr("height", hgt).attr("width", Math.max(0, (x1 - x0) * (grp.progress || 0)))
                .attr("fill", col);
            g.select(".glabel")
                .attr("display", hasP ? null : "none")
                .attr("x", x1 + 6).attr("y", top + hgt / 2)
                .style("font-size", "8pt").style("font-weight", "600").attr("fill", pal.subtleText)
                .text(hasP ? Math.round(grp.progress * 100) + "%" : "");
            const focused = self.hasFocus && self.focusRow === r;
            g.select(".focus-ring")
                .attr("display", focused ? null : "none")
                .attr("x", self.labelW + 1).attr("y", y + 1).attr("width", Math.max(0, self.scroller.clientWidth - self.labelW - 2)).attr("height", rowH - 2)
                .attr("stroke", pal.highContrast ? pal.selected : "#252423");
        });
    }

    private labelText(t: GanttTask): string {
        const s = this.settings.dataLabels;
        const content = String(s.content.value ? s.content.value.value : "progress");
        const decimals = Math.max(0, Math.min(6, Math.round(s.decimalPlaces.value)));
        const locale = this.host.locale || "en-US";
        const pct = (p: number | null) => p === null ? "" : (p * 100).toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + "%";
        const df = this.dateFmt({ day: "numeric", month: "short" });
        switch (content) {
            case "name": return t.name;
            case "progress": {
                if (t.milestone) {
                    return "";
                }
                const shading = String(this.settings.bars.shadingMode.value ? this.settings.bars.shadingMode.value.value : "elapsed");
                return pct(t.progress !== null ? t.progress : (shading === "elapsed" ? t.elapsed : null));
            }
            case "nameProgress": return t.progress === null || t.milestone ? t.name : t.name + " \u00B7 " + pct(t.progress);
            case "duration": {
                if (t.milestone) {
                    return "";
                }
                const days = Math.round((t.endMs - t.startMs) / DAY_MS);
                return days + (days === 1 ? " day" : " days");
            }
            case "dates": return t.milestone ? df.format(new Date(t.startMs)) : df.format(new Date(t.startMs)) + " \u2013 " + df.format(new Date(t.rawEndMs));
            case "start": return df.format(new Date(t.startMs));
            case "end": return df.format(new Date(t.rawEndMs));
            case "custom": return this.formatCustomLabel(t.label);
            default: return "";
        }
    }

    private formatCustomLabel(v: powerbi.PrimitiveValue | null): string {
        if (v === null || v === undefined || v === "") {
            return "";
        }
        const s = this.settings.dataLabels;
        const locale = this.host.locale || "en-US";
        let text: string;
        if (typeof v === "number") {
            const decimals = Math.max(0, Math.min(6, Math.round(s.decimalPlaces.value)));
            let unit = Number(s.displayUnits.value) || 0;
            if (unit === 0) {
                const a = Math.abs(v);
                unit = a >= 1e12 ? 1e12 : a >= 1e9 ? 1e9 : a >= 1e6 ? 1e6 : a >= 1e4 ? 1e3 : 1;
            }
            const suffix = unit >= 1e12 ? "T" : unit >= 1e9 ? "bn" : unit >= 1e6 ? "M" : unit >= 1e3 ? "K" : "";
            text = (v / unit).toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
        } else if (v instanceof Date) {
            text = this.dateFmt({ day: "numeric", month: "short", year: "numeric" }).format(v);
        } else {
            text = String(v);
        }
        const tpl = s.formatString.value;
        return tpl && tpl.indexOf("#") >= 0 ? tpl.replace("#", text) : text;
    }

    private ariaLabel(t: GanttTask): string {
        const df = this.dateFmt({ day: "numeric", month: "short", year: "numeric" });
        let s = t.name + (t.milestone ? ", milestone " + df.format(new Date(t.startMs)) : ", " + df.format(new Date(t.startMs)) + " to " + df.format(new Date(t.rawEndMs)));
        if (t.progress !== null) {
            s += ", " + Math.round(t.progress * 100) + "% complete";
        }
        return s;
    }

    private bindTaskEvents(sel: AnySel): void {
        sel.on("click", (event: MouseEvent, r: number) => {
            event.stopPropagation();
            this.focusRow = r;
            this.selectTask(this.rows[r].task, event.ctrlKey || event.metaKey || event.shiftKey);
        });
        sel.on("contextmenu", (event: MouseEvent, r: number) => {
            event.preventDefault();
            event.stopPropagation();
            this.selectionManager.showContextMenu(this.rows[r].task.selectionId, { x: event.clientX, y: event.clientY });
        });
        sel.on("mouseover", (event: MouseEvent, r: number) => {
            const t = this.rows[r].task;
            this.host.tooltipService.show({ coordinates: this.tooltipCoords(event), isTouchEvent: false, dataItems: this.tooltipItems(t), identities: [t.selectionId] });
        });
        sel.on("mousemove", (event: MouseEvent, r: number) => {
            const t = this.rows[r].task;
            this.host.tooltipService.move({ coordinates: this.tooltipCoords(event), isTouchEvent: false, dataItems: this.tooltipItems(t), identities: [t.selectionId] });
        });
        sel.on("mouseout", () => {
            this.host.tooltipService.hide({ immediately: false, isTouchEvent: false });
        });
    }

    private tooltipCoords(event: MouseEvent): number[] {
        const rect = this.root.getBoundingClientRect();
        return [event.clientX - rect.left - this.root.clientLeft, event.clientY - rect.top - this.root.clientTop];
    }

    private tooltipItems(t: GanttTask): VisualTooltipDataItem[] {
        const m = this.model;
        const df = this.dateFmt({ weekday: "short", day: "numeric", month: "short", year: "numeric" });
        const items: VisualTooltipDataItem[] = [{ displayName: m.columnNames.task || "Task", value: t.name }];
        if (t.group !== null) {
            items.push({ displayName: m.columnNames.group || "Group", value: t.group, color: this.groupColors.get(t.group) });
        }
        if (t.milestone) {
            items.push({ displayName: "Milestone", value: df.format(new Date(t.startMs)) });
        } else {
            items.push({ displayName: m.columnNames.start || "Start", value: df.format(new Date(t.startMs)) });
            items.push({ displayName: m.columnNames.end || "End", value: df.format(new Date(t.rawEndMs)) });
            const days = Math.round((t.endMs - t.startMs) / DAY_MS);
            items.push({ displayName: "Duration", value: days + (days === 1 ? " day" : " days") });
        }
        if (t.owner) {
            items.push({ displayName: m.columnNames.owner || this.t("Col_Owner", "Owner"), value: t.owner });
        }
        if (t.statusText) {
            items.push({ displayName: m.columnNames.status || this.t("Col_Status", "Status"), value: t.statusText, color: this.statusColor(t.statusKey) });
        }
        if (t.deadlineMs !== null && t.deadlineMs !== undefined) {
            items.push({ displayName: m.columnNames.deadline || this.t("Deadline", "Deadline"), value: df.format(new Date(t.deadlineMs)) });
        }
        if (!t.milestone) {
            items.push({ displayName: this.t("Col_Days", "Days left"), value: t.daysLeft === null ? "\u2014" : t.daysLeft + "d" });
            items.push({ displayName: this.t("Elapsed", "Time elapsed"), value: Math.round(t.elapsed * 100) + "%" });
        }
        if (t.progress !== null) {
            items.push({ displayName: m.columnNames.progress || "Progress", value: Math.round(t.progress * 100) + "%" });
        }
        if (t.predecessors.length) {
            items.push({ displayName: "Predecessors", value: t.predecessors.join(", ") });
        }
        if (t.label !== null && t.label !== undefined && t.label !== "") {
            items.push({ displayName: m.columnNames.label || "Label", value: this.formatCustomLabel(t.label) });
        }
        for (const f of t.tooltipFields) {
            items.push({ displayName: f.displayName, value: f.value });
        }
        return items;
    }

    private selectTask(t: GanttTask, multi: boolean): void {
        if (!this.allowInteractions()) {
            return;
        }
        this.selectionManager.select(t.selectionId, multi).then((ids: ISelectionId[]) => this.syncSelection(ids));
    }

    private syncSelection(ids: ISelectionId[], render = true): void {
        this.selectedKeys = new Set((ids || []).map(id => id.getKey()));
        if (render && this.model && this.model.tasks.length) {
            this.scheduleRender();
        }
    }

    private renderDependencies(first: number, last: number): void {
        const s = this.settings.dependencies;
        const rowH = this.rowH;
        type Link = GanttModel["links"][number];
        const visible: Link[] = s.show.value ? this.model.links.filter(l => {
            const a = this.rowIndexByTask.get(l.from);
            const b = this.rowIndexByTask.get(l.to);
            if (a === undefined || b === undefined) {
                return false;
            }
            return Math.max(a, b) >= first && Math.min(a, b) <= last;
        }) : [];
        const color = this.palette.highContrast ? this.palette.foreground : (s.color.value.value || "#8A8886");
        this.svg.select(".arrow-head").attr("fill", color);
        const msHalf = Math.min(rowH * 0.7, Math.round(rowH * this.settings.bars.barHeight.value / 100) + 6) / 2;
        this.layers.deps.selectAll<SVGPathElement, Link>("path.dep")
            .data(visible, (l: Link) => l.from.index + ">" + l.to.index)
            .join("path")
            .attr("class", "dep")
            .attr("fill", "none")
            .attr("stroke", color)
            .attr("stroke-width", s.width.value)
            .attr("marker-end", `url(#${this.uid}-arrow)`)
            .attr("opacity", l => this.isDimmed(l.to) && this.isDimmed(l.from) ? 0.3 : 1)
            .attr("d", l => {
                const ra = this.rowIndexByTask.get(l.from);
                const rb = this.rowIndexByTask.get(l.to);
                const xa = this.x(l.from.milestone ? l.from.startMs : l.from.endMs) + (l.from.milestone ? msHalf : 0);
                const ya = this.rowY(ra) + rowH / 2;
                const xb = this.x(l.to.startMs) - (l.to.milestone ? msHalf : 0);
                const yb = this.rowY(rb) + rowH / 2;
                const gap = 8;
                if (xb - xa >= gap * 2) {
                    return `M${xa},${ya} H${xa + gap} V${yb} H${xb - 1}`;
                }
                // Successor starts before the predecessor ends: route around via the row boundary.
                const midY = ya + (yb > ya ? rowH / 2 : -rowH / 2);
                return `M${xa},${ya} H${xa + gap} V${midY} H${xb - gap} V${yb} H${xb - 1}`;
            });
    }

    private renderToday(h: number): void {
        const s = this.settings.timeline;
        const now = this.todayMs;
        const show = s.showToday.value && now >= this.t0 && now <= this.t1;
        const pal = this.palette;
        const color = pal.highContrast ? pal.foreground : (s.todayColor.value.value || "#2B2B2B");
        const tag = pal.highContrast ? pal.foreground : (s.todayLabelFill.value.value || "#1D5E45");
        const x0 = Math.round(this.x(now)) + 0.5;
        this.layers.todayLine.selectAll<SVGLineElement, number>("line.today-line").data(show ? [now] : []).join("line").attr("class", "today-line")
            .attr("x1", x0).attr("x2", x0).attr("y1", HEADER_H).attr("y2", h)
            .attr("stroke", color).attr("stroke-width", 1.25).attr("stroke-dasharray", "4,4");
        const sel = this.layers.today.selectAll<SVGGElement, number>("g.today").data(show ? [now] : []).join(enter => {
            const g = enter.append("g").attr("class", "today");
            g.append("rect");
            g.append("text").attr("dy", "0.36em").attr("text-anchor", "middle");
            return g;
        });
        const x = Math.round(this.x(now)) + 0.5;
        const label = this.t("Today", "Today").toUpperCase();
        const tw = Math.max(40, label.length * 7 + 14);
        sel.select("rect").attr("x", x - tw / 2).attr("y", HEADER_H + 3).attr("width", tw).attr("height", 16).attr("rx", 8).attr("fill", tag);
        sel.select("text").attr("x", x).attr("y", HEADER_H + 11).attr("fill", pal.highContrast ? pal.background : "#FFFFFF")
            .style("font-size", "7.5pt").style("font-weight", "700").style("letter-spacing", "0.6px").text(label);
    }

    private renderHeader(tA: number, tB: number, w: number): void {
        const pal = this.palette;
        this.layers.headerBg.selectAll("rect.head-bg").data([0]).join("rect").attr("class", "head-bg")
            .attr("x", 0).attr("y", 0).attr("width", w).attr("height", HEADER_H)
            .attr("fill", pal.headerBg);
        this.layers.headerBg.selectAll("line.head-sep").data([HEADER_H / 2 + 0.5, HEADER_H - 0.5]).join("line").attr("class", "head-sep")
            .attr("x1", this.labelW).attr("x2", w)
            .attr("y1", d => d).attr("y2", d => d)
            .attr("stroke", pal.grid);

        const plan = this.tickPlan();
        const ticksLayer = this.layers.headerTicks;
        const fontFamily = this.settings.rows.font.fontFamily.value;

        const topTicks = plan.top.range(plan.top.floor(new Date(tA)), new Date(tB + 1));
        ticksLayer.selectAll<SVGTextElement, Date>("text.top")
            .data(topTicks, (d: Date) => String(d.getTime()))
            .join("text")
            .attr("class", "top")
            .text(d => plan.topFmt.format(d))
            .each((d: Date, i: number, nodes: SVGTextElement[]) => {
                // Sticky period label: keeps the current month/year visible at the left edge,
                // and hides it when the remaining part of the period is too narrow to fit the text.
                const textW = nodes[i].textContent.length * 6.6;
                const next = this.x(plan.top.offset(d, 1).getTime());
                const x = Math.min(Math.max(this.labelW + 6, this.x(d.getTime()) + 6), next - textW - 6);
                select(nodes[i]).attr("x", x).attr("display", x < this.labelW + 2 ? "none" : null);
            })
            .attr("y", HEADER_H / 4).attr("dy", "0.35em")
            .attr("fill", pal.text)
            .style("font-family", fontFamily)
            .style("font-size", "9pt").style("font-weight", "600");
        ticksLayer.selectAll<SVGLineElement, Date>("line.top")
            .data(topTicks, (d: Date) => String(d.getTime()))
            .join("line")
            .attr("class", "top")
            .attr("x1", d => Math.round(this.x(d.getTime())) + 0.5).attr("x2", d => Math.round(this.x(d.getTime())) + 0.5)
            .attr("y1", 0).attr("y2", HEADER_H)
            .attr("stroke", pal.grid);

        const bottom = plan.bottom.range(new Date(tA - 31 * DAY_MS), new Date(tB + 1));
        ticksLayer.selectAll<SVGTextElement, Date>("text.bottom")
            .data(bottom, (d: Date) => String(d.getTime()))
            .join("text")
            .attr("class", "bottom")
            .attr("x", d => (this.x(d.getTime()) + this.x(plan.bottom.offset(d, 1).getTime())) / 2)
            .attr("y", HEADER_H * 0.75).attr("dy", "0.35em")
            .attr("text-anchor", "middle")
            .attr("fill", d => {
                const wd = d.getDay();
                return !pal.highContrast && plan.bottom === timeDay && (wd === 0 || wd === 6) ? pal.subtleText : pal.text;
            })
            .style("font-family", fontFamily)
            .style("font-size", "8pt")
            .text(d => plan.bottomFmt(d));
    }

    private renderList(visibleRows: number[], h: number): void {
        const pal = this.palette;
        const layer = this.layers.list;
        const corner = this.layers.corner;
        const lw = this.labelW;
        const rowH = this.rowH;
        const s = this.settings;
        const font = s.rows.font;
        const fontSize = font.fontSize.value;
        const charW = fontSize * 1.333 * 0.53;
        const iconsInList = s.icons.show.value && String(s.icons.position.value ? s.icons.position.value.value : "") === "taskList" && this.model.hasIcons;
        const grouped = this.model.hasGroups && s.rows.showGroups.value;
        const cols = this.columns;
        const taskCol = cols[0];
        const ownerCol = cols.find(c => c.key === "owner");
        const statusCol = cols.find(c => c.key === "status");
        const daysCol = cols.find(c => c.key === "days");
        const lineColor = pal.highContrast ? pal.foreground : "#EEF0F2";
        const atRiskColor = pal.highContrast ? pal.foreground : (s.grid.atRiskColor.value.value || "#E8710A");
        const lateColor = pal.highContrast ? pal.foreground : (s.grid.lateColor.value.value || "#D13438");

        layer.attr("display", lw > 0 ? null : "none");
        corner.attr("display", lw > 0 ? null : "none");
        if (lw <= 0) {
            return;
        }

        layer.selectAll("rect.list-bg").data([0]).join("rect").attr("class", "list-bg")
            .attr("x", 0).attr("y", HEADER_H).attr("width", lw).attr("height", Math.max(0, h - HEADER_H))
            .attr("fill", pal.background);

        const sel = layer.selectAll<SVGGElement, number>("g.lrow")
            .data(visibleRows, (r: number) => this.rowKey(r))
            .join(enter => {
                const g = enter.append("g").attr("class", "lrow");
                g.append("rect").attr("class", "lbg");
                g.append("line").attr("class", "lline");
                g.append("text").attr("class", "toggle").attr("dy", "0.35em");
                g.append("g").attr("class", "licon");
                g.append("text").attr("class", "lname").attr("dy", "0.35em");
                g.append("text").attr("class", "lcount").attr("dy", "0.35em").attr("text-anchor", "end");
                g.append("text").attr("class", "lowner").attr("dy", "0.35em");
                g.append("rect").attr("class", "lpill");
                g.append("text").attr("class", "lstatus").attr("dy", "0.35em").attr("text-anchor", "middle");
                g.append("text").attr("class", "ldays").attr("dy", "0.35em");
                return g;
            });

        const self = this;
        sel.each(function (r: number) {
            const row = self.rows[r];
            const g = select(this);
            const y = self.rowY(r);
            const cy = y + rowH / 2;
            const isGroup = row.kind === "group";
            const t = isGroup ? null : row.task;
            const selected = !isGroup && self.selectedKeys.has(t.selectionId.getKey());
            const dimOpacity = !isGroup && self.isDimmed(t) ? 0.45 : 1;
            g.select(".lbg").attr("x", 0).attr("y", y).attr("width", lw - 1).attr("height", rowH)
                .attr("fill", isGroup ? pal.groupBg : (selected && !pal.highContrast ? "#E1EFFA" : (r % 2 ? pal.stripe : pal.background)));
            g.select(".lline")
                .attr("display", s.bars.showRowLines.value ? null : "none")
                .attr("x1", 0).attr("x2", lw).attr("y1", Math.round(y + rowH) - 0.5).attr("y2", Math.round(y + rowH) - 0.5)
                .attr("stroke", lineColor);
            g.select(".toggle")
                .attr("display", isGroup ? null : "none")
                .attr("x", 8).attr("y", cy)
                .attr("fill", pal.text).style("font-size", "8pt")
                .text(isGroup ? (self.collapsed.has(row.group.key) ? "\u25B8" : "\u25BE") : "");

            const iconG = g.select<SVGGElement>(".licon");
            iconG.selectAll("*").remove();
            let nameX = isGroup ? 22 : (grouped ? 26 : 10);
            if (!isGroup && iconsInList && t.icon) {
                const isz = Math.min(s.icons.size.value, rowH - 4);
                const iconColor = pal.highContrast ? pal.foreground : (t.cf.iconColor || s.icons.color.value.value || "#605E5C");
                drawIcon(iconG, t.icon, nameX, cy - isz / 2, isz, iconColor);
                nameX += isz + 4;
            }
            // Group header rows span all columns; task rows use the task column only.
            const nameLimit = isGroup ? lw : taskCol.w;
            const name = isGroup ? row.group.name : t.name;
            const countText = isGroup ? String(row.group.tasks.length) : "";
            const reserve = countText.length ? countText.length * charW + 14 : 0;
            const maxChars = Math.max(1, Math.floor((nameLimit - nameX - 8 - reserve) / charW));
            g.select(".lname")
                .attr("x", nameX).attr("y", cy)
                .attr("fill", pal.text).attr("opacity", dimOpacity)
                .style("font-family", font.fontFamily.value)
                .style("font-size", fontSize + "pt")
                .style("font-weight", isGroup || font.bold.value ? "700" : "normal")
                .style("font-style", font.italic.value ? "italic" : "normal")
                .style("text-decoration", font.underline.value ? "underline" : "none")
                .text(truncate(name, maxChars));
            g.select(".lcount")
                .attr("display", isGroup ? null : "none")
                .attr("x", lw - 10).attr("y", cy)
                .attr("fill", pal.subtleText).style("font-size", "8pt")
                .text(countText);

            const owner = g.select(".lowner");
            if (!isGroup && ownerCol && t.owner) {
                owner.attr("display", null).attr("x", ownerCol.x + 8).attr("y", cy)
                    .attr("fill", pal.highContrast ? pal.foreground : "#4B5563").attr("opacity", dimOpacity)
                    .style("font-family", font.fontFamily.value).style("font-size", fontSize + "pt")
                    .text(truncate(t.owner, Math.max(1, Math.floor((ownerCol.w - 14) / charW))));
            } else {
                owner.attr("display", "none");
            }

            const pill = g.select(".lpill");
            const stText = g.select(".lstatus");
            if (!isGroup && statusCol && t.statusText) {
                const base = self.pillColor(t);
                const pillFs = Math.max(7, fontSize - 1);
                const txt = truncate(t.statusText, Math.max(1, Math.floor((statusCol.w - 22) / (pillFs * 1.333 * 0.56))));
                const pw = Math.min(statusCol.w - 12, txt.length * pillFs * 1.333 * 0.56 + 20);
                const ph = Math.min(rowH - 6, pillFs * 1.333 + 9);
                const px = statusCol.x + 8;
                pill.attr("display", null).attr("x", px).attr("y", cy - ph / 2).attr("width", pw).attr("height", ph).attr("rx", ph / 2)
                    .attr("fill", pal.highContrast ? pal.background : shade(base, 0.84))
                    .attr("stroke", pal.highContrast ? pal.foreground : null)
                    .attr("opacity", dimOpacity);
                stText.attr("display", null).attr("x", px + pw / 2).attr("y", cy)
                    .attr("fill", pal.highContrast ? pal.foreground : shade(base, -0.25)).attr("opacity", dimOpacity)
                    .style("font-family", font.fontFamily.value).style("font-size", pillFs + "pt").style("font-weight", "600")
                    .text(txt);
            } else {
                pill.attr("display", "none");
                stText.attr("display", "none");
            }

            const days = g.select(".ldays");
            if (!isGroup && daysCol) {
                const v = t.daysLeft;
                const late = v !== null && v < 0;
                const risk = v !== null && !late && v <= s.grid.atRiskDays.value;
                days.attr("display", null).attr("x", daysCol.x + 10).attr("y", cy)
                    .attr("fill", late ? lateColor : (risk ? atRiskColor : (v === null ? pal.subtleText : pal.text)))
                    .attr("opacity", dimOpacity)
                    .style("font-family", font.fontFamily.value).style("font-size", fontSize + "pt")
                    .style("font-weight", late || risk ? "700" : "normal")
                    .text(v === null ? "\u2014" : v + "d");
            } else {
                days.attr("display", "none");
            }

            g.style("cursor", "pointer")
                .attr("role", isGroup ? "button" : "row")
                .attr("aria-label", isGroup ? row.group.name + ", " + row.group.tasks.length + " tasks" : self.ariaLabel(t))
                .attr("aria-expanded", isGroup ? String(!self.collapsed.has(row.group.key)) : null);
        });

        sel.on("click", (event: MouseEvent, r: number) => {
            event.stopPropagation();
            const row = this.rows[r];
            this.focusRow = r;
            if (row.kind === "group") {
                this.toggleGroup(row.group.key);
            } else {
                this.selectTask(row.task, event.ctrlKey || event.metaKey || event.shiftKey);
            }
        });
        sel.on("contextmenu", (event: MouseEvent, r: number) => {
            event.preventDefault();
            event.stopPropagation();
            const row = this.rows[r];
            this.selectionManager.showContextMenu(row.kind === "task" ? row.task.selectionId : {}, { x: event.clientX, y: event.clientY });
        });
        sel.on("mouseover", (event: MouseEvent, r: number) => {
            const row = this.rows[r];
            if (row.kind === "task") {
                this.host.tooltipService.show({ coordinates: this.tooltipCoords(event), isTouchEvent: false, dataItems: this.tooltipItems(row.task), identities: [row.task.selectionId] });
            }
        });
        sel.on("mouseout", () => this.host.tooltipService.hide({ immediately: false, isTouchEvent: false }));

        layer.selectAll("line.list-sep").data([0]).join("line").attr("class", "list-sep")
            .attr("x1", lw - 0.5).attr("x2", lw - 0.5).attr("y1", 0).attr("y2", h)
            .attr("stroke", pal.highContrast ? pal.foreground : "#D6D9DE")
            .raise();

        // Header corner: column titles with separators.
        corner.selectAll("rect").data([0]).join("rect").attr("x", 0).attr("y", 0).attr("width", lw).attr("height", HEADER_H).attr("fill", pal.headerBg);
        corner.selectAll<SVGLineElement, number>("line.hsep").data([HEADER_H - 0.5]).join("line").attr("class", "hsep")
            .attr("x1", 0).attr("x2", lw).attr("y1", d => d).attr("y2", d => d).attr("stroke", pal.highContrast ? pal.foreground : "#D6D9DE");
        corner.selectAll<SVGLineElement, GridColumn>("line.csep").data(cols.slice(1)).join("line").attr("class", "csep")
            .attr("x1", c => c.x + 0.5).attr("x2", c => c.x + 0.5).attr("y1", HEADER_H / 2 - 2).attr("y2", HEADER_H - 4)
            .attr("stroke", pal.grid);
        const skipped = this.model.skipped ? ` (${this.model.skipped} skipped)` : "";
        corner.selectAll<SVGTextElement, GridColumn>("text").data(cols).join("text")
            .attr("x", c => c.x + (c.key === "task" ? 10 : 8)).attr("y", HEADER_H * 0.75).attr("dy", "0.35em")
            .attr("fill", pal.highContrast ? pal.foreground : "#4B5563")
            .style("font-family", font.fontFamily.value)
            .style("font-size", "8.5pt").style("font-weight", "700")
            .text(c => truncate(c.title + (c.key === "task" ? skipped : ""), Math.max(1, Math.floor((c.w - 12) / 6.2))));
    }

    private buildLegend(): void {
        const el = this.legend;
        while (el.firstChild) {
            el.removeChild(el.firstChild);
        }
        const ls = this.settings.legend;
        if (!ls.show.value || !this.model || !this.model.tasks.length) {
            return;
        }
        const pal = this.palette;
        const fs = ls.fontSize.value;
        el.style.fontSize = fs + "pt";
        el.style.color = pal.highContrast ? pal.foreground : "#4B5563";
        el.style.background = pal.highContrast ? pal.background : "#FFFFFF";
        el.style.borderTopColor = pal.highContrast ? pal.foreground : "#E5E7EB";
        const root = select(el);
        const item = (draw: (svg: AnySel) => void, label: string, w = 14): void => {
            const it = root.append("span").attr("class", "lg-item");
            const svg = it.append("svg").attr("width", w).attr("height", 14).attr("viewBox", `0 0 ${w} 14`).attr("aria-hidden", "true");
            draw(svg);
            it.append("span").text(label);
        };
        const names = this.statusNames();
        const keys: StatusKey[] = ["inProgress", "testing", "overdue", "completed"];
        const used = new Set(this.model.tasks.map(t => t.statusKey));
        for (const k of keys) {
            if (this.model.hasStatus && !used.has(k)) {
                continue;
            }
            const c = pal.highContrast ? pal.foreground : this.statusColor(k);
            item(svg => { svg.append("circle").attr("cx", 7).attr("cy", 7).attr("r", 5).attr("fill", c); }, names[k]);
        }
        root.append("span").attr("class", "lg-sep");
        const ind = this.settings.indicators;
        const dark = pal.highContrast ? pal.foreground : "#4B5563";
        if (ind.showDeadline.value) {
            item(svg => { svg.append("path").attr("d", diamondPath(7, 7, 5.5)).attr("fill", dark); }, this.t("Legend_Deadline", "Deadline"));
        }
        if (ind.showCompletedCheck.value) {
            const c = pal.highContrast ? pal.foreground : this.statusColor("completed");
            item(svg => {
                svg.append("circle").attr("cx", 7).attr("cy", 7).attr("r", 5.5).attr("fill", pal.highContrast ? pal.background : "#FFFFFF").attr("stroke", c).attr("stroke-width", 1.5);
                svg.append("path").attr("d", "M4.4,7.1 L6.3,9 L9.8,5.2").attr("fill", "none").attr("stroke", c).attr("stroke-width", 1.6).attr("stroke-linecap", "round").attr("stroke-linejoin", "round");
            }, this.t("Legend_Completed", "Completed"));
        }
        if (ind.showOverdueExtension.value) {
            const c = pal.highContrast ? pal.foreground : this.statusColor("overdue");
            item(svg => {
                svg.append("line").attr("x1", 1).attr("x2", 15).attr("y1", 7).attr("y2", 7).attr("stroke", c).attr("stroke-width", 1.75).attr("stroke-dasharray", "4,2.5");
                svg.append("circle").attr("cx", 19).attr("cy", 7).attr("r", 4.5).attr("fill", c);
            }, this.t("Legend_Overdue", "Overdue extension"), 24);
        }
        if (ind.showAtRiskWarning.value) {
            const c = pal.highContrast ? pal.foreground : (ind.warningColor.value.value || "#F28C28");
            item(svg => { drawIcon(svg, { path: ICON_PATHS.warning }, 0, 0, 14, c); }, this.t("Legend_AtRisk", "At risk"));
        }
        if (this.settings.dependencies.show.value && this.model.links.length) {
            const c = pal.highContrast ? pal.foreground : (this.settings.dependencies.color.value.value || "#3A4450");
            item(svg => {
                svg.append("path").attr("d", "M1,3 H8 V10 H14").attr("fill", "none").attr("stroke", c).attr("stroke-width", 1.25);
                svg.append("path").attr("d", "M14,7 L19,10 L14,13 Z").attr("fill", c);
            }, this.t("Legend_Dependency", "Dependency"), 20);
        }
        if (ls.showNote.value) {
            const shading = String(this.settings.bars.shadingMode.value ? this.settings.bars.shadingMode.value.value : "elapsed");
            if (shading !== "none") {
                root.append("span").attr("class", "lg-note").text(shading === "elapsed"
                    ? this.t("Legend_NoteElapsed", "Bar shading = time elapsed, not work completed")
                    : this.t("Legend_NoteProgress", "Bar shading = work completed (% progress)"));
            }
        }
    }

    private statusNames(): StatusNames {
        const st = this.settings.status;
        return {
            inProgress: st.inProgressName.value || "In Progress",
            testing: st.testingName.value || "Testing",
            overdue: st.overdueName.value || "Overdue",
            completed: st.completedName.value || "Completed"
        };
    }

    private toggleGroup(key: string): void {
        if (this.collapsed.has(key)) {
            this.collapsed.delete(key);
        } else {
            this.collapsed.add(key);
        }
        this.relayout();
    }

    // ---------------------------------------------------------------- keyboard

    private onKeyDown(e: KeyboardEvent): void {
        if (!this.rows.length) {
            return;
        }
        let handled = true;
        const page = Math.max(1, Math.floor((this.scroller.clientHeight - HEADER_H) / this.rowH) - 1);
        switch (e.key) {
            case "ArrowDown": this.focusRow = Math.min(this.rows.length - 1, this.focusRow + 1); break;
            case "ArrowUp": this.focusRow = Math.max(0, this.focusRow - 1); break;
            case "PageDown": this.focusRow = Math.min(this.rows.length - 1, this.focusRow + page); break;
            case "PageUp": this.focusRow = Math.max(0, this.focusRow - page); break;
            case "Home": this.focusRow = 0; break;
            case "End": this.focusRow = this.rows.length - 1; break;
            case "ArrowLeft": this.scroller.scrollLeft -= 80; break;
            case "ArrowRight": this.scroller.scrollLeft += 80; break;
            case "Enter":
            case " ": {
                const row = this.rows[this.focusRow];
                if (row && row.kind === "group") {
                    this.toggleGroup(row.group.key);
                } else if (row) {
                    this.selectTask(row.task, e.ctrlKey || e.metaKey || e.shiftKey);
                }
                break;
            }
            case "Escape":
                if (this.allowInteractions()) {
                    this.selectionManager.clear().then(() => this.syncSelection([]));
                }
                break;
            case "ContextMenu":
            case "F10": {
                if (e.key === "F10" && !e.shiftKey) {
                    handled = false;
                    break;
                }
                const row = this.rows[this.focusRow];
                const rect = this.scroller.getBoundingClientRect();
                const y = rect.top + this.rowY(this.focusRow) + this.rowH / 2;
                this.selectionManager.showContextMenu(row && row.kind === "task" ? row.task.selectionId : {}, { x: rect.left + this.labelW + 20, y });
                break;
            }
            default: handled = false;
        }
        if (handled) {
            e.preventDefault();
            this.ensureRowVisible(this.focusRow);
            this.scheduleRender();
        }
    }

    private ensureRowVisible(r: number): void {
        if (r < 0) {
            return;
        }
        const top = r * this.rowH;
        const viewTop = this.scroller.scrollTop;
        const viewH = this.scroller.clientHeight - HEADER_H;
        if (top < viewTop) {
            this.scroller.scrollTop = top;
        } else if (top + this.rowH > viewTop + viewH) {
            this.scroller.scrollTop = top + this.rowH - viewH;
        }
        const row = this.rows[r];
        if (row && row.kind === "task") {
            const bx = (row.task.startMs - this.t0) * this.pxPerMs;
            const visW = this.scroller.clientWidth - this.labelW;
            if (bx < this.scroller.scrollLeft || bx > this.scroller.scrollLeft + visW - 40) {
                this.scroller.scrollLeft = Math.max(0, bx - 40);
            }
        }
    }
}

// -------------------------------------------------------------------- helpers

function drawIcon(g: AnySel, icon: ResolvedIcon, x: number, y: number, size: number, color: string): void {
    if (icon.path) {
        g.append("path")
            .attr("d", icon.path)
            .attr("transform", `translate(${x},${y}) scale(${size / 24})`)
            .attr("fill", color);
    } else if (icon.glyph) {
        g.append("text")
            .attr("x", x + size / 2).attr("y", y + size / 2).attr("dy", "0.35em")
            .attr("text-anchor", "middle")
            .style("font-size", size + "px")
            .attr("fill", color)
            .text(icon.glyph);
    }
}

function diamondPath(cx: number, cy: number, half: number): string {
    return `M${cx},${cy - half} L${cx + half},${cy} L${cx},${cy + half} L${cx - half},${cy} Z`;
}

function truncate(s: string, max: number): string {
    if (s.length <= max) {
        return s;
    }
    return max <= 1 ? "\u2026" : s.slice(0, max - 1) + "\u2026";
}

function parseHex(c: string): [number, number, number] | null {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
    if (!m) {
        return null;
    }
    let h = m[1];
    if (h.length === 3) {
        h = h.split("").map(ch => ch + ch).join("");
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Lighten (amount > 0) or darken (amount < 0) a hex colour. */
function shade(c: string, amount: number): string {
    const rgb = parseHex(c);
    if (!rgb) {
        return c;
    }
    const out = rgb.map(v => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount))));
    return "#" + out.map(v => v.toString(16).padStart(2, "0")).join("");
}

function contrastText(bg: string): string {
    const rgb = parseHex(bg);
    if (!rgb) {
        return "#FFFFFF";
    }
    const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    return lum > 0.6 ? "#252423" : "#FFFFFF";
}
