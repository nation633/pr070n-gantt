/*
 *  PR070N Gantt - Power BI custom visual
 *  Copyright (c) PR070N. MIT License.
 */
"use strict";

import powerbi from "powerbi-visuals-api";
import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";
import { dataViewWildcard } from "powerbi-visuals-utils-dataviewutils";

import FormattingSettingsCard = formattingSettings.SimpleCard;
import FormattingSettingsSlice = formattingSettings.Slice;
import FormattingSettingsModel = formattingSettings.Model;

/** Selector used by every "fx" (conditional formatting) colour property: rule results arrive per task row. */
function cfSelector(): powerbi.data.Selector {
    return dataViewWildcard.createDataViewWildcardSelector(dataViewWildcard.DataViewWildcardMatchingOption.InstancesAndTotals);
}

function cfColor(name: string, displayName: string, value: string, description?: string): formattingSettings.ColorPicker {
    return new formattingSettings.ColorPicker({
        name,
        displayName,
        description,
        value: { value },
        selector: cfSelector(),
        instanceKind: powerbi.VisualEnumerationInstanceKinds.ConstantOrRule
    });
}

export const ZOOM_ITEMS: powerbi.IEnumMember[] = [
    { value: "fit", displayName: "Fit to width" },
    { value: "day", displayName: "Day" },
    { value: "week", displayName: "Week" },
    { value: "month", displayName: "Month" }
];

const LABEL_POSITIONS: powerbi.IEnumMember[] = [
    { value: "insideStart", displayName: "Inside start" },
    { value: "insideEnd", displayName: "Inside end" },
    { value: "left", displayName: "Outside left" },
    { value: "outside", displayName: "Outside right" }
];

const GROUP_SORT_ITEMS: powerbi.IEnumMember[] = [
    { value: "name", displayName: "Group name" },
    { value: "start", displayName: "Earliest start" },
    { value: "data", displayName: "Data order" }
];

const SORT_ITEMS: powerbi.IEnumMember[] = [
    { value: "start", displayName: "Start date" },
    { value: "data", displayName: "Data order" }
];

const LABEL_CONTENT: powerbi.IEnumMember[] = [
    { value: "name", displayName: "Task name" },
    { value: "progress", displayName: "Progress %" },
    { value: "duration", displayName: "Duration" },
    { value: "dates", displayName: "Start - end dates" },
    { value: "start", displayName: "Start date" },
    { value: "end", displayName: "End date" },
    { value: "nameProgress", displayName: "Task name + progress" },
    { value: "custom", displayName: "Custom label field" }
];

const ICON_POSITIONS: powerbi.IEnumMember[] = [
    { value: "start", displayName: "Bar start" },
    { value: "end", displayName: "Bar end" },
    { value: "inside", displayName: "Inside bar" },
    { value: "taskList", displayName: "Task list" }
];

const MILESTONE_ICONS: powerbi.IEnumMember[] = [
    { value: "none", displayName: "None" },
    { value: "flag", displayName: "Flag" },
    { value: "star", displayName: "Star" },
    { value: "check", displayName: "Check" }
];

class TimelineCard extends FormattingSettingsCard {
    zoom = new formattingSettings.ItemDropdown({ name: "zoom", displayName: "Zoom", items: ZOOM_ITEMS, value: ZOOM_ITEMS[2] });
    showToolbar = new formattingSettings.ToggleSwitch({ name: "showToolbar", displayName: "Show zoom toolbar", value: true });
    showToday = new formattingSettings.ToggleSwitch({ name: "showToday", displayName: "Show today line", value: true });
    todayColor = new formattingSettings.ColorPicker({ name: "todayColor", displayName: "Today line color", value: { value: "#D64550" } });
    showGridlines = new formattingSettings.ToggleSwitch({ name: "showGridlines", displayName: "Gridlines", value: true });
    shadeWeekends = new formattingSettings.ToggleSwitch({ name: "shadeWeekends", displayName: "Shade weekends (day zoom)", value: true });
    endInclusive = new formattingSettings.ToggleSwitch({ name: "endInclusive", displayName: "End date is inclusive", description: "A task from Mon to Fri covers the full Friday (5 days).", value: true });

    name = "timeline";
    displayName = "Timeline";
    slices: FormattingSettingsSlice[] = [this.zoom, this.showToolbar, this.showToday, this.todayColor, this.showGridlines, this.shadeWeekends, this.endInclusive];
}

class BarsCard extends FormattingSettingsCard {
    colorByGroup = new formattingSettings.ToggleSwitch({ name: "colorByGroup", displayName: "Color by group", description: "Uses the report theme palette per group. Turn off to use Bar color (supports fx).", value: true });
    fill = cfColor("fill", "Bar color", "#118DFF", "Supports conditional formatting (fx).");
    showProgress = new formattingSettings.ToggleSwitch({ name: "showProgress", displayName: "Show progress fill", value: true });
    progressFill = cfColor("progressFill", "Progress color", "", "Leave empty for a darker shade of the bar. Supports fx.");
    milestoneFill = cfColor("milestoneFill", "Milestone color", "#E66C37");
    barHeight = new formattingSettings.Slider({ name: "barHeight", displayName: "Bar height (% of row)", value: 60, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 20 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 95 } } });
    cornerRadius = new formattingSettings.NumUpDown({ name: "cornerRadius", displayName: "Corner radius", value: 3, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 12 } } });

    name = "bars";
    displayName = "Bars";
    slices: FormattingSettingsSlice[] = [this.colorByGroup, this.fill, this.showProgress, this.progressFill, this.milestoneFill, this.barHeight, this.cornerRadius];
}

