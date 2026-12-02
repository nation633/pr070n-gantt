/*
 *  PR070N Gantt - converts the Power BI DataView (table or categorical) into a task model.
 *  Copyright (c) PR070N. MIT License.
 */
"use strict";

import powerbi from "powerbi-visuals-api";
import { resolveIcon, ResolvedIcon } from "./icons";

import DataView = powerbi.DataView;
import DataViewMetadataColumn = powerbi.DataViewMetadataColumn;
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
    /** Set when fields are bound but no row could be drawn: explains why (shown instead of the landing page). */
    diagnostic: string | null;
    /** Informational notes (e.g. date hierarchy rebuilt). */
    notes: string[];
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

let dateLocale = "en-US";
/** Day/month order found by scanning the date columns (null = unknown, fall back to the locale). */
let dateOrderOverride: "dmy" | "mdy" | null = null;

function detectDateOrder(cols: (ColumnData | undefined)[]): "dmy" | "mdy" | null {
    for (const c of cols) {
        if (!c) {
            continue;
        }
        for (const v of c.values) {
            if (typeof v === "string") {
                const m = /^\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})/.exec(v);
                if (m) {
                    if (+m[1] > 12) {
                        return "dmy";
                    }
                    if (+m[2] > 12) {
                        return "mdy";
                    }
                }
            }
        }
    }
    return null;
}
const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function mkDate(y: number, m: number, d: number, h = 0, mi = 0, sec = 0): number | null {
    if (!(y >= 1000 && y <= 9999) || m < 1 || m > 12 || d < 1 || d > 31) {
        return null;
    }
    const dt = new Date(y, m - 1, d, h, mi, sec);
    return dt.getMonth() === m - 1 ? dt.getTime() : null;
}

function monthFromName(n: string): number {
    const i = MONTH_NAMES.indexOf(n.slice(0, 3).toLowerCase());
    return i >= 0 ? i + 1 : 0;
}

/** Parses an optional trailing time such as "13:45", "1:45:10 PM" into milliseconds since midnight. */
function timePart(rest: string | undefined): number {
    if (!rest) {
        return 0;
    }
    const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(AM|PM)?/i.exec(rest);
    if (!m) {
        return 0;
    }
    let h = +m[1];
    if (m[4]) {
        const pm = m[4].toUpperCase() === "PM";
        h = (h % 12) + (pm ? 12 : 0);
    }
    return ((h * 60 + +m[2]) * 60 + (m[3] ? +m[3] : 0)) * 1000;
}

/** US-style month-first dates only for en-US style locales; everything else is read day-first. */
function monthFirstLocale(): boolean {
    if (dateOrderOverride !== null) {
        return dateOrderOverride === "mdy";
    }
    return /^en-(US|PH|CA)$/i.test(dateLocale) || dateLocale.toLowerCase() === "en";
}

/**
 * Converts whatever Power BI delivers for a date field into epoch milliseconds (local time).
 * Handles Date objects, ISO / yyyy/mm/dd / dd/mm/yyyy / "15 Jan 2026" text, yyyymmdd numbers,
 * epoch milliseconds or seconds and Excel / DAX serial numbers.
 */
