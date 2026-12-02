/* Local test harness: a minimal mock of the Power BI visual host + categorical DataView builder. */
(function () {
  "use strict";
  var params = new URLSearchParams(location.search);
  var scenarioName = params.get("scenario") || "overview";
  var layout = params.get("layout") || "bare"; // bare | listing
  var W = +(params.get("w") || 1366), H = +(params.get("h") || 768);
  window.__events = []; window.__log = [];

  function parseCsv(text) {
    var lines = text.trim().split(/\r?\n/), head = lines[0].split(",");
    return lines.slice(1).map(function (l) {
      var cells = [], cur = "", q = false;
      for (var i = 0; i < l.length; i++) {
        var ch = l[i];
        if (ch === '"') { q = !q; } else if (ch === "," && !q) { cells.push(cur); cur = ""; } else { cur += ch; }
      }
      cells.push(cur);
      var o = {}; head.forEach(function (h, i) { o[h] = cells[i]; }); return o;
    });
  }
  function d(s) { if (!s) return null; var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }

  // ------------------------------------------------------------ mock host
  var themeColors = ["#118DFF", "#12239E", "#E66C37", "#6B007B", "#E044A7", "#744EC2", "#D9B300", "#D64550", "#197278", "#1AAB40"];
  function makeId(key) {
    return { key: key, getKey: function () { return key; }, equals: function (o) { return o && o.getKey && o.getKey() === key; }, getSelector: function () { return { data: [key] }; }, includes: function (o) { return this.equals(o); }, hasIdentity: function () { return true; } };
  }
  var selected = [], selectCb = null;
  var hc = scenarioName === "highcontrast";
  var colorMap = {};
  var host = {
    locale: "en-US",
    hostCapabilities: { allowInteractions: true },
    eventService: {
      renderingStarted: function () { window.__events.push(["started", performance.now()]); },
      renderingFinished: function () { window.__events.push(["finished", performance.now()]); },
      renderingFailed: function (o, r) { window.__events.push(["failed", r]); console.error("renderingFailed", r); }
    },
    colorPalette: {
      isHighContrast: hc,
      foreground: { value: hc ? "#FFFF00" : "#252423" }, background: { value: hc ? "#000000" : "#FFFFFF" },
      foregroundSelected: { value: hc ? "#00FFFF" : "#252423" }, hyperlink: { value: "#00FFFF" },
      getColor: function (k) { if (!colorMap[k]) { colorMap[k] = { value: themeColors[Object.keys(colorMap).length % themeColors.length] }; } return colorMap[k]; },
      reset: function () { return this; }
    },
    createSelectionIdBuilder: function () {
      var key = "";
      return { withCategory: function (c, i) { key = "row" + i; return this; }, withMeasure: function (m) { key = String(m); return this; }, withTable: function (t, i) { key = "row" + i; return this; }, withSeries: function () { return this; }, createSelectionId: function () { return makeId(key); } };
    },
    createSelectionManager: function () {
      return {
        select: function (id, multi) {
          if (multi) { var ex = selected.findIndex(function (s) { return s.equals(id); }); if (ex >= 0) selected.splice(ex, 1); else selected.push(id); }
          else { selected = selected.length === 1 && selected[0].equals(id) ? [] : [id]; }
          window.__log.push(["select", selected.map(function (s) { return s.getKey(); })]);
          return Promise.resolve(selected.slice());
        },
        clear: function () { selected = []; window.__log.push(["clear"]); return Promise.resolve(); },
        getSelectionIds: function () { return selected.slice(); },
        hasSelection: function () { return selected.length > 0; },
        registerOnSelectCallback: function (cb) { selectCb = cb; },
        showContextMenu: function (id, pos) { window.__log.push(["contextmenu", id && id.getKey ? id.getKey() : "visual", pos.x, pos.y]); return Promise.resolve(); },
        toggleExpandCollapse: function () { return Promise.resolve(); }
      };
    },
    tooltipService: {
      enabled: function () { return true; },
      show: function (o) { renderTooltip(o); }, move: function (o) { renderTooltip(o); },
      hide: function () { document.getElementById("tooltip").style.display = "none"; }
    },
    persistProperties: function (changes) { window.__log.push(["persist", JSON.stringify(changes.merge)]); },
    displayWarningIcon: function (a, b) { window.__log.push(["warning", a, b]); },
    createLocalizationManager: function () { return { getDisplayName: function (k) { return k; } }; },
    launchUrl: function () {}, fetchMoreData: function () { return false; }, refreshHostData: function () {}
  };
  function renderTooltip(o) {
    var tt = document.getElementById("tooltip"); tt.textContent = "";
    o.dataItems.forEach(function (it) {
      var r = document.createElement("div"); r.className = "r";
      var k = document.createElement("span"); k.className = "k"; k.textContent = it.displayName;
      var v = document.createElement("span"); v.className = "v"; v.textContent = it.value;
      r.appendChild(k); r.appendChild(v); tt.appendChild(r);
    });
    var vr = document.getElementById("visual").getBoundingClientRect();
    tt.style.left = (vr.left + o.coordinates[0] + 14) + "px"; tt.style.top = (vr.top + o.coordinates[1] + 14) + "px"; tt.style.display = "block";
  }

  // ------------------------------------------------------------ DataView builder
  var STATUS_COLORS = { "Done": "#1AAB40", "On track": "#118DFF", "At risk": "#D9B300", "Late": "#D64550", "Planned": "#A19F9D" };
  function buildDataView(rows, opt) {
    opt = opt || {};
    var col = function (name, role, type, values, extra) {
      var src = { displayName: name, queryName: "T." + name, roles: {}, type: type };
      src.roles[role] = true; if (extra) Object.keys(extra).forEach(function (k) { src[k] = extra[k]; });
      return { source: src, values: values };
    };
    var cat = col("Task", "task", { text: true }, rows.map(function (r) { return r.Task; }));
    cat.identity = rows.map(function (r, i) { return { key: "row" + i }; });
    if (opt.cf) {
      cat.objects = rows.map(function (r) {
        var c = STATUS_COLORS[r.Status] || "#605E5C";
        return { bars: { fill: { solid: { color: c } }, milestoneFill: { solid: { color: c } } }, icons: { color: { solid: { color: c } } } };
      });
    }
    var vals = [];
    if (!opt.noId) vals.push(col("TaskID", "taskId", { text: true }, rows.map(function (r) { return r.TaskID; })));
    if (opt.group !== null) vals.push(col(opt.group || "Phase", "group", { text: true }, rows.map(function (r) { return r[opt.group || "Phase"]; })));
    if (rows[0].Owner !== undefined) vals.push(col("Owner", "owner", { text: true }, rows.map(function (r) { return r.Owner; })));
    if (rows[0].Status !== undefined) vals.push(col("Status", "status", { text: true }, rows.map(function (r) { return r.Status; })));
    vals.push(col("Start", "start", { dateTime: true }, rows.map(function (r) { return d(r.Start); })));
    vals.push(col("End", "end", { dateTime: true }, rows.map(function (r) { return d(r.End); })));
    var prog = col("Progress", "progress", { numeric: true }, rows.map(function (r) { return r.Progress === "" ? null : +r.Progress; }), { isMeasure: true });
    if (opt.highlight) prog.highlights = rows.map(function (r) { return r.Owner === opt.highlight ? +r.Progress : null; });
    vals.push(prog);
    if (rows[0].Deadline !== undefined) vals.push(col("Deadline", "deadline", { dateTime: true }, rows.map(function (r) { return r.Deadline ? d(r.Deadline) : null; })));
    vals.push(col("Milestone", "milestone", { numeric: true }, rows.map(function (r) { return +r.Milestone; })));
    vals.push(col("Predecessors", "predecessor", { text: true }, rows.map(function (r) { return r.Predecessors; })));
    if (!opt.noIcon) vals.push(col("Icon", "icon", { text: true }, rows.map(function (r) { return r.Icon; })));
    vals.push(col("Budget", "label", { numeric: true }, rows.map(function (r) { return +r.Budget; }), { isMeasure: true }));
    vals.push(col("Notes", "tooltips", { text: true }, rows.map(function (r) { return r.Notes; })));
    vals.grouped = function () { return [{ values: vals }]; };
    var columns = [cat.source].concat(vals.map(function (v) { return v.source; }));
    return { metadata: { columns: columns, objects: opt.objects || {} }, categorical: { categories: [cat], values: vals } };
  }

  var sample = parseCsv(window.SAMPLE_CSV);
  var S = {
    overview: { title: "Website relaunch: plan by phase", objects: { timeline: { zoom: "week" } } },
    day: { title: "Day zoom with weekend shading", objects: { timeline: { zoom: "day" }, dataLabels: { content: "name" } } },
    month: { title: "Month zoom: whole programme", objects: { timeline: { zoom: "month" }, dataLabels: { content: "dates" } } },
    fit: { title: "Fit to width", objects: { timeline: { zoom: "fit" }, dataLabels: { show: false } } },
    owner: { title: "Grouped by owner (two groups collapsed)", group: "Owner", collapse: ["Alex", "Noah"], objects: { timeline: { zoom: "week" }, dataLabels: { content: "duration" } } },
    cf: { title: "Conditional formatting: bar and icon color by Status (fx rules)", cf: true, objects: { timeline: { zoom: "week" }, bars: { colorByGroup: false }, dataLabels: { content: "nameProgress" } } },
    labels: { title: "Custom data labels: Budget field, display units K, prefix", objects: { timeline: { zoom: "week" }, dataLabels: { content: "custom", displayUnits: 1000, decimalPlaces: 0, formatString: "R #", color: { solid: { color: "#12239E" } }, bold: true } } },
    inside: { title: "Labels inside bars (task name) with taller rows", objects: { timeline: { zoom: "day" }, rows: { rowHeight: 34 }, bars: { barHeight: 72 }, dataLabels: { content: "name", position: "insideStart", fontSize: 9 }, icons: { position: "start" } } },
    iconlist: { title: "Icons in the task list, no groups", group: null, objects: { timeline: { zoom: "week" }, icons: { position: "taskList", size: 14 }, dataLabels: { content: "progress" } } },
    selection: { title: "Cross-filter selection + tooltip", objects: { timeline: { zoom: "week" } }, select: 6, hover: 6 },
    highlight: { title: "Highlights from another visual (Owner = Priya)", highlight: "Priya", objects: { timeline: { zoom: "week" } } },
    highcontrast: { title: "High contrast mode", objects: { timeline: { zoom: "week" } } },
    keyboard: { title: "Keyboard focus (arrow keys / Enter)", objects: { timeline: { zoom: "week" } }, focus: 4 },
    empty: { title: "Landing page (no data yet)", empty: true },
    large: { title: "2,000 tasks, 40 groups (virtualised rendering)", large: true, objects: { timeline: { zoom: "month" }, dataLabels: { show: false }, rows: { rowHeight: 22 } } },
    ref: { title: "Delivery tracker by workstream", ref: true, group: "Project", objects: { timeline: { zoom: "week", showToolbar: false }, rows: { groupSort: "data" }, dataLabels: { content: "progress" } } }
  };
  var sc = S[scenarioName] || S.overview;
  window.__scenarios = Object.keys(S);

  // ------------------------------------------------------------ mount
  var frame = document.getElementById("frame"), vis = document.getElementById("visual");
  if (hc) { frame.className = "hc"; document.body.style.background = "#000"; }
  var titleH = 36;
  if (layout === "listing") {
    frame.style.left = "24px"; frame.style.top = "20px"; frame.style.width = (W - 48) + "px"; frame.style.height = (H - 56) + "px";
    document.getElementById("caption").textContent = "PR070N Gantt for Power BI";
  } else {
    frame.style.left = "0"; frame.style.top = "0"; frame.style.width = W + "px"; frame.style.height = H + "px"; frame.style.borderRadius = "0";
  }
  document.getElementById("title").textContent = sc.title;
  vis.style.top = titleH + "px";
  var vw = frame.clientWidth, vh = frame.clientHeight - titleH;

  var plugin = window.powerbi.visuals.plugins[Object.keys(window.powerbi.visuals.plugins)[0]];
  var visual = plugin.create({ element: vis, host: host });
  window.__visual = visual;
  selectCb = selectCb || function () {};

  var rows = sc.large ? parseCsv(window.LARGE_CSV) : (sc.ref ? parseCsv(window.REF_CSV) : sample);
  var dv = sc.empty ? null : buildDataView(rows, { group: sc.group === undefined ? "Phase" : sc.group, objects: sc.objects, cf: sc.cf, highlight: sc.highlight });
  var t0 = performance.now();
  visual.update({ dataViews: dv ? [dv] : [], viewport: { width: vw, height: vh }, type: 2 });
  window.__renderMs = performance.now() - t0;
  window.__dv = dv;

  function q(sel) { return vis.querySelectorAll(sel); }
  function clickEl(el, opts) { el.dispatchEvent(new MouseEvent("click", Object.assign({ bubbles: true, clientX: 10, clientY: 10 }, opts || {}))); }
  setTimeout(function () {
    if (sc.collapse) {
      sc.collapse.forEach(function (name) {
        q("g.lrow").forEach(function (g) { if (g.getAttribute("role") === "button" && (g.getAttribute("aria-label") || "").indexOf(name + ",") === 0) clickEl(g); });
      });
    }
    if (sc.select !== undefined) {
      var bars = q("g.task"); if (bars[sc.select]) clickEl(bars[sc.select]);
    }
    if (sc.hover !== undefined) {
      var b = q("g.task")[sc.hover]; if (b) { var r = b.querySelector(".bar").getBoundingClientRect(); b.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, clientX: r.left + r.width * 0.6, clientY: r.top + r.height / 2 })); }
    }
    if (sc.focus !== undefined) {
      var sc2 = vis.querySelector(".gantt-scroller"); sc2.focus();
      for (var i = 0; i < sc.focus; i++) sc2.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    }
    setTimeout(function () { window.__ready = true; }, 150);
  }, 100);
})();
