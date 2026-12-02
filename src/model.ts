/*
 *  PR070N Gantt - converts the Power BI categorical DataView into a task model.
 *  Copyright (c) PR070N. MIT License.
 */
"use strict";

import powerbi from "powerbi-visuals-api";
import { resolveIcon, ResolvedIcon } from "./icons";

import DataView = powerbi.DataView;
import DataViewCategoryColumn = powerbi.DataViewCategoryColumn;
import DataViewValueColumn = powerbi.DataViewValueColumn;
import DataViewObjects = powerbi.DataViewObjects;
import PrimitiveValue = powerbi.PrimitiveValue;
import ISelectionId = powerbi.visuals.ISelectionId;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;

export const DAY_MS = 86400000;

export interface TooltipField {
    displayName: string;
    value: string;
}

export type StatusKey = "inProgress" | "testing" | "overdue" | "completed" | "other";

export interface StatusNames {
    inProgress: string;
    testing: string;
    overdue: string;
    completed: string;
}

export interface GanttTask {
    /** Row index in the DataView category column. */
    index: number;
    id: string;
    name: string;
    group: string | null;
    owner: string | null;
    /** Status text as provided by the data (null when no Status field). */
    statusText: string | null;
    statusKey: StatusKey;
    completed: boolean;
    /** Deadline passed (or status says overdue) and not completed. */
    overdue: boolean;
    atRisk: boolean;
    /** Calendar days from today to the deadline (negative when late); null for completed tasks. */
    daysLeft: number | null;
    /** Deadline (inclusive date as provided, or the raw end date). */
    deadlineMs: number;
    /** Deadline position on the timeline (end of the deadline day when End is inclusive). */
    deadlineDrawMs: number;
    /** Fraction of the bar's duration elapsed by today (0-1). */
    elapsed: number;
    startMs: number;
    /** Exclusive end used for drawing (inclusive end + 1 day when configured). */
    endMs: number;
    /** End as provided by the data. */
    rawEndMs: number;
    progress: number | null;
    milestone: boolean;
    predecessors: string[];
    icon: ResolvedIcon | null;
    label: PrimitiveValue | null;
    tooltipFields: TooltipField[];
    selectionId: ISelectionId;
    highlighted: boolean;
    /** Per-row conditional formatting results (fx). */
    cf: { fill?: string; progressFill?: string; milestoneFill?: string; labelColor?: string; iconColor?: string; pillFill?: string };
}

export interface GanttGroup {
    key: string;
    name: string;
    tasks: GanttTask[];
    startMs: number;
    endMs: number;
    progress: number | null;
}

export interface GanttLink {
    from: GanttTask;
    to: GanttTask;
}

export interface GanttModel {
    tasks: GanttTask[];
    groups: GanttGroup[];
    links: GanttLink[];
    hasGroups: boolean;
    hasProgress: boolean;
    hasIcons: boolean;
    hasLabelField: boolean;
    hasOwner: boolean;
    hasStatus: boolean;
    hasHighlights: boolean;
    minMs: number;
    maxMs: number;
    skipped: number;
    columnNames: { task: string; start: string; end: string; progress: string; group: string; label: string; owner: string; status: string; deadline: string };
}

export interface ModelOptions {
    endInclusive: boolean;
    sortBy: string;
    groupSort: string;
    todayMs: number;
    atRiskDays: number;
    statusNames: StatusNames;
}

const SYNONYMS: Record<Exclude<StatusKey, "other">, string[]> = {
    completed: ["completed", "complete", "done", "closed", "finished", "delivered"],
    overdue: ["overdue", "late", "delayed", "pastdue", "behind"],
    testing: ["testing", "test", "qa", "review", "inreview", "uat", "validation"],
    inProgress: ["inprogress", "active", "ongoing", "started", "wip", "ontrack", "progress"]
};