export function coerceDate(v: PrimitiveValue | null | undefined): number | null {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") {
        return null;
    }
    if (v instanceof Date) {
        const t = v.getTime();
        return isNaN(t) ? null : t;
    }
    if (typeof v === "number") {
        if (!isFinite(v)) {
            return null;
        }
        if (Math.abs(v) >= 1e11) {
            return v;
        }
        if (v >= 1e9) {
            return v * 1000;
        }
        if (Number.isInteger(v) && v >= 19000101 && v <= 21001231) {
            return mkDate(Math.floor(v / 10000), Math.floor(v / 100) % 100, v % 100);
        }
        if (v >= 1 && v < 200000) {
            const d = new Date(1899, 11, 30);
            d.setDate(d.getDate() + Math.floor(v));
            return d.getTime() + Math.round((v - Math.floor(v)) * DAY_MS);
        }
        return null;
    }
    const str = String(v).trim();
    if (!str) {
        return null;
    }
    if (/^-?\d+(\.\d+)?$/.test(str)) {
        if (/^\d{4}$/.test(str)) {
            const y = +str;
            return y >= 1900 && y <= 2200 ? mkDate(y, 1, 1) : null;
        }
        return coerceDate(Number(str));
    }
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(.*))?$/.exec(str);
    if (m) {
        if (m[4] && /(Z|[+-]\d{2}:?\d{2})\s*$/i.test(m[4]) && /^\d{4}-\d{2}-\d{2}T/.test(str)) {
            const t = Date.parse(str);
            if (!isNaN(t)) {
                return t;
            }
        }
        const base = mkDate(+m[1], +m[2], +m[3]);
        return base === null ? null : base + timePart(m[4]);
    }
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[,T\s]+(.*))?$/.exec(str);
    if (m) {
        const a = +m[1];
        const b = +m[2];
        const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
        let d = a;
        let mo = b;
        if (a > 12) {
            d = a;
            mo = b;
        } else if (b > 12) {
            d = b;
            mo = a;
        } else if (monthFirstLocale()) {
            d = b;
            mo = a;
        }
        const base = mkDate(y, mo, d);
        return base === null ? null : base + timePart(m[4]);
    }
    m = /^(?:[A-Za-z]+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?[\s\-/,.]+([A-Za-z]{3,9})\.?[\s\-/,.]+(\d{4})(?:[,T\s]+(.*))?$/.exec(str);
    if (m && monthFromName(m[2])) {
        const base = mkDate(+m[3], monthFromName(m[2]), +m[1]);
        return base === null ? null : base + timePart(m[4]);
    }
    m = /^(?:[A-Za-z]+,?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:[,T\s]+(.*))?$/.exec(str);
    if (m && monthFromName(m[1])) {
        const base = mkDate(+m[3], monthFromName(m[1]), +m[2]);
        return base === null ? null : base + timePart(m[4]);
    }
    m = /^(\d{4})(\d{2})(\d{2})$/.exec(str);
    if (m) {
        return mkDate(+m[1], +m[2], +m[3]);
    }
    if (!/(^|\D)(1[89]|2[01])\d{2}(\D|$)/.test(str)) {
        return null;
    }
    const t = Date.parse(str);
    if (isNaN(t)) {
        return null;
    }
    const y = new Date(t).getFullYear();
    return y >= 1000 && y <= 9999 ? t : null;
}

export function toTime(v: PrimitiveValue | null | undefined): number | null {
    return coerceDate(v);
}