class RowsCard extends FormattingSettingsCard {
    rowHeight = new formattingSettings.NumUpDown({ name: "rowHeight", displayName: "Row height", value: 28, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 16 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 80 } } });
    labelWidth = new formattingSettings.NumUpDown({ name: "labelWidth", displayName: "Task list width", value: 220, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 600 } } });
    font = new formattingSettings.FontControl({
        name: "rowFont",
        displayName: "Font",
        fontFamily: new formattingSettings.FontPicker({ name: "fontFamily", value: "\"Segoe UI\", wf_segoe-ui_normal, helvetica, arial, sans-serif" }),
        fontSize: new formattingSettings.NumUpDown({ name: "fontSize", value: 11 }),
        bold: new formattingSettings.ToggleSwitch({ name: "bold", value: false }),
        italic: new formattingSettings.ToggleSwitch({ name: "italic", value: false }),
        underline: new formattingSettings.ToggleSwitch({ name: "underline", value: false })
    });
    fontColor = new formattingSettings.ColorPicker({ name: "fontColor", displayName: "Text color", value: { value: "#252423" } });
    sortBy = new formattingSettings.ItemDropdown({ name: "sortBy", displayName: "Sort tasks by", items: SORT_ITEMS, value: SORT_ITEMS[0] });
    groupSort = new formattingSettings.ItemDropdown({ name: "groupSort", displayName: "Sort groups by", items: GROUP_SORT_ITEMS, value: GROUP_SORT_ITEMS[0] });
    showGroups = new formattingSettings.ToggleSwitch({ name: "showGroups", displayName: "Group rows (collapsible)", value: true });
    groupHeaderFill = new formattingSettings.ColorPicker({ name: "groupHeaderFill", displayName: "Group header background", value: { value: "#F3F2F1" } });
    groupSummaryBar = new formattingSettings.ToggleSwitch({ name: "groupSummaryBar", displayName: "Group summary bar", value: true });

    name = "rows";
    displayName = "Rows & task list";
    slices: FormattingSettingsSlice[] = [this.rowHeight, this.labelWidth, this.font, this.fontColor, this.sortBy, this.showGroups, this.groupSort, this.groupHeaderFill, this.groupSummaryBar];
}

class DataLabelsCard extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", value: true });
    topLevelSlice = this.show;
    position = new formattingSettings.ItemDropdown({ name: "position", displayName: "Position", items: LABEL_POSITIONS, value: LABEL_POSITIONS[3] });
    content = new formattingSettings.ItemDropdown({ name: "content", displayName: "Content", items: LABEL_CONTENT, value: LABEL_CONTENT[1] });
    font = new formattingSettings.FontControl({
        name: "labelFont",
        displayName: "Font",
        fontFamily: new formattingSettings.FontPicker({ name: "fontFamily", value: "\"Segoe UI\", wf_segoe-ui_normal, helvetica, arial, sans-serif" }),
        fontSize: new formattingSettings.NumUpDown({ name: "fontSize", value: 9 }),
        bold: new formattingSettings.ToggleSwitch({ name: "bold", value: false }),
        italic: new formattingSettings.ToggleSwitch({ name: "italic", value: false }),
        underline: new formattingSettings.ToggleSwitch({ name: "underline", value: false })
    });
    color = cfColor("color", "Color", "#605E5C", "Supports conditional formatting (fx).");
    displayUnits = new formattingSettings.AutoDropdown({ name: "displayUnits", displayName: "Display units", value: 0 });
    decimalPlaces = new formattingSettings.NumUpDown({ name: "decimalPlaces", displayName: "Decimal places", value: 0, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 6 } } });
    formatString = new formattingSettings.TextInput({ name: "formatString", displayName: "Prefix / suffix (use # for value)", placeholder: "e.g. R # or # pts", value: "" });

    name = "dataLabels";
    displayName = "Data labels";
    slices: FormattingSettingsSlice[] = [this.position, this.content, this.font, this.color, this.displayUnits, this.decimalPlaces, this.formatString];
}

class IconsCard extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", value: true });
    topLevelSlice = this.show;
    position = new formattingSettings.ItemDropdown({ name: "position", displayName: "Position", items: ICON_POSITIONS, value: ICON_POSITIONS[1] });
    size = new formattingSettings.NumUpDown({ name: "size", displayName: "Size", value: 14, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 8 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 40 } } });
    color = cfColor("color", "Icon color", "#605E5C", "Supports conditional formatting (fx), e.g. rules on a status measure.");
    milestoneIcon = new formattingSettings.ItemDropdown({ name: "milestoneIcon", displayName: "Default milestone icon", items: MILESTONE_ICONS, value: MILESTONE_ICONS[0] });

    name = "icons";
    displayName = "Icons";
    slices: FormattingSettingsSlice[] = [this.position, this.size, this.color, this.milestoneIcon];
}

class DependenciesCard extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", value: true });
    topLevelSlice = this.show;
    color = new formattingSettings.ColorPicker({ name: "color", displayName: "Arrow color", value: { value: "#8A8886" } });
    width = new formattingSettings.NumUpDown({ name: "width", displayName: "Line width", value: 1.25, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0.5 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 5 } } });

    name = "dependencies";
    displayName = "Dependency arrows";
    slices: FormattingSettingsSlice[] = [this.color, this.width];
}

export class GanttSettingsModel extends FormattingSettingsModel {
    timeline = new TimelineCard();
    bars = new BarsCard();
    rows = new RowsCard();
    dataLabels = new DataLabelsCard();
    icons = new IconsCard();
    dependencies = new DependenciesCard();
    cards = [this.timeline, this.bars, this.rows, this.dataLabels, this.icons, this.dependencies];
}
