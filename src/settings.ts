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

const SHADING_ITEMS: powerbi.IEnumMember[] = [
    { value: "elapsed", displayName: "Time elapsed" },
    { value: "progress", displayName: "Progress %" },
    { value: "none", displayName: "None" }
];

const LABEL_POSITIONS: powerbi.IEnumMember[] = [
    { value: "insideDone", displayName: "Centre of shaded part" },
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
    todayColor = new formattingSettings.ColorPicker({ name: "todayColor", displayName: "Today line color", value: { value: "#2B2B2B" } });
    todayLabelFill = new formattingSettings.ColorPicker({ name: "todayLabelFill", displayName: "Today label color", value: { value: "#1D5E45" } });
    showGridlines = new formattingSettings.ToggleSwitch({ name: "showGridlines", displayName: "Gridlines", value: true });
    shadeWeekends = new formattingSettings.ToggleSwitch({ name: "shadeWeekends", displayName: "Shade weekends (day zoom)", value: false });
    endInclusive = new formattingSettings.ToggleSwitch({ name: "endInclusive", displayName: "End date is inclusive", description: "A task from Mon to Fri covers the full Friday (5 days).", value: true });

    name = "timeline";
    displayName = "Timeline";
    slices: FormattingSettingsSlice[] = [this.zoom, this.showToolbar, this.showToday, this.todayColor, this.todayLabelFill, this.showGridlines, this.shadeWeekends, this.endInclusive];
}

class BarsCard extends FormattingSettingsCard {
    colorByStatus = new formattingSettings.ToggleSwitch({ name: "colorByStatus", displayName: "Color by status", description: "Uses the Status colors card when a Status field is present.", value: true });
    colorByGroup = new formattingSettings.ToggleSwitch({ name: "colorByGroup", displayName: "Color by group", description: "Uses the report theme palette per group (when not colored by status). Turn both off to use Bar color (supports fx).", value: false });
    shadingMode = new formattingSettings.ItemDropdown({ name: "shadingMode", displayName: "Bar shading", description: "Darker part of the bar = time elapsed to today, or work completed (Progress %).", items: SHADING_ITEMS, value: SHADING_ITEMS[0] });
    showRowLines = new formattingSettings.ToggleSwitch({ name: "showRowLines", displayName: "Row grid lines", value: true });
    fill = cfColor("fill", "Bar color", "#118DFF", "Supports conditional formatting (fx).");
    showProgress = new formattingSettings.ToggleSwitch({ name: "showProgress", displayName: "Show progress fill", value: true });
    progressFill = cfColor("progressFill", "Progress color", "", "Leave empty for a darker shade of the bar. Supports fx.");
    milestoneFill = cfColor("milestoneFill", "Milestone color", "#E66C37");
    barHeight = new formattingSettings.Slider({ name: "barHeight", displayName: "Bar height (% of row)", value: 58, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 20 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 95 } } });
    cornerRadius = new formattingSettings.NumUpDown({ name: "cornerRadius", displayName: "Corner radius", value: 6, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 12 } } });

    name = "bars";
    displayName = "Bars";
    slices: FormattingSettingsSlice[] = [this.colorByStatus, this.colorByGroup, this.shadingMode, this.fill, this.showProgress, this.progressFill, this.milestoneFill, this.barHeight, this.cornerRadius, this.showRowLines];
}