function toNumber(v: PrimitiveValue | null | undefined): number | null {
    if (v === null || v === undefined || v === "") {
        return null;
    }
    if (typeof v === "number") {
        return isFinite(v) ? v : null;
    }
    if (typeof v === "string") {
        const t = v.replace("%", "").trim();
        const n = parseFloat(/^-?\d+,\d+$/.test(t) ? t.replace(",", ".") : t.replace(/,/g, ""));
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

export interface ColumnData {
    source: DataViewMetadataColumn;
    values: PrimitiveValue[];
    highlights?: PrimitiveValue[];
}

interface RoleColumns {
    task?: ColumnData;
    taskId?: ColumnData;
    group?: ColumnData;
    start?: ColumnData;
    end?: ColumnData;
    progress?: ColumnData;
    milestone?: ColumnData;
    predecessor?: ColumnData;
    owner?: ColumnData;
    status?: ColumnData;
    deadline?: ColumnData;
    daysLeft?: ColumnData;
    icon?: ColumnData;
    label?: ColumnData;
    tooltips: ColumnData[];
}

/** Rows of the incoming DataView, independent of whether Power BI delivered a table or a categorical view. */
interface RowSource {
    n: number;
    columns: ColumnData[];
    rowObjects: (i: number) => DataViewObjects | undefined;
    selection: (host: IVisualHost, i: number) => ISelectionId;
}

function mergeObjects(o: unknown): DataViewObjects | undefined {
    if (!o) {
        return undefined;
    }
    if (Array.isArray(o)) {
        const out: { [k: string]: unknown } = {};
        let any = false;
        for (const e of o) {
            if (e && typeof e === "object") {
                for (const k of Object.keys(e)) {
                    out[k] = Object.assign({}, out[k] as object, (e as { [k: string]: unknown })[k] as object);
                    any = true;
                }
            }
        }
        return any ? out as DataViewObjects : undefined;
    }
    return o as DataViewObjects;
}

function readSource(dataView: DataView): RowSource | null {
    const table = dataView.table;
    if (table && table.columns && table.columns.length) {
        const rows = table.rows || [];
        const columns: ColumnData[] = table.columns.map((c, j) => ({ source: c, values: rows.map(r => r[j]) }));
        return {
            n: rows.length,
            columns,
            rowObjects: i => mergeObjects(rows[i] ? rows[i].objects : undefined),
            selection: (host, i) => {
                try {
                    return host.createSelectionIdBuilder().withTable(table, i).createSelectionId();
                } catch (e) {
                    return host.createSelectionIdBuilder().withMeasure("gantt-row-" + i).createSelectionId();
                }
            }
        };
    }
    const cat = dataView.categorical;
    if (cat && ((cat.categories && cat.categories.length) || (cat.values && cat.values.length))) {
        const categories = cat.categories || [];
        const columns: ColumnData[] = [];
        categories.forEach(c => columns.push({ source: c.source, values: c.values }));
        (cat.values || []).forEach(c => columns.push({ source: c.source, values: c.values, highlights: c.highlights }));
        const n = columns.reduce((m, c) => Math.max(m, c.values.length), 0);
        const first = categories[0];
        return {
            n,
            columns,
            rowObjects: i => first && first.objects ? first.objects[i] : undefined,
            selection: (host, i) => first
                ? host.createSelectionIdBuilder().withCategory(first, i).createSelectionId()
                : host.createSelectionIdBuilder().withMeasure("gantt-row-" + i).createSelectionId()
        };
    }
    return null;
}

const DATE_ROLES = ["start", "end", "deadline"];
const TEXT_ROLES = ["task", "taskId", "group", "owner", "status"];

function monthNumber(v: PrimitiveValue | null | undefined): number {
    if (typeof v === "number") {
        return v >= 1 && v <= 12 ? Math.floor(v) : 0;
    }
    if (typeof v === "string") {
        const t = v.trim();
        if (/^\d{1,2}$/.test(t)) {
            const n = +t;
            return n >= 1 && n <= 12 ? n : 0;
        }
        return monthFromName(t);
    }
    return 0;
}

function leadingInt(v: PrimitiveValue | null | undefined): number {
    if (typeof v === "number") {
        return Math.floor(v);
    }
    const m = /\d+/.exec(String(v === null || v === undefined ? "" : v));
    return m ? +m[0] : 0;
}

/**
 * A date field added with "auto date/time" arrives as several columns (Year, Quarter, Month, Day).
 * Rebuild one date from the levels, or use the lowest level that parses as a date.
 */
function mergeDateColumns(cols: ColumnData[], notes: string[]): ColumnData {
    const typed = cols.find(c => c.source.type && c.source.type.dateTime);
    if (typed) {
        return typed;
    }
    const byName = (re: RegExp) => cols.find(c => re.test(c.source.displayName || ""));
    const year = byName(/year/i);
    const month = byName(/month/i);
    const day = byName(/^day$|\bday\b/i);
    const quarter = byName(/quarter|qtr/i);
    if (year) {
        const n = year.values.length;
        const values: PrimitiveValue[] = [];
        for (let i = 0; i < n; i++) {
            const y = leadingInt(year.values[i]);
            let m = month ? monthNumber(month.values[i]) : 0;
            if (!m && quarter) {
                const q = leadingInt(quarter.values[i]);
                m = q >= 1 && q <= 4 ? (q - 1) * 3 + 1 : 0;
            }
            const d = day ? leadingInt(day.values[i]) : 1;
            const t = y >= 1000 ? mkDate(y, m || 1, d >= 1 ? d : 1) : null;
            values.push(t === null ? null : new Date(t));
        }
        notes.push((cols[0].source.displayName || "Date") + ": rebuilt from date hierarchy levels. For exact dates, choose the plain date field instead of the hierarchy.");
        return { source: cols[0].source, values };
    }
    notes.push((cols[cols.length - 1].source.displayName || "Date") + ": several fields were bound to one date role; the last one was used.");
    return cols[cols.length - 1];
}

function mergeTextColumns(cols: ColumnData[]): ColumnData {
    const n = cols[0].values.length;
    const values: PrimitiveValue[] = [];
    for (let i = 0; i < n; i++) {
        const parts = cols.map(c => c.values[i]).filter(v => v !== null && v !== undefined && v !== "").map(v => v instanceof Date ? v.toLocaleDateString(dateLocale) : String(v));
        values.push(parts.length ? parts.join(" \u00B7 ") : null);
    }
    return { source: cols[0].source, values };
}

/** Role lookup uses column.roles (not position or query name), so it works for table and categorical views. */
function mapRoles(columns: ColumnData[], notes: string[]): RoleColumns {
    const all: { [role: string]: ColumnData[] } = {};
    for (const c of columns) {
        const roles = c.source.roles || {};
        for (const role of Object.keys(roles)) {
            if (roles[role]) {
                (all[role] = all[role] || []).push(c);
            }
        }
    }
    const cols: RoleColumns = { tooltips: all.tooltips || [] };
    for (const role of Object.keys(all)) {
        if (role === "tooltips") {
            continue;
        }
        const list = all[role];
        let col = list[0];
        if (list.length > 1) {
            if (DATE_ROLES.indexOf(role) >= 0) {
                col = mergeDateColumns(list, notes);
            } else if (TEXT_ROLES.indexOf(role) >= 0) {
                col = mergeTextColumns(list);
            }
        }
        (cols as unknown as { [k: string]: ColumnData })[role] = col;
    }
    return cols;
}

function describeSample(c: ColumnData | undefined, test: (v: PrimitiveValue) => boolean): string {
    if (!c) {
        return "";
    }
    for (const v of c.values) {
        if (v !== null && v !== undefined && v !== "" && !test(v)) {
            const type = v instanceof Date ? "Date" : typeof v;
            return ` Sample value: "${v instanceof Date ? v.toString() : String(v)}" (${type}).`;
        }
    }
    return "";
}

function emptyModel(diagnostic: string, notes: string[], columnNames?: GanttModel["columnNames"]): GanttModel {
    return {
        tasks: [], groups: [], links: [], hasGroups: false, hasProgress: false, hasIcons: false, hasLabelField: false,
        hasOwner: false, hasStatus: false, hasHighlights: false, minMs: Date.now(), maxMs: Date.now() + DAY_MS, skipped: 0,
        columnNames: columnNames || { task: "", start: "", end: "", progress: "", group: "", label: "", owner: "", status: "", deadline: "" },
        diagnostic, notes
    };
}

/**
 * Builds the task model. Returns null only when nothing is bound at all (landing page).
 * When fields are bound but nothing can be drawn, the model has no tasks and a `diagnostic` explaining why.
 */
export function buildModel(dataView: DataView | undefined, host: IVisualHost, opts: ModelOptions): GanttModel | null {
    if (!dataView) {
        return null;
    }
    const src = readSource(dataView);
    if (!src) {
        return null;
    }
    const notes: string[] = [];
    dateLocale = host.locale || "en-US";
    const cols = mapRoles(src.columns, notes);
    dateOrderOverride = detectDateOrder([cols.start, cols.end, cols.deadline]);
    const bound = src.columns.filter(c => c.source.roles && Object.keys(c.source.roles).some(r => c.source.roles[r]));
    if (!bound.length) {
        return null;
    }
    const nameOf = (c?: ColumnData) => c ? c.source.displayName : "";
    const names = {
        task: nameOf(cols.task), start: nameOf(cols.start), end: nameOf(cols.end),
        progress: nameOf(cols.progress), group: nameOf(cols.group), label: nameOf(cols.label),
        owner: nameOf(cols.owner), status: nameOf(cols.status), deadline: nameOf(cols.deadline)
    };
    if (!cols.task) {
        return emptyModel("Task is not bound. Add a field to Task (one row per task).", notes, names);
    }
    if (!cols.start && !cols.end) {
        return emptyModel("Add a field to Start date and/or End date (bound so far: " + bound.map(c => c.source.displayName).join(", ") + ").", notes, names);
    }
    if (src.n === 0) {
        return emptyModel("The bound fields returned no rows. Check report, page and visual filters.", notes, names);
    }
    const locale = host.locale || "en-US";
    const taskCol = cols.task;
    const n = src.n;
    const highlightCols = src.columns.filter(c => !!c.highlights);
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
        const objects: DataViewObjects | undefined = src.rowObjects(i);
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

        const selectionId = src.selection(host, i);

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

    if (tasks.length) {
        const ok = (v: PrimitiveValue) => coerceDate(v) !== null;
        for (const [label, c, nm] of [["Start date", cols.start, names.start], ["End date", cols.end, names.end]] as [string, ColumnData | undefined, string][]) {
            if (c && !c.values.some(ok)) {
                notes.push(`${label} values (${nm}) could not be read as dates and were ignored.` + describeSample(c, ok));
            }
        }
    }
    let diagnostic: string | null = null;
    if (!tasks.length) {
        const isDate = (v: PrimitiveValue) => coerceDate(v) !== null;
        const parts: string[] = [];
        if (cols.start && !cols.start.values.some(isDate)) {
            parts.push(`Start date values (${names.start}) could not be read as dates.` + describeSample(cols.start, isDate));
        }
        if (cols.end && !cols.end.values.some(isDate)) {
            parts.push(`End date values (${names.end}) could not be read as dates.` + describeSample(cols.end, isDate));
        }
        if (!parts.length) {
            parts.push("None of the " + n + " rows has a readable Start or End date (all blank).");
        }
        parts.push("Tip: bind the plain date column (not the Date Hierarchy) or convert text to a Date type in Power Query.");
        diagnostic = parts.join(" ");
    }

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
        columnNames: names,
        diagnostic,
        notes
    };
}
