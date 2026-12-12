(() => {
  const HOSTED_DATA_URL = "orders-data.json";
  const DB_NAME = "cssc-orders-query";
  const DB_STORE = "datasets";
  const DATA_KEY = "current";
  const STORAGE_META_KEY = "csscOrdersMeta";
  const STORAGE_FALLBACK_KEY = "csscOrdersPayload";

  const QUICK_PRESETS = {
    all: {},
    黄埔文冲: { yard: "中船黄埔文冲" },
    沪东中华: { yard: "沪东中华" },
    大连造船: { yard: "大连造船" },
    青岛北海: { yard: "青岛北海造船" },
    江南造船: { yard: "江南造船" },
    广船国际: { yard: "广船国际" },
  };

  const TYPE_ORDER = [
    "集装箱船",
    "油船/化学品船",
    "气体运输船",
    "散货船",
    "汽车运输船/PCTC",
    "海工/工程船",
    "多用途/重吊船",
    "公务/作业船",
    "客船/邮轮",
    "其他特种船舶",
  ];

  const STATISTICS_CROSSES = {
    "yard-type": ["yard", "type"],
    "year-type": ["year", "type"],
    "year-yard": ["year", "yard"],
  };
  const STATISTICS_DIMENSIONS = {
    year: { label: "年份", read: orderYear },
    yard: { label: "船厂", read: (order) => order.yard },
    type: { label: "船型", read: (order) => order.typeCategory },
  };

  const state = {
    payload: null,
    view: "orders",
    query: "",
    yard: "",
    type: "",
    tech: "",
    quick: "all",
    statisticsYear: "",
    statisticsBreakdown: "overview",
    statisticsMetric: "firm",
  };

  const els = {};
  let searchTimer = 0;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  async function init() {
    cacheElements();
    bindEvents();
    loadStateFromUrl();
    setBusy(true);
    setStatus("同步中");

    const cached = await loadStoredPayload();
    if (cached) {
      applyPayload(cached, "本机缓存");
      setStatus("已载入缓存", true);
    }

    try {
      const response = await fetch(`${HOSTED_DATA_URL}?v=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = parsePayload(await response.text());
      validatePayload(payload);
      await saveStoredPayload(payload);
      applyPayload(payload, "在线数据");
      setStatus("在线已更新");
    } catch (error) {
      if (!state.payload) {
        showLoadError(error);
      } else {
        setStatus("使用缓存", true);
      }
    } finally {
      setBusy(false);
      registerServiceWorker();
    }
  }

  function cacheElements() {
    Object.assign(els, {
      body: document.body,
      metaLine: document.getElementById("metaLine"),
      storageBadge: document.getElementById("storageBadge"),
      searchInput: document.getElementById("searchInput"),
      clearSearch: document.getElementById("clearSearch"),
      quickButtons: [...document.querySelectorAll("[data-quick]")],
      statOrders: document.getElementById("statOrders"),
      statVessels: document.getElementById("statVessels"),
      statYards: document.getElementById("statYards"),
      statOrdersLabel: document.getElementById("statOrdersLabel"),
      statVesselsLabel: document.getElementById("statVesselsLabel"),
      statYardsLabel: document.getElementById("statYardsLabel"),
      importTitle: document.getElementById("importTitle"),
      importHint: document.getElementById("importHint"),
      dataFileInput: document.getElementById("dataFileInput"),
      clearData: document.getElementById("clearData"),
      yardFilter: document.getElementById("yardFilter"),
      typeFilter: document.getElementById("typeFilter"),
      techFilter: document.getElementById("techFilter"),
      segmentButtons: [...document.querySelectorAll("[data-view]")],
      resultHead: document.getElementById("resultHead"),
      resultCount: document.getElementById("resultCount"),
      versionLine: document.getElementById("versionLine"),
      results: document.getElementById("results"),
      statisticsPanel: document.getElementById("statisticsPanel"),
      statisticsYearFilter: document.getElementById("statisticsYearFilter"),
      statisticsBreakdown: document.getElementById("statisticsBreakdown"),
      statisticsMetricField: document.getElementById("statisticsMetricField"),
      statisticsMetric: document.getElementById("statisticsMetric"),
      statisticsTables: document.getElementById("statisticsTables"),
      emptyTemplate: document.getElementById("emptyTemplate"),
    });
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        state.query = els.searchInput.value;
        render();
      }, 120);
    });

    els.clearSearch.addEventListener("click", () => {
      state.query = "";
      els.searchInput.value = "";
      render();
      els.searchInput.focus();
    });

    els.quickButtons.forEach((button) => {
      button.addEventListener("click", () => {
        state.quick = button.dataset.quick || "all";
        state.yard = "";
        els.yardFilter.value = QUICK_PRESETS[state.quick].yard || "";
        render();
      });
    });

    els.segmentButtons.forEach((button) => {
      button.addEventListener("click", () => {
        state.view = button.dataset.view || "orders";
        render();
      });
    });

    els.yardFilter.addEventListener("change", () => {
      state.yard = els.yardFilter.value;
      state.quick = "all";
      render();
    });

    els.typeFilter.addEventListener("change", () => {
      state.type = els.typeFilter.value;
      render();
    });

    els.techFilter.addEventListener("change", () => {
      state.tech = els.techFilter.value;
      render();
    });

    els.statisticsYearFilter.addEventListener("change", () => {
      state.statisticsYear = els.statisticsYearFilter.value;
      render();
    });

    els.statisticsBreakdown.addEventListener("change", () => {
      state.statisticsBreakdown = els.statisticsBreakdown.value;
      render();
    });

    els.statisticsMetric.addEventListener("change", () => {
      state.statisticsMetric = els.statisticsMetric.value;
      render();
    });

    els.dataFileInput.addEventListener("change", async () => {
      const [file] = els.dataFileInput.files;
      if (!file) return;
      try {
        const payload = parsePayload(await file.text());
        validatePayload(payload);
        await saveStoredPayload(payload);
        applyPayload(payload, "导入文件");
        setStatus("已导入");
      } catch (error) {
        alert(`导入失败：${error.message}`);
      } finally {
        els.dataFileInput.value = "";
      }
    });

    els.clearData.addEventListener("click", async () => {
      await clearStoredPayload();
      els.importTitle.textContent = "在线数据";
      els.importHint.textContent = "本机缓存已清除；刷新页面后会重新读取线上数据。";
      setStatus("缓存已清除");
    });
  }

  function loadStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    state.query = params.get("q") || "";
    const view = params.get("view");
    state.view = els.segmentButtons.some((button) => button.dataset.view === view) ? view : "orders";
    state.yard = params.get("yard") || "";
    state.type = params.get("type") || "";
    state.tech = params.get("tech") || "";
    const quick = params.get("quick");
    state.quick = !state.yard && Object.hasOwn(QUICK_PRESETS, quick) ? quick : "all";
    state.statisticsYear = params.get("year") || "";
    els.statisticsBreakdown.value = params.get("breakdown");
    state.statisticsBreakdown = els.statisticsBreakdown.value || "overview";
    els.statisticsBreakdown.value = state.statisticsBreakdown;
    els.statisticsMetric.value = params.get("metric");
    state.statisticsMetric = els.statisticsMetric.value || "firm";
    els.statisticsMetric.value = state.statisticsMetric;
    els.searchInput.value = state.query;
  }

  function updateUrl() {
    const params = new URLSearchParams();
    if (state.query.trim()) params.set("q", state.query.trim());
    if (state.view !== "orders") params.set("view", state.view);
    if (state.yard) params.set("yard", state.yard);
    if (state.type) params.set("type", state.type);
    if (state.tech) params.set("tech", state.tech);
    if (state.quick !== "all") params.set("quick", state.quick);
    if (state.view === "statistics") {
      if (state.statisticsYear) params.set("year", state.statisticsYear);
      if (state.statisticsBreakdown !== "overview") params.set("breakdown", state.statisticsBreakdown);
      if (STATISTICS_CROSSES[state.statisticsBreakdown] && state.statisticsMetric !== "firm") {
        params.set("metric", state.statisticsMetric);
      }
    }
    const next = params.toString() ? `${location.pathname}?${params}` : location.pathname;
    history.replaceState(null, "", next);
  }

  function parsePayload(input) {
    const trimmed = String(input || "").trim();
    if (!trimmed) throw new Error("文件为空");
    if (trimmed.startsWith("window.CSSC_ORDERS_DATA")) {
      const jsonStart = trimmed.indexOf("{");
      return JSON.parse(trimmed.slice(jsonStart).replace(/;\s*$/, ""));
    }
    return JSON.parse(trimmed);
  }

  function validatePayload(payload) {
    if (!payload || !Array.isArray(payload.orders) || !Array.isArray(payload.yards) || !Array.isArray(payload.types)) {
      throw new Error("数据格式不符合订单查询页要求");
    }
  }

  function applyPayload(rawPayload, sourceLabel) {
    state.payload = preparePayload(rawPayload);
    fillFilters();
    updateMeta(sourceLabel);
    render();
  }

  function preparePayload(raw) {
    const orders = (raw.orders || []).map((order) => {
      const copy = { ...order };
      copy.techTags = Array.isArray(copy.techTags) ? copy.techTags : splitTags(copy.tech);
      copy._haystack = normalize(
        [
          copy.id,
          copy.date,
          copy.year,
          copy.yard,
          copy.typeCategory,
          copy.vesselType,
          copy.spec,
          copy.owner,
          copy.firm,
          copy.option,
          copy.total,
          copy.tech,
          copy.techTags.join(" "),
          copy.reviewNote,
        ].join(" ")
      );
      return copy;
    });

    const yardAgg = buildAggregateMap(orders, "yard");
    const typeAgg = buildAggregateMap(orders, "typeCategory");
    const yards = (raw.yards || [])
      .map((yard) => attachAggregate(yard, yardAgg.get(yard.yard)))
      .sort((a, b) => b.total - a.total || localeCompare(a.yard, b.yard));
    const types = (raw.types || [])
      .map((type) => attachAggregate(type, typeAgg.get(type.typeCategory)))
      .sort((a, b) => b.total - a.total || localeCompare(a.typeCategory, b.typeCategory));

    return { ...raw, orders, yards, types };
  }

  function buildAggregateMap(orders, key) {
    const map = new Map();
    orders.forEach((order) => {
      const value = order[key] || "";
      if (!value) return;
      if (!map.has(value)) {
        map.set(value, { keywords: [], tags: new Set(), types: new Set(), yards: new Set(), owners: new Set() });
      }
      const agg = map.get(value);
      agg.keywords.push(order._haystack);
      if (order.typeCategory) agg.types.add(order.typeCategory);
      if (order.yard) agg.yards.add(order.yard);
      if (order.owner) agg.owners.add(order.owner);
      order.techTags.forEach((tag) => agg.tags.add(tag));
    });
    return map;
  }

  function attachAggregate(item, agg) {
    const tags = agg ? [...agg.tags] : [];
    const types = agg ? [...agg.types] : [];
    const yards = agg ? [...agg.yards] : [];
    const owners = agg ? [...agg.owners].slice(0, 80) : [];
    return {
      ...item,
      _tags: tags,
      _types: types,
      _yards: yards,
      _haystack: normalize(
        [
          item.yard,
          item.typeCategory,
          item.topType,
          item.topYard,
          item.latestDate,
          tags.join(" "),
          types.join(" "),
          yards.join(" "),
          owners.join(" "),
          agg ? agg.keywords.join(" ") : "",
        ].join(" ")
      ),
    };
  }

  function fillFilters() {
    const facets = state.payload.facets || {};
    fillSelect(els.yardFilter, sortFacet(facets.yards || []), "全部船厂", state.yard);
    if (state.quick !== "all") els.yardFilter.value = QUICK_PRESETS[state.quick].yard || "";
    fillSelect(els.typeFilter, sortFacet(facets.types || [], TYPE_ORDER), "全部船型", state.type);
    fillSelect(els.techFilter, sortFacet(facets.techTags || []), "全部技术参数", state.tech);
    const years = [...new Set(state.payload.orders.map(orderYear).filter(Boolean))].sort((a, b) => Number(b) - Number(a));
    fillSelect(els.statisticsYearFilter, years, "全部年份", state.statisticsYear);
    state.statisticsYear = els.statisticsYearFilter.value;
  }

  function fillSelect(select, values, label, currentValue) {
    select.innerHTML = `<option value="">${escapeHtml(label)}</option>${values
      .map((value) => `<option value="${escapeAttr(value)}">${escapeHtml(value)}</option>`)
      .join("")}`;
    select.value = values.includes(currentValue) ? currentValue : "";
    if (select.id === "yardFilter") state.yard = select.value;
    if (select.id === "typeFilter") state.type = select.value;
    if (select.id === "techFilter") state.tech = select.value;
  }

  function updateMeta(sourceLabel) {
    const meta = state.payload.meta || {};
    els.metaLine.textContent = `${meta.dateStart || ""} 至 ${meta.dateEnd || ""} · ${formatNumber(meta.orderItems)} 个订单项 · ${formatNumber(meta.yardCount)} 家CSSC船厂`;
    els.importTitle.textContent = sourceLabel || "在线数据";
    els.importHint.textContent = `数据版本：${meta.generatedAt || meta.dataVersion || "未标注"}；来源：${meta.sourceWorkbook || "CSSC集团船厂订单明细"}`;
    els.versionLine.textContent = `更新 ${meta.generatedAt || ""}`;
  }

  function render() {
    if (!state.payload) return;
    const showingStatistics = state.view === "statistics";
    const tokens = tokenize(state.query);
    const filtered = getCurrentItems().filter((item) => matchesFilters(item, tokens));
    const visible = showingStatistics && state.statisticsYear
      ? filtered.filter((order) => orderYear(order) === state.statisticsYear)
      : filtered;
    updateTabs();
    updateQuickButtons();
    updateSummary(visible);
    els.resultHead.hidden = showingStatistics;
    els.results.hidden = showingStatistics;
    els.statisticsPanel.hidden = !showingStatistics;
    if (showingStatistics) renderStatistics(visible);
    else renderResults(visible);
    updateUrl();
  }

  function getCurrentItems() {
    if (state.view === "yards") return state.payload.yards;
    if (state.view === "types") return state.payload.types;
    return state.payload.orders;
  }

  function matchesFilters(item, tokens) {
    const quick = QUICK_PRESETS[state.quick] || {};
    const tags = Array.isArray(item.techTags) ? item.techTags : item._tags || [];
    const types = item.typeCategory ? [item.typeCategory] : item._types || [];
    const yards = item.yard ? [item.yard] : item._yards || [];

    if (state.yard && !yards.includes(state.yard)) return false;
    if (state.type && !types.includes(state.type)) return false;
    if (state.tech && !tags.includes(state.tech)) return false;
    if (quick.yard && !yards.includes(quick.yard)) return false;

    return tokens.every((token) => item._haystack.includes(token));
  }

  function updateTabs() {
    els.segmentButtons.forEach((button) => {
      const active = button.dataset.view === state.view;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
  }

  function updateQuickButtons() {
    els.quickButtons.forEach((button) => {
      button.classList.toggle("active", button.dataset.quick === state.quick);
    });
  }

  function updateSummary(items) {
    const totalVessels = sum(items, "total");
    if (state.view === "orders" || state.view === "statistics") {
      els.statOrders.textContent = formatNumber(items.length);
      els.statVessels.textContent = formatNumber(totalVessels);
      els.statYards.textContent = formatNumber(new Set(items.map((item) => item.yard).filter(Boolean)).size);
      els.statOrdersLabel.textContent = "订单项";
      els.statVesselsLabel.textContent = "合计艘数";
      els.statYardsLabel.textContent = "船厂";
      els.resultCount.textContent = `${formatNumber(items.length)} 条订单`;
      return;
    }

    if (state.view === "yards") {
      els.statOrders.textContent = formatNumber(items.length);
      els.statVessels.textContent = formatNumber(totalVessels);
      els.statYards.textContent = formatNumber(sum(items, "orderItems"));
      els.statOrdersLabel.textContent = "船厂";
      els.statVesselsLabel.textContent = "合计艘数";
      els.statYardsLabel.textContent = "订单项";
      els.resultCount.textContent = `${formatNumber(items.length)} 家船厂`;
      return;
    }

    els.statOrders.textContent = formatNumber(items.length);
    els.statVessels.textContent = formatNumber(totalVessels);
    els.statYards.textContent = formatNumber(sum(items, "orderItems"));
    els.statOrdersLabel.textContent = "船型";
    els.statVesselsLabel.textContent = "合计艘数";
    els.statYardsLabel.textContent = "订单项";
    els.resultCount.textContent = `${formatNumber(items.length)} 类船型`;
  }

  function orderYear(order) {
    const year = String(order.year || "").trim();
    return /^\d{4}$/.test(year) ? year : String(order.date || "").match(/^\d{4}\b/)?.[0] || "";
  }

  function groupStatistics(orders, groupBy) {
    const groups = new Map();
    for (const order of orders) {
      const label = groupBy(order) || "未标注";
      if (!groups.has(label)) groups.set(label, { label, count: 0, firm: 0, option: 0 });
      const row = groups.get(label);
      row.count++;
      row.firm += Number(order.firm) || 0;
      row.option += Number(order.option) || 0;
    }
    return [...groups.values()];
  }

  function renderStatistics(orders) {
    const cross = STATISTICS_CROSSES[state.statisticsBreakdown];
    els.statisticsMetricField.hidden = !cross;
    if (!orders.length) {
      els.statisticsTables.replaceChildren(els.emptyTemplate.content.cloneNode(true));
      return;
    }

    if (cross) {
      els.statisticsTables.innerHTML = statisticsMatrix(orders, ...cross);
      return;
    }

    const total = { label: "合计", count: orders.length, firm: sum(orders, "firm"), option: sum(orders, "option") };
    const byFirm = (a, b) => b.firm - a.firm || localeCompare(a.label, b.label);
    const byType = groupStatistics(orders, (order) => order.typeCategory).sort(byFirm);
    const typesTable = statisticsTable("按船型", "船型", byType, total);
    if (state.statisticsBreakdown === "type") {
      els.statisticsTables.innerHTML = typesTable;
      return;
    }

    const byYear = groupStatistics(orders, orderYear)
      .sort((a, b) => (Number(b.label) || 0) - (Number(a.label) || 0));
    const byYard = groupStatistics(orders, (order) => order.yard).sort(byFirm);
    els.statisticsTables.innerHTML = [
      statisticsTable("按年份", "年份", byYear, total),
      typesTable,
      statisticsTable("按船厂", "船厂", byYard, total),
    ].join("");
  }

  function statisticsMatrix(orders, rowKey, columnKey) {
    const rowDimension = STATISTICS_DIMENSIONS[rowKey];
    const columnDimension = STATISTICS_DIMENSIONS[columnKey];
    const metric = state.statisticsMetric;
    const rows = new Map();
    const columnTotals = new Map();
    let total = 0;
    for (const order of orders) {
      const rowLabel = rowDimension.read(order) || "未标注";
      const columnLabel = columnDimension.read(order) || "未标注";
      const value = metric === "count" ? 1 : Number(order[metric]) || 0;
      if (!rows.has(rowLabel)) rows.set(rowLabel, { label: rowLabel, total: 0, cells: new Map() });
      const row = rows.get(rowLabel);
      row.cells.set(columnLabel, (row.cells.get(columnLabel) || 0) + value);
      row.total += value;
      columnTotals.set(columnLabel, (columnTotals.get(columnLabel) || 0) + value);
      total += value;
    }

    const columns = sortFacet([...columnTotals.keys()], columnKey === "type" ? TYPE_ORDER : []);
    const sortedRows = [...rows.values()].sort(rowKey === "year"
      ? (a, b) => (Number(b.label) || 0) - (Number(a.label) || 0)
      : (a, b) => b.total - a.total || localeCompare(a.label, b.label));
    const title = `${rowDimension.label} × ${columnDimension.label} · ${els.statisticsMetric.selectedOptions[0].textContent}`;
    const headings = [rowDimension.label, ...columns, "合计"]
      .map((label) => `<th scope="col">${escapeHtml(label)}</th>`).join("");
    const rowHtml = (row) => `<tr><th scope="row">${escapeHtml(row.label)}</th>${
      columns.map((column) => `<td>${formatNumber(row.cells.get(column) || 0)}</td>`).join("")
    }<td>${formatNumber(row.total)}</td></tr>`;
    return `<div class="statistics-card statistics-matrix"><div class="statistics-matrix-scroll"
      role="region" aria-label="${escapeAttr(title)}" tabindex="0"><table>
      <caption>${escapeHtml(title)}</caption>
      <thead><tr>${headings}</tr></thead>
      <tbody>${sortedRows.map(rowHtml).join("")}</tbody>
      <tfoot>${rowHtml({ label: "合计", total, cells: columnTotals })}</tfoot>
    </table></div></div>`;
  }

  function statisticsTable(title, label, rows, total) {
    const rowHtml = (row) => `<tr><th scope="row">${escapeHtml(row.label)}</th>${
      [row.count, row.firm, row.option, row.firm + row.option]
        .map((value) => `<td>${formatNumber(value)}</td>`).join("")
    }</tr>`;
    return `<div class="statistics-card"><table>
      <caption>${escapeHtml(title)}</caption>
      <thead><tr>${[label, "订单批次", "确认艘数", "备选艘数", "含备选艘数"]
        .map((heading) => `<th scope="col">${escapeHtml(heading)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(rowHtml).join("")}</tbody>
      <tfoot>${rowHtml(total)}</tfoot>
    </table></div>`;
  }

  function renderResults(items) {
    if (!items.length) {
      els.results.innerHTML = "";
      els.results.appendChild(els.emptyTemplate.content.cloneNode(true));
      return;
    }

    els.results.innerHTML = items
      .map((item) => {
        if (state.view === "yards") return renderYardCard(item);
        if (state.view === "types") return renderTypeCard(item);
        return renderOrderCard(item);
      })
      .join("");
  }

  function renderOrderCard(order) {
    const title = `${order.yard || "未标注船厂"} · ${order.vesselType || order.typeCategory || "未标注船型"}`;
    const subline = [order.date, order.owner].filter(Boolean).join(" · ");
    const firmOption = order.option ? `${formatNumber(order.firm)} + ${formatNumber(order.option)} 备选` : formatNumber(order.firm || order.total);
    const badges = [
      badge(order.typeCategory, "type"),
      ...order.techTags.slice(0, 5).map((tag) => badge(tag, "equipment")),
    ].join("");

    return cardHtml({
      title,
      subline,
      metric: order.total,
      metricLabel: "艘",
      badges,
      details: [
        ["订单编号", order.id],
        ["订单时间", order.date],
        ["年份", order.year],
        ["船厂", order.yard],
        ["船型大类", order.typeCategory],
        ["船型细分", order.vesselType],
        ["规格", order.spec],
        ["船东", order.owner],
        ["确认艘数", formatNumber(order.firm)],
        ["备选/追加", order.option ? formatNumber(order.option) : ""],
        ["合计艘数", formatNumber(order.total)],
        ["主要技术参数", order.tech],
        ["核查说明", order.reviewNote],
      ],
    });
  }

  function renderYardCard(yard) {
    const badges = [badge(yard.topType, "type"), ...yard._tags.slice(0, 5).map((tag) => badge(tag, "equipment"))].join("");
    return cardHtml({
      title: yard.yard,
      subline: yard.latestDate ? `最近订单 ${yard.latestDate}` : "",
      metric: yard.total,
      metricLabel: "艘",
      badges,
      details: [
        ["订单项", `${formatNumber(yard.orderItems)} 条`],
        ["确认艘数", formatNumber(yard.firm)],
        ["备选/追加", formatNumber(yard.option)],
        ["第一船型", yard.topType ? `${yard.topType} ${formatNumber(yard.topTypeTotal)} 艘` : ""],
      ],
    });
  }

  function renderTypeCard(type) {
    const badges = [badge(type.topYard, "group"), ...type._tags.slice(0, 5).map((tag) => badge(tag, "equipment"))].join("");
    return cardHtml({
      title: type.typeCategory,
      subline: type.topYard ? `第一船厂 ${type.topYard}` : "",
      metric: type.total,
      metricLabel: "艘",
      badges,
      details: [
        ["订单项", `${formatNumber(type.orderItems)} 条`],
        ["确认艘数", formatNumber(type.firm)],
        ["备选/追加", formatNumber(type.option)],
        ["第一船厂", type.topYard ? `${type.topYard} ${formatNumber(type.topYardTotal)} 艘` : ""],
      ],
    });
  }

  function cardHtml({ title, subline, metric, metricLabel, badges, details }) {
    return `<article class="card">
      <div class="card-body">
        <div class="card-head">
          <div>
            <h2 class="title">${escapeHtml(title)}</h2>
            ${subline ? `<div class="subline">${escapeHtml(subline)}</div>` : ""}
          </div>
          <div class="metric"><strong>${formatNumber(metric)}</strong><small>${escapeHtml(metricLabel)}</small></div>
        </div>
        ${badges ? `<div class="badges">${badges}</div>` : ""}
        <dl class="detail-grid">
          ${details.map(([label, value]) => detail(label, value)).join("")}
        </dl>
      </div>
    </article>`;
  }

  function badge(value, kind = "") {
    if (!value) return "";
    return `<span class="badge ${kind}">${escapeHtml(value)}</span>`;
  }

  function detail(label, value) {
    if (value === undefined || value === null || value === "") return "";
    return `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`;
  }

  function showLoadError(error) {
    els.metaLine.textContent = "未能读取订单数据，可手动导入 JSON 文件。";
    els.importTitle.textContent = "等待导入";
    els.importHint.textContent = `读取失败：${error.message}`;
    els.results.innerHTML = "";
    els.results.appendChild(els.emptyTemplate.content.cloneNode(true));
    setStatus("未载入", true);
  }

  async function loadStoredPayload() {
    try {
      const db = await openDb();
      const record = await idbGet(db, DB_STORE, DATA_KEY);
      if (record && record.payload) return record.payload;
    } catch (error) {
      // localStorage fallback below
    }

    try {
      const raw = localStorage.getItem(STORAGE_FALLBACK_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  async function saveStoredPayload(payload) {
    localStorage.setItem(
      STORAGE_META_KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), dataVersion: payload.meta && payload.meta.dataVersion })
    );

    try {
      const db = await openDb();
      await idbPut(db, DB_STORE, { payload, savedAt: Date.now() }, DATA_KEY);
      localStorage.removeItem(STORAGE_FALLBACK_KEY);
    } catch (error) {
      localStorage.setItem(STORAGE_FALLBACK_KEY, JSON.stringify(payload));
    }
  }

  async function clearStoredPayload() {
    localStorage.removeItem(STORAGE_META_KEY);
    localStorage.removeItem(STORAGE_FALLBACK_KEY);
    try {
      const db = await openDb();
      await idbDelete(db, DB_STORE, DATA_KEY);
    } catch (error) {
      // no stored IndexedDB data to remove
    }
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB error"));
    });
  }

  function idbGet(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName, "readonly").objectStore(storeName).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function idbPut(db, storeName, value, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  function idbDelete(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  function setBusy(isBusy) {
    els.body.classList.toggle("busy", isBusy);
  }

  function setStatus(text, offline = false) {
    els.storageBadge.textContent = text;
    els.storageBadge.classList.toggle("offline", offline);
  }

  function registerServiceWorker() {
    const isSupported = "serviceWorker" in navigator;
    const isSecure = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if (!isSupported || !isSecure) return;
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  function tokenize(value) {
    return normalize(value)
      .split(/[\s,，、;；|]+/)
      .map((token) => token.trim())
      .filter(Boolean);
  }

  function normalize(value) {
    return String(value || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function splitTags(value) {
    return String(value || "")
      .split(/[;；、,，/]+/)
      .map((tag) => tag.trim())
      .filter(Boolean);
  }

  function sortFacet(values, preferred = []) {
    return [...new Set(values.filter(Boolean))].sort((a, b) => {
      const ai = preferred.indexOf(a);
      const bi = preferred.indexOf(b);
      if (ai !== -1 || bi !== -1) {
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      }
      return localeCompare(a, b);
    });
  }

  function localeCompare(a, b) {
    return String(a).localeCompare(String(b), "zh-Hans-CN");
  }

  function sum(items, key) {
    return items.reduce((total, item) => total + (Number(item[key]) || 0), 0);
  }

  function formatNumber(value) {
    return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Number(value) || 0);
  }

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (char) => {
      const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
      return map[char];
    });
  }

  function escapeAttr(value) {
    return escapeHtml(value);
  }

  window.CSSC_ORDER_QUERY = {
    importPayload(payload) {
      validatePayload(payload);
      saveStoredPayload(payload);
      applyPayload(payload, "外部导入");
    },
  };
})();