class RowsCard extends FormattingSettingsCard {
    rowHeight = new formattingSettings.NumUpDown({ name: "rowHeight", displayName: "Row height", value: 28, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 16 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 80 } } });
    labelWidth = new formattingSettings.NumUpDown({ name: "labelWidth", displayName: "Task column width", value: 224, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 600 } } });
    font = new formattingSettings.FontControl({
        name: "rowFont",
        displayName: "Font",
        fontFamily: new formattingSettings.FontPicker({ name: "fontFamily", value: "\"Segoe UI\", wf_segoe-ui_normal, helvetica, arial, sans-serif" }),
        fontSize: new formattingSettings.NumUpDown({ name: "fontSize", value: 11 }),
        bold: new formattingSettings.ToggleSwitch({ name: "bold", value: false }),
        italic: new formattingSettings.ToggleSwitch({ name: "italic", value: false }),
        underline: new formattingSettings.ToggleSwitch({ name: "underline", value: false })
    });
    fontColor = new formattingSettings.ColorPicker({ name: "fontColor", displayName: "Text color", value: { value: "#1F2933" } });
    sortBy = new formattingSettings.ItemDropdown({ name: "sortBy", displayName: "Sort tasks by", items: SORT_ITEMS, value: SORT_ITEMS[0] });
    groupSort = new formattingSettings.ItemDropdown({ name: "groupSort", displayName: "Sort groups by", items: GROUP_SORT_ITEMS, value: GROUP_SORT_ITEMS[0] });
    showGroups = new formattingSettings.ToggleSwitch({ name: "showGroups", displayName: "Group rows (collapsible)", value: true });
    groupHeaderFill = new formattingSettings.ColorPicker({ name: "groupHeaderFill", displayName: "Group header background", value: { value: "#E7F3EF" } });
    groupSummaryBar = new formattingSettings.ToggleSwitch({ name: "groupSummaryBar", displayName: "Group summary bar", value: false });

    name = "rows";
    displayName = "Rows & task list";
    slices: FormattingSettingsSlice[] = [this.rowHeight, this.labelWidth, this.font, this.fontColor, this.sortBy, this.showGroups, this.groupSort, this.groupHeaderFill, this.groupSummaryBar];
}

class DataLabelsCard extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", value: true });
    topLevelSlice = this.show;
    position = new formattingSettings.ItemDropdown({ name: "position", displayName: "Position", items: LABEL_POSITIONS, value: LABEL_POSITIONS[0] });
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
    color = new formattingSettings.ColorPicker({ name: "color", displayName: "Arrow color", value: { value: "#3A4450" } });
    width = new formattingSettings.NumUpDown({ name: "width", displayName: "Line width", value: 1.25, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0.5 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 5 } } });

    name = "dependencies";
    displayName = "Dependency arrows";
    slices: FormattingSettingsSlice[] = [this.color, this.width];
}

class StatusCard extends FormattingSettingsCard {
    inProgressName = new formattingSettings.TextInput({ name: "inProgressName", displayName: "In progress label", placeholder: "In Progress", value: "In Progress" });
    inProgressColor = new formattingSettings.ColorPicker({ name: "inProgressColor", displayName: "In progress color", value: { value: "#1F9E8F" } });
    testingName = new formattingSettings.TextInput({ name: "testingName", displayName: "Testing label", placeholder: "Testing", value: "Testing" });
    testingColor = new formattingSettings.ColorPicker({ name: "testingColor", displayName: "Testing color", value: { value: "#3B82D6" } });
    overdueName = new formattingSettings.TextInput({ name: "overdueName", displayName: "Overdue label", placeholder: "Overdue", value: "Overdue" });
    overdueColor = new formattingSettings.ColorPicker({ name: "overdueColor", displayName: "Overdue color", value: { value: "#E04A4A" } });
    completedName = new formattingSettings.TextInput({ name: "completedName", displayName: "Completed label", placeholder: "Completed", value: "Completed" });
    completedColor = new formattingSettings.ColorPicker({ name: "completedColor", displayName: "Completed color", value: { value: "#2F6B4A" } });
    otherColor = new formattingSettings.ColorPicker({ name: "otherColor", displayName: "Other status color", value: { value: "#8A8886" } });
    pillFill = cfColor("pillFill", "Status pill color (fx)", "", "Leave empty to use the status colors above. Supports conditional formatting.");

    name = "status";
    displayName = "Status colors";
    slices: FormattingSettingsSlice[] = [this.inProgressName, this.inProgressColor, this.testingName, this.testingColor, this.overdueName, this.overdueColor, this.completedName, this.completedColor, this.otherColor, this.pillFill];
}

