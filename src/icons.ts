/*
 *  PR070N Gantt - bundled icon set (24x24 viewBox paths). No external resources are loaded.
 *  Copyright (c) PR070N. MIT License.
 */
"use strict";

export const ICON_PATHS: Record<string, string> = {
    flag: "M5 2h2v20H5zM7 3h11l-2.5 4L18 11H7z",
    star: "M12 2l2.9 6.6 7.1.7-5.4 4.8 1.6 7L12 17.4 5.8 21.1l1.6-7L2 9.3l7.1-.7z",
    warning: "M12 2L1 21h22L12 2zm-1 7h2v6h-2V9zm0 8h2v2h-2v-2z",
    check: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.5 14.5L6 12l1.5-1.5 3 3 6-6L18 9l-7.5 7.5z",
    circle: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
    cross: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.2 12.8l-1.4 1.4L12 13.4l-2.8 2.8-1.4-1.4 2.8-2.8-2.8-2.8 1.4-1.4 2.8 2.8 2.8-2.8 1.4 1.4-2.8 2.8z",
    arrow: "M4 11h12.2l-5.6-5.6L12 4l8 8-8 8-1.4-1.4 5.6-5.6H4z",
    up: "M12 4l8 8h-5v8h-6v-8H4z",
    down: "M12 20l-8-8h5V4h6v8h5z",
    clock: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 10.4l4 2.4-.8 1.3L11 13V6h2v6.4z",
    info: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z",
    diamond: "M12 2l10 10-10 10L2 12z",
    person: "M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-4.4 0-9 2.2-9 5v3h18v-3c0-2.8-4.6-5-9-5z"
};

const ALIASES: Record<string, string> = {
    tick: "check", ok: "check", done: "check", complete: "check", completed: "check", "check-circle": "check",
    alert: "warning", risk: "warning", "at risk": "warning", caution: "warning", triangle: "warning",
    x: "cross", error: "cross", blocked: "cross", fail: "cross", failed: "cross", late: "cross",
    dot: "circle", status: "circle", "arrow-right": "arrow", right: "arrow", next: "arrow",
    "arrow-up": "up", increase: "up", "arrow-down": "down", decrease: "down",
    time: "clock", waiting: "clock", pending: "clock", milestone: "diamond", owner: "person", user: "person",
    favorite: "star", important: "star", priority: "star", goal: "flag"
};

export interface ResolvedIcon {
    /** SVG path when the value maps to the bundled icon set. */
    path?: string;
    /** Literal glyph (emoji / unicode) when the value is not a known icon name. Rendered as text, never as HTML. */
    glyph?: string;
}

const cache = new Map<string, ResolvedIcon | null>();

export function resolveIcon(raw: unknown): ResolvedIcon | null {
    if (raw === null || raw === undefined) {
        return null;
    }
    const text = String(raw).trim();
    if (!text) {
        return null;
    }
    const hit = cache.get(text);
    if (hit !== undefined) {
        return hit;
    }
    const key = text.toLowerCase();
    const name = ICON_PATHS[key] ? key : ALIASES[key];
    let result: ResolvedIcon | null;
    if (name && ICON_PATHS[name]) {
        result = { path: ICON_PATHS[name] };
    } else if (Array.from(text).length <= 3) {
        result = { glyph: text };
    } else {
        result = null;
    }
    cache.set(text, result);
    return result;
}
