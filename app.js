(() => {
  const HOSTED_DATA_URL = "orders-data.json";
  const DB_NAME = "shipyard-orders-query";
  const DB_STORE = "datasets";
  const DATA_KEY = "current";
  const STORAGE_META_KEY = "shipyardOrdersMeta";
  const STORAGE_FALLBACK_KEY = "shipyardOrdersPayload";

  const IMPORTANT_GROUPS = [
    "CSSC集团",
    "招商工业",
    "中远海运重工",
    "中集集团",
    "恒力集团",
    "扬子江船业集团",
    "HD韩国造船海洋",
    "韩华海洋",
    "三星重工",
  ];

  const TYPE_ORDER = [
    "散货船",
    "油船/化学品船",
    "集装箱船",
    "气体运输船",
    "汽车运输船/PCTC",
    "客船/邮轮",
    "多用途/重吊船",
    "海工及工程船",
    "公务/作业船",
    "其他特种船舶",
  ];

  const QUICK_PRESETS = {
    all: {},
    重点集团: { level: "重点集团" },
    CSSC集团: { group: "CSSC集团" },
    招商工业: { group: "招商工业" },
    中远海运重工: { group: "中远海运重工" },
    气体运输船: { type: "气体运输船" },
  };

  const state = {
    payload: null,
    view: "orders",
    query: "",
    group: "",
    type: "",
    equipment: "",
    quick: "all",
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
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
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
      groupFilter: document.getElementById("groupFilter"),
      typeFilter: document.getElementById("typeFilter"),
      equipmentFilter: document.getElementById("equipmentFilter"),
      segmentButtons: [...document.querySelectorAll("[data-view]")],
      resultCount: document.getElementById("resultCount"),
      versionLine: document.getElementById("versionLine"),
      results: document.getElementById("results"),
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
        render();
      });
    });

    els.segmentButtons.forEach((button) => {
      button.addEventListener("click", () => {
        state.view = button.dataset.view || "orders";
        render();
      });
    });

    els.groupFilter.addEventListener("change", () => {
      state.group = els.groupFilter.value;
      render();
    });

    els.typeFilter.addEventListener("change", () => {
      state.type = els.typeFilter.value;
      render();
    });

    els.equipmentFilter.addEventListener("change", () => {
      state.equipment = els.equipmentFilter.value;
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
    state.view = ["orders", "yards", "groups"].includes(params.get("view")) ? params.get("view") : "orders";
    state.group = params.get("group") || "";
    state.type = params.get("type") || "";
    state.equipment = params.get("equipment") || "";
    state.quick = QUICK_PRESETS[params.get("quick")] ? params.get("quick") : "all";
    els.searchInput.value = state.query;
  }

  function updateUrl() {
    const params = new URLSearchParams();
    if (state.query.trim()) params.set("q", state.query.trim());
    if (state.view !== "orders") params.set("view", state.view);
    if (state.group) params.set("group", state.group);
    if (state.type) params.set("type", state.type);
    if (state.equipment) params.set("equipment", state.equipment);
    if (state.quick !== "all") params.set("quick", state.quick);
    const next = params.toString() ? `${location.pathname}?${params}` : location.pathname;
    history.replaceState(null, "", next);
  }

  function parsePayload(input) {
    const trimmed = String(input || "").trim();
    if (!trimmed) {
      throw new Error("文件为空");
    }
    if (trimmed.startsWith("window.SHIPYARD_ORDERS_DATA")) {
      const jsonStart = trimmed.indexOf("{");
      return JSON.parse(trimmed.slice(jsonStart).replace(/;\s*$/, ""));
    }
    return JSON.parse(trimmed);
  }

  function validatePayload(payload) {
    if (!payload || !Array.isArray(payload.orders) || !Array.isArray(payload.yards) || !Array.isArray(payload.groups)) {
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
      copy.equipmentTags = Array.isArray(copy.equipmentTags) ? copy.equipmentTags : [];
      copy._haystack = normalize(
        [
          copy.keywords,
          copy.group,
          copy.groupType,
          copy.level,
          copy.yard,
          copy.yardRaw,
          copy.vesselType,
          copy.typeCategory,
          copy.spec,
          copy.owner,
          copy.countRaw,
          copy.date,
          copy.month,
          copy.year,
          copy.country,
          copy.sourceCoverage,
          copy.newsStatus,
          copy.evidenceTitle,
          copy.equipment,
          copy.equipmentTags.join(" "),
        ].join(" ")
      );
      return copy;
    });

    const yardAgg = buildAggregateMap(orders, "yard");
    const groupAgg = buildAggregateMap(orders, "group");

    const yards = (raw.yards || [])
      .map((yard) => attachAggregate(yard, yardAgg.get(yard.yard)))
      .sort((a, b) => b.total - a.total || localeCompare(a.yard, b.yard));

    const groups = (raw.groups || [])
      .map((group) => attachAggregate(group, groupAgg.get(group.group)))
      .sort((a, b) => b.total - a.total || localeCompare(a.group, b.group));

    return { ...raw, orders, yards, groups };
  }

  function buildAggregateMap(orders, key) {
    const map = new Map();
    orders.forEach((order) => {
      const value = order[key] || "";
      if (!value) return;
      if (!map.has(value)) {
        map.set(value, { keywords: [], tags: new Set(), types: new Set(), owners: new Set(), statuses: new Set() });
      }
      const agg = map.get(value);
      agg.keywords.push(order._haystack);
      if (order.typeCategory) agg.types.add(order.typeCategory);
      if (order.owner) agg.owners.add(order.owner);
      if (order.newsStatus) agg.statuses.add(order.newsStatus);
      order.equipmentTags.forEach((tag) => agg.tags.add(tag));
    });
    return map;
  }

  function attachAggregate(item, agg) {
    const tags = agg ? [...agg.tags] : [];
    const types = agg ? [...agg.types] : [];
    const owners = agg ? [...agg.owners].slice(0, 80) : [];
    const statuses = agg ? [...agg.statuses] : [];
    return {
      ...item,
      _tags: tags,
      _types: types,
      _statuses: statuses,
      _haystack: normalize(
        [
          item.group,
          item.groupType,
          item.level,
          item.yard,
          item.topYard,
          item.topType,
          item.rawExamples,
          tags.join(" "),
          types.join(" "),
          statuses.join(" "),
          owners.join(" "),
          agg ? agg.keywords.join(" ") : "",
        ].join(" ")
      ),
    };
  }

  function fillFilters() {
    const facets = state.payload.facets || {};
    fillSelect(els.groupFilter, sortFacet(facets.groups || [], IMPORTANT_GROUPS), "全部集团", state.group);
    fillSelect(els.typeFilter, sortFacet(facets.types || [], TYPE_ORDER), "全部船型", state.type);
    fillSelect(els.equipmentFilter, sortFacet(facets.newsStatuses || facets.equipmentTags || []), "全部核对状态", state.equipment);
  }

  function fillSelect(select, values, label, currentValue) {
    select.innerHTML = `<option value="">${escapeHtml(label)}</option>${values
      .map((value) => `<option value="${escapeAttr(value)}">${escapeHtml(value)}</option>`)
      .join("")}`;
    select.value = values.includes(currentValue) ? currentValue : "";
    if (select.id === "groupFilter") state.group = select.value;
    if (select.id === "typeFilter") state.type = select.value;
    if (select.id === "equipmentFilter") state.equipment = select.value;
  }

  function updateMeta(sourceLabel) {
    const meta = state.payload.meta || {};
    els.metaLine.textContent = `${meta.dateStart || ""} 至 ${meta.dateEnd || ""} · ${formatNumber(meta.chinaOrderItems)} 个订单项 · ${formatNumber(meta.yardCount)} 家船厂`;
    els.importTitle.textContent = sourceLabel || "在线数据";
    els.importHint.textContent = `数据版本：${meta.generatedAt || meta.dataVersion || "未标注"}；来源：${meta.sourceWorkbook || "订单跟踪数据"}`;
    els.versionLine.textContent = `更新 ${meta.generatedAt || ""}`;
  }

  function render() {
    if (!state.payload) return;

    const items = getCurrentItems();
    const filtered = items.filter((item) => matchesFilters(item));
    updateTabs();
    updateQuickButtons();
    updateSummary(filtered);
    renderResults(filtered);
    updateUrl();
  }

  function getCurrentItems() {
    if (state.view === "yards") return state.payload.yards;
    if (state.view === "groups") return state.payload.groups;
    return state.payload.orders;
  }

  function matchesFilters(item) {
    const quick = QUICK_PRESETS[state.quick] || {};
    const tags = Array.isArray(item.equipmentTags) ? item.equipmentTags : item._tags || [];
    const statuses = item.newsStatus ? [item.newsStatus] : item._statuses || [];
    const types = item.typeCategory ? [item.typeCategory] : item._types || [];
    const group = item.group || "";

    if (state.group && group !== state.group) return false;
    if (state.type && !types.includes(state.type)) return false;
    if (state.equipment && !tags.includes(state.equipment) && !statuses.includes(state.equipment)) return false;
    if (quick.group && group !== quick.group) return false;
    if (quick.level && item.level !== quick.level) return false;
    if (quick.type && !types.includes(quick.type)) return false;
    if (quick.equipment && !tags.includes(quick.equipment)) return false;

    const tokens = tokenize(state.query);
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
    if (state.view === "orders") {
      els.statOrders.textContent = formatNumber(items.length);
      els.statVessels.textContent = formatNumber(totalVessels);
      els.statYards.textContent = formatNumber(new Set(items.map((item) => item.yard).filter(Boolean)).size);
      els.statOrdersLabel.textContent = "订单项";
      els.statVesselsLabel.textContent = "含备选艘数";
      els.statYardsLabel.textContent = "单厂";
      els.resultCount.textContent = `${formatNumber(items.length)} 条订单`;
      return;
    }

    if (state.view === "yards") {
      els.statOrders.textContent = formatNumber(items.length);
      els.statVessels.textContent = formatNumber(totalVessels);
      els.statYards.textContent = formatNumber(sum(items, "orderItems"));
      els.statOrdersLabel.textContent = "单厂";
      els.statVesselsLabel.textContent = "含备选艘数";
      els.statYardsLabel.textContent = "订单项";
      els.resultCount.textContent = `${formatNumber(items.length)} 家船厂`;
      return;
    }

    els.statOrders.textContent = formatNumber(items.length);
    els.statVessels.textContent = formatNumber(totalVessels);
    els.statYards.textContent = formatNumber(sum(items, "yardCount"));
    els.statOrdersLabel.textContent = "集团";
    els.statVesselsLabel.textContent = "含备选艘数";
    els.statYardsLabel.textContent = "单厂";
    els.resultCount.textContent = `${formatNumber(items.length)} 个集团`;
  }

  function renderResults(items) {
    if (!items.length) {
      els.results.innerHTML = "";
      els.results.appendChild(els.emptyTemplate.content.cloneNode(true));
      return;
    }

    const html = items
      .map((item) => {
        if (state.view === "yards") return renderYardCard(item);
        if (state.view === "groups") return renderGroupCard(item);
        return renderOrderCard(item);
      })
      .join("");
    els.results.innerHTML = html;
  }

  function renderOrderCard(order) {
    const title = `${order.yard || order.yardRaw || "未标注船厂"} · ${order.vesselType || order.typeCategory || "未标注船型"}`;
    const subline = [order.date, order.owner || "船东未披露"].filter(Boolean).join(" · ");
    const firmOption = order.option ? `${formatNumber(order.firm)} + ${formatNumber(order.option)} 备选` : formatNumber(order.firm || order.total);
    const badges = [
      badge(order.group, "group"),
      badge(order.typeCategory, "type"),
      ...order.equipmentTags.map((tag) => badge(tag, "equipment")),
    ].join("");

    return cardHtml({
      title,
      subline,
      metric: order.total,
      metricLabel: "艘",
      badges,
      details: [
        ["规格", order.spec],
        ["船东", order.owner],
        ["艘数", firmOption],
        ["来源", order.sourceCoverage],
        ["核对", order.newsStatus],
        ["依据", order.evidenceTitle],
        ["编号", order.sourceSeq],
      ],
    });
  }

  function renderYardCard(yard) {
    const badges = [
      badge(yard.group, "group"),
      badge(yard.level, "group"),
      badge(yard.topType, "type"),
      ...yard._tags.slice(0, 4).map((tag) => badge(tag, "equipment")),
    ].join("");

    return cardHtml({
      title: yard.yard,
      subline: [yard.group, yard.latestDate ? `最近 ${yard.latestDate}` : ""].filter(Boolean).join(" · "),
      metric: yard.total,
      metricLabel: "艘",
      badges,
      details: [
        ["订单项", `${formatNumber(yard.orderItems)} 条`],
        ["确认/备选", `${formatNumber(yard.firm)} / ${formatNumber(yard.option)}`],
        ["第一船型", yard.topType ? `${yard.topType} ${formatNumber(yard.topTypeTotal)} 艘` : ""],
        ["集团占比", formatPercent(yard.shareInGroup)],
        ["原始写法", clip(yard.rawExamples, 120)],
      ],
    });
  }

  function renderGroupCard(group) {
    const badges = [badge(group.level, "group"), badge(group.groupType, "group"), badge(group.topType, "type")].join("");
    return cardHtml({
      title: group.group,
      subline: [group.groupType, `${formatNumber(group.yardCount)} 个单厂主体`].filter(Boolean).join(" · "),
      metric: group.total,
      metricLabel: "艘",
      badges,
      details: [
        ["订单项", `${formatNumber(group.orderItems)} 条`],
        ["确认/备选", `${formatNumber(group.firm)} / ${formatNumber(group.option)}`],
        ["最大单厂", group.topYard ? `${group.topYard} ${formatNumber(group.topYardTotal)} 艘` : ""],
        ["第一船型", group.topType ? `${group.topType} ${formatNumber(group.topTypeTotal)} 艘` : ""],
        ["中国占比", formatPercent(group.vesselShareChina)],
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

  function formatPercent(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number === 0) return "";
    const percent = Math.abs(number) > 1 ? number : number * 100;
    return `${percent.toFixed(1)}%`;
  }

  function different(a, b) {
    return normalize(a) && normalize(a) !== normalize(b);
  }

  function clip(value, max) {
    const text = String(value || "");
    return text.length > max ? `${text.slice(0, max)}...` : text;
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

  window.SHIPYARD_ORDER_QUERY = {
    importPayload(payload) {
      validatePayload(payload);
      saveStoredPayload(payload);
      applyPayload(payload, "外部导入");
    },
  };
})();