class GridCard extends FormattingSettingsCard {
    taskTitle = new formattingSettings.TextInput({ name: "taskTitle", displayName: "Task column title", placeholder: "Project / Task", value: "Project / Task" });
    showOwner = new formattingSettings.ToggleSwitch({ name: "showOwner", displayName: "Owner column", value: true });
    ownerWidth = new formattingSettings.NumUpDown({ name: "ownerWidth", displayName: "Owner width", value: 92, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 30 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 300 } } });
    showStatus = new formattingSettings.ToggleSwitch({ name: "showStatus", displayName: "Status column", value: true });
    statusWidth = new formattingSettings.NumUpDown({ name: "statusWidth", displayName: "Status width", value: 116, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 40 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 300 } } });
    showDaysLeft = new formattingSettings.ToggleSwitch({ name: "showDaysLeft", displayName: "Days left column", value: true });
    daysWidth = new formattingSettings.NumUpDown({ name: "daysWidth", displayName: "Days left width", value: 70, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 30 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 200 } } });
    atRiskDays = new formattingSettings.NumUpDown({ name: "atRiskDays", displayName: "At-risk threshold (days)", description: "Days left at or below this value are highlighted and get a warning icon.", value: 4, options: { minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 }, maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 365 } } });
    atRiskColor = new formattingSettings.ColorPicker({ name: "atRiskColor", displayName: "At-risk color", value: { value: "#E8710A" } });
    lateColor = new formattingSettings.ColorPicker({ name: "lateColor", displayName: "Late (negative) color", value: { value: "#D13438" } });

    name = "grid";
    displayName = "Grid columns";
    slices: FormattingSettingsSlice[] = [this.taskTitle, this.showOwner, this.ownerWidth, this.showStatus, this.statusWidth, this.showDaysLeft, this.daysWidth, this.atRiskDays, this.atRiskColor, this.lateColor];
}

class IndicatorsCard extends FormattingSettingsCard {
    showDeadline = new formattingSettings.ToggleSwitch({ name: "showDeadline", displayName: "Deadline diamond", value: true });
    showCompletedCheck = new formattingSettings.ToggleSwitch({ name: "showCompletedCheck", displayName: "Completed check badge", value: true });
    showOverdueExtension = new formattingSettings.ToggleSwitch({ name: "showOverdueExtension", displayName: "Overdue extension to today", value: true });
    showAtRiskWarning = new formattingSettings.ToggleSwitch({ name: "showAtRiskWarning", displayName: "At-risk warning icon", value: true });
    warningColor = new formattingSettings.ColorPicker({ name: "warningColor", displayName: "Warning icon color", value: { value: "#F28C28" } });

    name = "indicators";
    displayName = "Status indicators";
    slices: FormattingSettingsSlice[] = [this.showDeadline, this.showCompletedCheck, this.showOverdueExtension, this.showAtRiskWarning, this.warningColor];
}

class LegendCard extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", value: true });
    topLevelSlice = this.show;
    showNote = new formattingSettings.ToggleSwitch({ name: "showNote", displayName: "Shading note", value: true });
    fontSize = new formattingSettings.NumUpDown({ name: "fontSize", displayName: "Text size", value: 8 });

    name = "legend";
    displayName = "Legend";
    slices: FormattingSettingsSlice[] = [this.showNote, this.fontSize];
}

export class GanttSettingsModel extends FormattingSettingsModel {
    timeline = new TimelineCard();
    bars = new BarsCard();
    rows = new RowsCard();
    dataLabels = new DataLabelsCard();
    icons = new IconsCard();
    dependencies = new DependenciesCard();
    status = new StatusCard();
    grid = new GridCard();
    indicators = new IndicatorsCard();
    legend = new LegendCard();
    cards = [this.timeline, this.bars, this.status, this.grid, this.indicators, this.rows, this.dataLabels, this.icons, this.dependencies, this.legend];
}