function norm(v: string): string {
    return v.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function classifyStatus(text: string, names: StatusNames): StatusKey {
    const k = norm(text);
    if (!k) {
        return "other";
    }
    const order: Exclude<StatusKey, "other">[] = ["completed", "overdue", "testing", "inProgress"];
    for (const key of order) {
        if (names[key] && norm(names[key]) === k) {
            return key;
        }
    }
    for (const key of order) {
        if (SYNONYMS[key].indexOf(k) >= 0) {
            return key;
        }
    }
    return "other";
}

const TRUE_STRINGS = new Set(["true", "yes", "y", "1", "x", "milestone", "m"]);

export function toTime(v: PrimitiveValue | null | undefined): number | null {
    if (v === null || v === undefined || v === "") {
        return null;
    }
    if (v instanceof Date) {
        const t = v.getTime();
        return isNaN(t) ? null : t;
    }
    if (typeof v === "number") {
        // Epoch milliseconds, or an Excel/OLE serial date (days since 1899-12-30).
        if (Math.abs(v) > 1e10) {
            return v;
        }
        if (v > 0 && v < 200000) {
            const d = new Date(1899, 11, 30);
            d.setDate(d.getDate() + Math.floor(v));
            return d.getTime();
        }
        return null;
    }
    if (typeof v === "string") {
        const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
        if (iso) {
            return new Date(+iso[1], +iso[2] - 1, +iso[3]).getTime();
        }
        const t = Date.parse(v);
        return isNaN(t) ? null : t;
    }
    return null;
}

function toNumber(v: PrimitiveValue | null | undefined): number | null {
    if (v === null || v === undefined || v === "") {
        return null;
    }
    if (typeof v === "number") {
        return isFinite(v) ? v : null;
    }
    if (typeof v === "string") {
        const n = parseFloat(v.replace("%", ""));
        return isFinite(n) ? n : null;
    }
    if (typeof v === "boolean") {
        return v ? 1 : 0;
    }
    return null;
}

function isTruthy(v: PrimitiveValue | null | undefined): boolean {
    if (v === null || v === undefined) {
        return false;
    }
    if (typeof v === "boolean") {
        return v;
    }
    if (typeof v === "number") {
        return v !== 0;
    }
    return TRUE_STRINGS.has(String(v).trim().toLowerCase());
}

function startOfDay(ms: number): number {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
}

function isMidnight(ms: number): boolean {
    const d = new Date(ms);
    return d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;
}

function objColor(objects: DataViewObjects | undefined, objectName: string, prop: string): string | undefined {
    if (!objects) {
        return undefined;
    }
    const o = objects[objectName];
    if (!o) {
        return undefined;
    }
    const fill = o[prop] as powerbi.Fill | undefined;
    return fill && fill.solid && fill.solid.color ? fill.solid.color : undefined;
}

export function formatValue(v: PrimitiveValue | null | undefined, column: powerbi.DataViewMetadataColumn | undefined, locale: string): string {
    if (v === null || v === undefined) {
        return "";
    }
    if (v instanceof Date) {
        return v.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
    }
    if (typeof v === "number") {
        const fmt = column && column.format ? column.format : "";
        if (fmt.indexOf("%") >= 0) {
            return (v * 100).toLocaleString(locale, { maximumFractionDigits: 1 }) + "%";
        }
        return v.toLocaleString(locale, { maximumFractionDigits: 2 });
    }
    return String(v);
}

interface RoleColumns {
    task?: DataViewCategoryColumn;
    taskId?: DataViewValueColumn | DataViewCategoryColumn;
    group?: DataViewValueColumn | DataViewCategoryColumn;
    start?: DataViewValueColumn | DataViewCategoryColumn;
    end?: DataViewValueColumn | DataViewCategoryColumn;
    progress?: DataViewValueColumn | DataViewCategoryColumn;
    milestone?: DataViewValueColumn | DataViewCategoryColumn;
    predecessor?: DataViewValueColumn | DataViewCategoryColumn;
    owner?: DataViewValueColumn | DataViewCategoryColumn;
    status?: DataViewValueColumn | DataViewCategoryColumn;
    deadline?: DataViewValueColumn | DataViewCategoryColumn;
    daysLeft?: DataViewValueColumn | DataViewCategoryColumn;
    icon?: DataViewValueColumn | DataViewCategoryColumn;
    label?: DataViewValueColumn | DataViewCategoryColumn;
    tooltips: (DataViewValueColumn | DataViewCategoryColumn)[];
}

function mapRoles(dataView: DataView): RoleColumns {
    const cols: RoleColumns = { tooltips: [] };
    const cat = dataView.categorical;
    const all: (DataViewValueColumn | DataViewCategoryColumn)[] = [];
    (cat.categories || []).forEach(c => all.push(c));
    (cat.values || []).forEach(c => all.push(c));
    for (const c of all) {
        const roles = c.source.roles || {};
        for (const role of Object.keys(roles)) {
            if (!roles[role]) {
                continue;
            }
            if (role === "tooltips") {
                cols.tooltips.push(c);
            } else if (role === "task") {
                cols.task = c as DataViewCategoryColumn;
            } else if (!cols[role]) {
                cols[role] = c;
            }
        }
    }
    return cols;
}

/** Returns null when the required roles (Task + Start or End) are missing: the landing page is shown instead. */
export function buildModel(dataView: DataView | undefined, host: IVisualHost, opts: ModelOptions): GanttModel | null {
    if (!dataView || !dataView.categorical || !dataView.categorical.categories || !dataView.categorical.categories.length) {
        return null;
    }
    const cols = mapRoles(dataView);
    if (!cols.task || (!cols.start && !cols.end)) {
        return null;
    }
    const locale = host.locale || "en-US";
    const taskCol = cols.task;
    const n = taskCol.values.length;
    const categories = dataView.categorical.categories;
    const valueCols = dataView.categorical.values || [];
    const highlightCols = valueCols.filter(c => !!c.highlights);
    const hasHighlights = highlightCols.length > 0;

    // Progress scale auto-detect: any value > 1 means the field is 0-100.
    let progressScale = 1;
    if (cols.progress) {
        for (let i = 0; i < n; i++) {
            const p = toNumber(cols.progress.values[i]);
            if (p !== null && p > 1.0001) {
                progressScale = 100;
                break;
            }
        }
    }

    const tasks: GanttTask[] = [];
    let skipped = 0;
    let minMs = Infinity;
    let maxMs = -Infinity;

    for (let i = 0; i < n; i++) {
        let s = cols.start ? toTime(cols.start.values[i]) : null;
        let e = cols.end ? toTime(cols.end.values[i]) : null;
        if (s === null && e === null) {
            skipped++;
            continue;
        }
        if (s === null) {
            s = e;
        }
        if (e === null) {
            e = s;
        }
        if (e < s) {
            const t = s;
            s = e;
            e = t;
        }
        const flag = cols.milestone ? isTruthy(cols.milestone.values[i]) : false;
        const sameDay = startOfDay(s) === startOfDay(e) && (e - s) < DAY_MS && isMidnight(s) && isMidnight(e);
        const milestone = flag || sameDay;
        let drawEnd = e;
        if (!milestone && opts.endInclusive && isMidnight(e)) {
            drawEnd = e + DAY_MS;
        }
        if (milestone) {
            drawEnd = s;
        }

        const rawName = taskCol.values[i];
        const name = rawName === null || rawName === undefined ? "(Blank)" : (rawName instanceof Date ? formatValue(rawName, taskCol.source, locale) : String(rawName));
        const idVal = cols.taskId ? cols.taskId.values[i] : null;
        const id = idVal === null || idVal === undefined || idVal === "" ? name : String(idVal);
        const groupVal = cols.group ? cols.group.values[i] : null;
        const group = cols.group ? (groupVal === null || groupVal === undefined || groupVal === "" ? "(Blank)" : (groupVal instanceof Date ? formatValue(groupVal, cols.group.source, locale) : String(groupVal))) : null;

        let progress: number | null = null;
        if (cols.progress) {
            const p = toNumber(cols.progress.values[i]);
            if (p !== null) {
                progress = Math.max(0, Math.min(1, p / progressScale));
            }
        }

        const ownerVal = cols.owner ? cols.owner.values[i] : null;
        const owner = ownerVal === null || ownerVal === undefined || ownerVal === "" ? null : String(ownerVal);
        const statusVal = cols.status ? cols.status.values[i] : null;
        const statusText = statusVal === null || statusVal === undefined || statusVal === "" ? null : String(statusVal);
        const dl = cols.deadline ? toTime(cols.deadline.values[i]) : null;
        const deadlineMs = dl !== null ? dl : e;
        const deadlineDrawMs = milestone ? s : (opts.endInclusive && isMidnight(deadlineMs) ? deadlineMs + DAY_MS : deadlineMs);
        const todayStart = startOfDay(opts.todayMs);
        let statusKey: StatusKey = statusText !== null ? classifyStatus(statusText, opts.statusNames) : "other";
        const completed = statusKey === "completed" || (statusText === null && progress !== null && progress >= 0.9999);
        if (statusText === null) {
            statusKey = completed ? "completed" : (startOfDay(deadlineMs) < todayStart ? "overdue" : (s <= opts.todayMs ? "inProgress" : "other"));
        }
        const overdue = !completed && (statusKey === "overdue" || startOfDay(deadlineMs) < todayStart);
        let daysLeft: number | null = completed ? null : Math.round((startOfDay(deadlineMs) - todayStart) / DAY_MS);
        if (cols.daysLeft) {
            const ov = toNumber(cols.daysLeft.values[i]);
            if (ov !== null) {
                daysLeft = Math.round(ov);
            }
        }
        const atRisk = !completed && daysLeft !== null && daysLeft >= 0 && daysLeft <= opts.atRiskDays;
        const span = drawEnd - s;
        const elapsed = completed ? 1 : (span <= 0 ? (opts.todayMs >= s ? 1 : 0) : Math.max(0, Math.min(1, (opts.todayMs - s) / span)));

        const predRaw = cols.predecessor ? cols.predecessor.values[i] : null;
        const predecessors = predRaw === null || predRaw === undefined ? [] : String(predRaw).split(/[,;|]/).map(x => x.trim()).filter(x => x.length > 0);

        let highlighted = true;
        if (hasHighlights) {
            highlighted = highlightCols.some(c => c.highlights[i] !== null && c.highlights[i] !== undefined);
        }

        // Conditional formatting (fx) results arrive on the category column objects for each row.
        const objects: DataViewObjects | undefined = categories[0].objects ? categories[0].objects[i] : undefined;
        const cf = {
            fill: objColor(objects, "bars", "fill"),
            progressFill: objColor(objects, "bars", "progressFill"),
            milestoneFill: objColor(objects, "bars", "milestoneFill"),
            labelColor: objColor(objects, "dataLabels", "color"),
            iconColor: objColor(objects, "icons", "color"),
            pillFill: objColor(objects, "status", "pillFill")
        };

        const tooltipFields: TooltipField[] = [];
        for (const tc of cols.tooltips) {
            tooltipFields.push({ displayName: tc.source.displayName, value: formatValue(tc.values[i], tc.source, locale) });
        }

        const selectionId = host.createSelectionIdBuilder().withCategory(taskCol, i).createSelectionId();

        tasks.push({
            index: i, id, name, group, owner, statusText, statusKey, completed, overdue, atRisk, daysLeft, deadlineMs, deadlineDrawMs, elapsed,
            startMs: s, endMs: drawEnd, rawEndMs: e, progress, milestone,
            predecessors,
            icon: cols.icon ? resolveIcon(cols.icon.values[i]) : null,
            label: cols.label ? cols.label.values[i] : null,
            tooltipFields, selectionId, highlighted, cf
        });
        if (s < minMs) {
            minMs = s;
        }
        if (drawEnd > maxMs) {
            maxMs = drawEnd;
        }
        if (deadlineDrawMs > maxMs) {
            maxMs = deadlineDrawMs;
        }
        if (overdue && opts.todayMs > maxMs) {
            maxMs = opts.todayMs + DAY_MS;
        }
    }

    if (opts.sortBy === "start") {
        tasks.sort((a, b) => (a.startMs - b.startMs) || (a.endMs - b.endMs) || (a.index - b.index));
    }

    // Groups in order of first appearance (which follows the sort above).
    const groupMap = new Map<string, GanttGroup>();
    const groups: GanttGroup[] = [];
    if (cols.group) {
        for (const t of tasks) {
            const key = t.group || "(Blank)";
            let g = groupMap.get(key);
            if (!g) {
                g = { key, name: key, tasks: [], startMs: Infinity, endMs: -Infinity, progress: null };
                groupMap.set(key, g);
                groups.push(g);
            }
            g.tasks.push(t);
            g.startMs = Math.min(g.startMs, t.startMs);
            g.endMs = Math.max(g.endMs, t.endMs);
        }
        for (const g of groups) {
            // Duration-weighted progress for the group summary bar.
            let num = 0;
            let den = 0;
            for (const t of g.tasks) {
                if (t.progress !== null) {
                    const w = Math.max(DAY_MS, t.endMs - t.startMs);
                    num += t.progress * w;
                    den += w;
                }
            }
            g.progress = den > 0 ? num / den : null;
        }
        if (opts.groupSort === "name") {
            groups.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
        } else if (opts.groupSort === "start") {
            groups.sort((a, b) => (a.startMs - b.startMs) || (a.endMs - b.endMs));
        }
    }

    // Resolve finish-to-start dependencies by ID first, then by task name (case-insensitive).
    const byId = new Map<string, GanttTask>();
    const byName = new Map<string, GanttTask>();
    for (const t of tasks) {
        if (!byId.has(t.id.toLowerCase())) {
            byId.set(t.id.toLowerCase(), t);
        }
        if (!byName.has(t.name.toLowerCase())) {
            byName.set(t.name.toLowerCase(), t);
        }
    }
    const links: GanttLink[] = [];
    for (const t of tasks) {
        for (const p of t.predecessors) {
            const key = p.toLowerCase();
            const from = byId.get(key) || byName.get(key);
            if (from && from !== t) {
                links.push({ from, to: t });
            }
        }
    }

    const nameOf = (c?: DataViewValueColumn | DataViewCategoryColumn) => c ? c.source.displayName : "";
    return {
        tasks, groups, links,
        hasGroups: groups.length > 0,
        hasProgress: !!cols.progress,
        hasIcons: !!cols.icon,
        hasLabelField: !!cols.label,
        hasOwner: !!cols.owner,
        hasStatus: !!cols.status,
        hasHighlights,
        minMs: isFinite(minMs) ? minMs : Date.now(),
        maxMs: isFinite(maxMs) ? maxMs : Date.now() + DAY_MS,
        skipped,
        columnNames: {
            task: nameOf(cols.task), start: nameOf(cols.start), end: nameOf(cols.end),
            progress: nameOf(cols.progress), group: nameOf(cols.group), label: nameOf(cols.label),
            owner: nameOf(cols.owner), status: nameOf(cols.status), deadline: nameOf(cols.deadline)
        }
    };
}
