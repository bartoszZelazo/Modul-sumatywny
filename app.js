const { createApp } = Vue;

createApp({
  data() {
    return {
      apiBaseUrl: "http://localhost:8001/api/v1",
      chartsApiBaseUrl: "http://localhost:8001/api/charts",

      currentView: "operational",
      filtersBarVisible: false,

      loading: false,
      error: "",
      chartsLoading: false,
      chartsError: "",
      toast: {
        message: "",
        visible: false,
        variant: "info",
      },
      toastTimer: null,

      // Stan pending (co jest w inputach, jeszcze niezastosowane)
      filters: {
        customerIds: [],
        periodStart: "",
        periodEnd: "",
        contractStatus: "",
      },

      // Stan zastosowany (co FAKTYCZNIE widać na wykresach i w KPI)
      // Aktualizowany automatycznie po zmianie filtrów
      appliedFilters: {
        customerIds: [],
        periodStart: "",
        periodEnd: "",
        contractStatus: "",
      },

      filterSyncTimer: null,

      clientDropdownOpen: false,
      clientSearch: "",

      clients: [],
      services: [],
      alerts: [],
      catalog: [],

      managerSort: { col: "revenue_net", dir: "desc" },

      operationalMarginThreshold: 20,
      top10N: 10,
      varianceTopN: 10,
      topNOptions: [5, 8, 10, 15, 20, 30, 50],
      zyskSort: "profit_desc",
      zyskSortOptions: [
        { value: "profit_desc", label: "Zysk ↓ (najbardziej zyskowni)" },
        { value: "profit_asc", label: "Zysk ↑ (największe straty)" },
      ],
      varianceSort: "revenue_desc",
      varianceSortOptions: [
        { value: "revenue_desc", label: "Przychód ↓ (najwięksi)" },
        { value: "margin_desc", label: "Marża rzeczywista ↓" },
        { value: "margin_asc", label: "Marża rzeczywista ↑ (najgorsza)" },
        { value: "variance_desc", label: "Odchylenie ↓ (wpływ rabatów)" },
      ],

      managerTablePage: 1,
      managerTablePageSize: 50,

      riskSort: { col: "margin_pct", dir: "asc" },
      riskTablePage: 1,
      riskTablePageSize: 10,

      projectionLoading: false,
      projectionResult: null,
      projectionSyncTimer: null,
      selectedServiceId: "",
      treeExpanded: {},
      projectionForm: {
        monthly_hours: 160,
        monthly_units: 1,
        people: 1,
        years: 5,
        annual_cost_growth_pct: 6,
        annual_price_growth_pct: 3,
        target_margin_pct: 20,
      },

      utilizationDrill: {
        userId: null,
        userName: "",
      },
      utilizationBranch: "",
      utilizationBranches: [],
      utilizationPage: 1,
      utilizationPageSize: 10,
      utilizationTotalWorkers: 0,
      heatmapMode: "departments",
      heatmapClientPage: 1,
      heatmapClientPageSize: 25,
      heatmapPagesByMode: {
        departments: 1,
        clients: 1,
      },
      heatmapPageMeta: {
        currentPage: 1,
        totalPages: 1,
        totalItems: 0,
        pageSize: 25,
      },
      utilizationSort: "hours_desc",
      utilizationSortOptions: [
        { value: "hours_desc", label: "Suma godzin ↓" },
        { value: "hours_asc", label: "Suma godzin ↑" },
        { value: "name_asc", label: "Alfabetycznie A→Z" },
        { value: "name_desc", label: "Alfabetycznie Z→A" },
        { value: "clients_desc", label: "Liczba klientów ↓" },
        { value: "clients_asc", label: "Liczba klientów ↑" },
        { value: "cost_desc", label: "Koszt pracy ↓" },
        { value: "cost_asc", label: "Koszt pracy ↑" },
        { value: "dzial_name", label: "Dział + nazwisko" },
      ],

      chartsLoaded: { operational: false, manager: false, executive: false },
      scatterZoomed: false,
      trendZoomed: false,
      teamEfficiencyZoomed: false,
      heatmapZoomed: false,
      waterfallZoomed: false,
    };
  },

  computed: {
    customerOptions() {
      return this.clients
        .slice(0, 200)
        .map((c) => ({ value: String(c.key), label: c.label }));
    },

    filteredClientOptions() {
      if (!this.clientSearch) return this.customerOptions;
      const q = this.clientSearch.toLowerCase();
      return this.customerOptions.filter((o) =>
        o.label.toLowerCase().includes(q),
      );
    },

    // Etykieta przycisku dropdownu (stan PENDING - co zaznaczono, ale nie zastosowano)
    pendingClientsLabel() {
      const ids = this.filters.customerIds;
      if (!ids.length) return "Wszyscy klienci";
      if (ids.length === 1) {
        const c = this.clients.find((c) => String(c.key) === ids[0]);
        return c?.label || `Klient ${ids[0]}`;
      }
      return `${ids.length} klientów`;
    },

    // Pilka zakresu przy wykresie (stan ZASTOSOWANY - co faktycznie widać na wykresie)
    appliedScopeLabel() {
      const ids = this.appliedFilters.customerIds;
      if (!ids.length) return { text: "Wszyscy klienci", type: "all" };
      if (ids.length === 1) {
        const c = this.clients.find((c) => String(c.key) === ids[0]);
        return { text: c?.label || `Klient ${ids[0]}`, type: "client" };
      }
      return { text: `${ids.length} klientów`, type: "client" };
    },

    // Chipsy aktywnych filtrów czytają z appliedFilters
    activeFilterChips() {
      const chips = [];
      const ids = this.appliedFilters.customerIds;
      if (ids.length === 1) {
        const c = this.clients.find((c) => String(c.key) === ids[0]);
        chips.push({
          key: "customerIds",
          text: c?.label || `Klient ${ids[0]}`,
        });
      } else if (ids.length > 1) {
        chips.push({ key: "customerIds", text: `${ids.length} klientów` });
      }
      if (this.appliedFilters.periodStart) {
        chips.push({
          key: "periodStart",
          text: `Od: ${this.appliedFilters.periodStart}`,
        });
      }
      if (this.appliedFilters.periodEnd) {
        chips.push({
          key: "periodEnd",
          text: `Do: ${this.appliedFilters.periodEnd}`,
        });
      }
      return chips;
    },

    // Jedyne źródło prawdy dla filtrowania klientów - ZAWSZE czyta z appliedFilters
    filteredClients() {
      const ids = this.appliedFilters.customerIds;
      if (!ids.length) return this.clients;
      return this.clients.filter((c) => ids.includes(String(c.key)));
    },

    operationalKpis() {
      const scope = this.filteredClients;
      const scopedAlerts = this.appliedFilters.customerIds.length
        ? this.alerts.filter((a) =>
            this.appliedFilters.customerIds.includes(String(a.ref)),
          )
        : this.alerts;
      const cost = scope.reduce((s, c) => s + this.toNumber(c.total_cost), 0);
      const rev = scope.reduce((s, c) => s + this.toNumber(c.revenue_net), 0);
      const margin = rev - cost;
      const marginPct = rev > 0 ? (margin / rev) * 100 : 0;
      return [
        {
          label: "Koszt całkowity",
          value: this.formatCurrency(cost),
          color: "blue",
        },
        {
          label: "Przychód netto",
          value: this.formatCurrency(rev),
          color: "orange",
        },
        {
          label: "Marża brutto",
          value: this.formatCurrency(margin),
          sub: this.formatPercent(marginPct, 1),
          color: marginPct >= 20 ? "green" : marginPct >= 10 ? "yellow" : "red",
        },
        {
          label: "Alerty aktywne",
          value: String(scopedAlerts.length),
          color: scopedAlerts.length > 0 ? "red" : "green",
        },
      ];
    },

    topClientsRows() {
      return [...this.filteredClients]
        .sort(
          (a, b) => this.toNumber(b.revenue_net) - this.toNumber(a.revenue_net),
        )
        .slice(0, 8);
    },

    topServiceBars() {
      const rows = [...this.services]
        .sort(
          (a, b) => this.toNumber(b.total_cost) - this.toNumber(a.total_cost),
        )
        .slice(0, 9);
      const max = Math.max(...rows.map((r) => this.toNumber(r.total_cost)), 1);
      return rows.map((r) => ({
        label: r.label,
        value: this.toNumber(r.total_cost),
        pct: (this.toNumber(r.total_cost) / max) * 100,
      }));
    },

    managerKpis() {
      const scope = this.filteredClients;
      const totalRev = scope.reduce(
        (s, c) => s + this.toNumber(c.revenue_net),
        0,
      );
      const totalCost = scope.reduce(
        (s, c) => s + this.toNumber(c.total_cost),
        0,
      );
      const avgMarginPct =
        totalRev > 0 ? ((totalRev - totalCost) / totalRev) * 100 : 0;
      const atRisk = scope.filter(
        (c) => this.toNumber(c.margin_pct) < 15,
      ).length;
      return [
        {
          label: "Śr. marża portfela",
          value: this.formatPercent(avgMarginPct, 1),
          color:
            avgMarginPct >= 20
              ? "green"
              : avgMarginPct >= 10
                ? "yellow"
                : "red",
        },
        {
          label: "Łączny przychód netto",
          value: this.formatCurrency(totalRev),
          color: "orange",
        },
        {
          label: "Klientów w portfelu",
          value: String(scope.length),
          color: "blue",
        },
        {
          label: "Klientów zagrożonych",
          value: String(atRisk),
          sub: "marża < 15%",
          color: atRisk > 0 ? "red" : "green",
        },
      ];
    },

    managerTableRows() {
      let rows = [...this.filteredClients];
      if (this.filters.contractStatus === "risk") {
        rows = rows.filter((r) => this.toNumber(r.margin_pct) < 15);
      } else if (this.filters.contractStatus === "good") {
        rows = rows.filter((r) => this.toNumber(r.margin_pct) >= 20);
      }
      const { col, dir } = this.managerSort;
      const marginAmount = (r) =>
        this.toNumber(r.revenue_net) - this.toNumber(r.total_cost);
      const statusRank = (r) => {
        const m = this.toNumber(r.margin_pct);
        if (m >= 20) return 2;
        if (m >= 10) return 1;
        return 0;
      };
      rows.sort((a, b) => {
        if (col === "label") {
          const diff = String(a.label || "").localeCompare(
            String(b.label || ""),
            "pl",
          );
          return dir === "asc" ? diff : -diff;
        }
        let diff;
        if (col === "margin_amount") {
          diff = marginAmount(a) - marginAmount(b);
        } else if (col === "status") {
          diff = statusRank(a) - statusRank(b);
        } else {
          diff = this.toNumber(a[col]) - this.toNumber(b[col]);
        }
        return dir === "asc" ? diff : -diff;
      });
      return rows;
    },

    managerTablePageCount() {
      return Math.max(
        1,
        Math.ceil(this.managerTableRows.length / this.managerTablePageSize),
      );
    },
    managerTablePageRows() {
      const start = (this.managerTablePage - 1) * this.managerTablePageSize;
      return this.managerTableRows.slice(
        start,
        start + this.managerTablePageSize,
      );
    },

    execKpis() {
      const scope = this.filteredClients;
      const scopedAlerts = this.appliedFilters.customerIds.length
        ? this.alerts.filter((a) =>
            this.appliedFilters.customerIds.includes(String(a.ref)),
          )
        : this.alerts;
      const totalRev = scope.reduce(
        (s, c) => s + this.toNumber(c.revenue_net),
        0,
      );
      const totalCost = scope.reduce(
        (s, c) => s + this.toNumber(c.total_cost),
        0,
      );
      const margin = totalRev - totalCost;
      const marginPct = totalRev > 0 ? (margin / totalRev) * 100 : 0;
      const active = scope.filter(
        (c) => this.toNumber(c.revenue_net) > 0,
      ).length;
      return [
        {
          label: "Przychód portfela",
          value: this.formatCurrency(totalRev),
          color: "orange",
        },
        {
          label: "Koszty operacyjne",
          value: this.formatCurrency(totalCost),
          color: "blue",
        },
        {
          label: "Marża brutto",
          value: this.formatCurrency(margin),
          sub: this.formatPercent(marginPct, 1),
          color: marginPct >= 20 ? "green" : marginPct >= 10 ? "yellow" : "red",
        },
        { label: "Klientów aktywnych", value: String(active), color: "blue" },
        {
          label: "Alerty otwarte",
          value: String(scopedAlerts.length),
          color: scopedAlerts.length > 5 ? "red" : "green",
        },
      ];
    },

    riskTableRows() {
      const rows = [...this.clients].filter(
        (c) => this.toNumber(c.margin_pct) < 15,
      );
      const { col, dir } = this.riskSort;
      const priorityRank = (r) => {
        const m = this.toNumber(r.margin_pct);
        if (m < 0) return 2;
        if (m < 5) return 1;
        return 0;
      };
      rows.sort((a, b) => {
        if (col === "label") {
          const diff = String(a.label || "").localeCompare(
            String(b.label || ""),
            "pl",
          );
          return dir === "asc" ? diff : -diff;
        }
        let diff;
        if (col === "priority") {
          diff = priorityRank(a) - priorityRank(b);
        } else {
          diff = this.toNumber(a[col]) - this.toNumber(b[col]);
        }
        return dir === "asc" ? diff : -diff;
      });
      return rows;
    },
    riskTablePageCount() {
      return Math.max(
        1,
        Math.ceil(this.riskTableRows.length / this.riskTablePageSize),
      );
    },
    riskTablePageRows() {
      const page = Math.min(this.riskTablePage, this.riskTablePageCount);
      const start = (page - 1) * this.riskTablePageSize;
      return this.riskTableRows.slice(start, start + this.riskTablePageSize);
    },

    selectedService() {
      return this.catalog.find((s) => s.id === this.selectedServiceId) || null;
    },

    // Drzewo katalogu: dzial → rodzaj_uslugi → podrodzaj_uslugi → usluga (liść z serviceId)
    serviceTree() {
      const tree = [];
      const deptMap = new Map();
      for (const s of this.catalog) {
        let dept = deptMap.get(s.dzial);
        if (!dept) {
          dept = {
            key: `d:${s.dzial}`,
            label: this.cleanLabel(s.dzial),
            level: 0,
            children: [],
            _m: new Map(),
          };
          deptMap.set(s.dzial, dept);
          tree.push(dept);
        }
        let rodzaj = dept._m.get(s.rodzaj_uslugi);
        if (!rodzaj) {
          rodzaj = {
            key: `${dept.key}|r:${s.rodzaj_uslugi}`,
            label: this.cleanLabel(s.rodzaj_uslugi),
            level: 1,
            children: [],
            _m: new Map(),
          };
          dept._m.set(s.rodzaj_uslugi, rodzaj);
          dept.children.push(rodzaj);
        }
        let pod = rodzaj._m.get(s.podrodzaj_uslugi);
        if (!pod) {
          pod = {
            key: `${rodzaj.key}|p:${s.podrodzaj_uslugi}`,
            label: this.cleanLabel(s.podrodzaj_uslugi),
            level: 2,
            children: [],
          };
          rodzaj._m.set(s.podrodzaj_uslugi, pod);
          rodzaj.children.push(pod);
        }
        pod.children.push({
          key: s.id,
          label: this.cleanLabel(s.usluga),
          level: 3,
          serviceId: s.id,
          leaf: true,
        });
      }
      return tree;
    },

    // Spłaszczona lista widocznych wierszy (respektuje rozwinięcie)
    treeRows() {
      const rows = [];
      const walk = (nodes) => {
        for (const n of nodes) {
          rows.push(n);
          if (!n.leaf && this.treeExpanded[n.key] && n.children.length)
            walk(n.children);
        }
      };
      walk(this.serviceTree);
      return rows;
    },

    projectionShowHours() {
      const m = this.selectedService?.billing_model;
      return !m || ["hourly", "fixed", "mixed"].includes(m);
    },

    projectionShowUnits() {
      const m = this.selectedService?.billing_model;
      return !m || ["unit", "subscription", "mixed"].includes(m);
    },

    projectionBillingLabel() {
      const map = {
        hourly: "Godzinowe",
        fixed: "Kwota stała",
        unit: "Jednostkowe",
        subscription: "Abonament",
        mixed: "Mieszane",
      };
      return map[this.selectedService?.billing_model] || "";
    },

    projectionUnitsLabel() {
      return this.selectedService?.billing_model === "subscription"
        ? "Abonamenty / m-c"
        : "Jednostki / m-c";
    },

    utilizationDrillLabel() {
      if (!this.utilizationDrill.userId) return "";
      return (
        this.utilizationDrill.userName ||
        `Pracownik ${this.utilizationDrill.userId}`
      );
    },

    utilizationTotalPages() {
      return Math.max(
        1,
        Math.ceil(this.utilizationTotalWorkers / this.utilizationPageSize),
      );
    },

    utilizationPageStart() {
      if (this.utilizationDrill.userId) return 0;
      return (this.utilizationPage - 1) * this.utilizationPageSize + 1;
    },

    utilizationPageEnd() {
      if (this.utilizationDrill.userId) return 0;
      return Math.min(
        this.utilizationPage * this.utilizationPageSize,
        this.utilizationTotalWorkers ||
          this.utilizationPage * this.utilizationPageSize,
      );
    },

    utilizationPageLabel() {
      if (this.utilizationDrill.userId) return "";
      if (!this.utilizationTotalWorkers)
        return `${this.utilizationPageStart}-${this.utilizationPageEnd}`;
      return `${this.utilizationPageStart}-${this.utilizationPageEnd} z ${this.utilizationTotalWorkers}`;
    },

    canGoUtilizationPrev() {
      return !this.utilizationDrill.userId && this.utilizationPage > 1;
    },

    canGoUtilizationNext() {
      return (
        !this.utilizationDrill.userId &&
        this.utilizationPage < this.utilizationTotalPages
      );
    },

    heatmapClientTotalPages() {
      return Math.max(1, this.toNumber(this.heatmapPageMeta.totalPages) || 1);
    },

    heatmapClientPageStart() {
      if (!this.heatmapPageMeta.totalItems) return 0;
      return (this.heatmapClientPage - 1) * this.heatmapPageMeta.pageSize + 1;
    },

    heatmapClientPageEnd() {
      if (!this.heatmapPageMeta.totalItems) return 0;
      return Math.min(
        this.heatmapClientPage * this.heatmapPageMeta.pageSize,
        this.heatmapPageMeta.totalItems,
      );
    },

    heatmapClientPageLabel() {
      if (!this.heatmapPageMeta.totalItems) return "Brak danych";
      return `${this.heatmapClientPageStart}-${this.heatmapClientPageEnd} z ${this.heatmapPageMeta.totalItems}`;
    },

    heatmapPageTickValues() {
      const totalPages = this.heatmapClientTotalPages;
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    },

    canGoHeatmapClientPrev() {
      return this.heatmapClientPage > 1;
    },

    canGoHeatmapClientNext() {
      return this.heatmapClientPage < this.heatmapClientTotalPages;
    },
  },

  watch: {
    filters: {
      deep: true,
      handler() {
        this.scheduleFilterSync();
      },
    },
    selectedServiceId() {
      this.scheduleProjectionSync();
    },
    projectionForm: {
      deep: true,
      handler() {
        this.scheduleProjectionSync();
      },
    },
    "filters.contractStatus"() {
      this.managerTablePage = 1;
    },
    managerSort: {
      deep: true,
      handler() {
        this.managerTablePage = 1;
      },
    },
  },

  methods: {
    toNumber(v) {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    },
    formatCurrency(v) {
      return new Intl.NumberFormat("pl-PL", {
        style: "currency",
        currency: "PLN",
        maximumFractionDigits: 0,
      }).format(this.toNumber(v));
    },
    formatPercent(v, d = 2) {
      return `${this.toNumber(v).toFixed(d)}%`;
    },
    marginBadge(pct) {
      const v = this.toNumber(pct);
      if (v >= 25) return "badge-good";
      if (v >= 10) return "badge-warn";
      return "badge-bad";
    },
    kpiClass(color) {
      return (
        {
          green: "kpi-green",
          red: "kpi-red",
          orange: "kpi-orange",
          blue: "kpi-blue",
          yellow: "kpi-yellow",
        }[color] || ""
      );
    },

    async fetchJson(url, opts = {}) {
      const res = await fetch(url, opts);
      if (!res.ok) {
        if (res.status === 404) {
          const err = new Error("Brak danych w wybranym okresie");
          err.code = "NO_DATA";
          throw err;
        }
        throw new Error(`API ${res.status}: ${url}`);
      }
      return res.json();
    },
    showToast(message, variant = "info", duration = 3800) {
      this.toast.message = message;
      this.toast.variant = variant;
      this.toast.visible = true;
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        this.toast.visible = false;
      }, duration);
    },
    showBillingInfo() {
      if (this.projectionBillingLabel) {
        this.showToast(
          "Model rozliczenia: " + this.projectionBillingLabel,
          "info",
          2600,
        );
      } else {
        this.showToast("Brak wybranego modelu rozliczenia", "warn", 2600);
      }
    },
    async renderPlot(id, figure, extraConfig = {}) {
      await this.$nextTick();
      const el = document.getElementById(id);
      if (!el || !window.Plotly) return;
      Plotly.react(el, figure.data || [], figure.layout || {}, {
        responsive: true,
        displaylogo: false,
        locale: "pl",
        ...extraConfig,
      });
    },
    // Config Plotly bez przybliżania/zaznaczania — wykres tylko do odczytu (eksport PNG zostaje).
    _frozenConfig() {
      return {
        modeBarButtonsToRemove: [
          "zoom2d",
          "pan2d",
          "zoomIn2d",
          "zoomOut2d",
          "autoScale2d",
          "resetScale2d",
          "select2d",
          "lasso2d",
        ],
      };
    },
    // Backend zwraca jeden combo-figure (subploty xaxis/xaxis2). Rozbijamy go na dwa
    // niezależne wykresy (trend + efektywność zespołu) renderowane w osobnych kontenerach.
    // Kotwice osi normalizowane, scatter zespołu dostaje ręczny padded range (autorange gubił punkty na brzegu).
    splitManagerDashboard(figure) {
      const parsed = typeof figure === "string" ? JSON.parse(figure) : figure;
      const rawLayout = parsed?.layout || {};
      const baseX1 = rawLayout.xaxis;
      const baseY1 = rawLayout.yaxis;
      const baseX2 = rawLayout.xaxis2;
      const baseY2 = rawLayout.yaxis2;
      const baseMargin = { ...(rawLayout.margin || {}) };
      const commonLayout = {
        ...rawLayout,
        showlegend: false,
        margin: { ...baseMargin, t: 40 },
      };
      delete commonLayout.title;
      delete commonLayout.grid;
      delete commonLayout.xaxis2;
      delete commonLayout.yaxis2;
      const normalizeAxis = (axis, anchor) => {
        if (!axis) return undefined;
        const cleaned = { ...axis };
        delete cleaned.domain;
        cleaned.anchor = anchor;
        return cleaned;
      };

      const trendTrace = parsed?.data?.[0] ? { ...parsed.data[0] } : null;
      if (trendTrace) {
        delete trendTrace.xaxis;
        delete trendTrace.yaxis;
      }

      const teamTrace = parsed?.data?.[1] ? { ...parsed.data[1] } : null;
      if (teamTrace) {
        delete teamTrace.xaxis;
        delete teamTrace.yaxis;
      }

      const trendLayout = {
        ...commonLayout,
        xaxis: normalizeAxis(baseX1, "y"),
        yaxis: normalizeAxis(baseY1, "x"),
      };
      const teamLayout = {
        ...commonLayout,
        xaxis: normalizeAxis(baseX2 || baseX1, "y"),
        yaxis: normalizeAxis(baseY2 || baseY1, "x"),
      };
      const getPaddedRange = (values, basePad = 1, ratio = 0.15) => {
        const nums = (values || [])
          .map((v) => Number(v))
          .filter((v) => Number.isFinite(v));
        if (!nums.length) return null;
        let min = Math.min(...nums);
        let max = Math.max(...nums);
        const span = Math.max(max - min, 0);
        const pad = Math.max(basePad, span * ratio);
        min -= pad;
        max += pad;
        return [min, max];
      };
      if (teamTrace) {
        const xRange = getPaddedRange(teamTrace.x, 1, 0.2);
        const yRange = getPaddedRange(teamTrace.y, 1, 0.2);
        if (xRange && teamLayout.xaxis) {
          teamLayout.xaxis = {
            ...teamLayout.xaxis,
            range: xRange,
            autorange: false,
            type: "linear",
          };
        }
        if (yRange && teamLayout.yaxis) {
          teamLayout.yaxis = {
            ...teamLayout.yaxis,
            range: yRange,
            autorange: false,
            type: "linear",
          };
        }
      }

      return {
        trend: { data: trendTrace ? [trendTrace] : [], layout: trendLayout },
        team: { data: teamTrace ? [teamTrace] : [], layout: teamLayout },
      };
    },
    // Jak splitManagerDashboard, ale dla widoku zarządczego: rozbija combo-figure na
    // heatmapę i scatter (przychód vs koszt). Zwraca też pageMeta do paginacji klientów.
    splitExecutiveDashboard(figure) {
      const parsed = typeof figure === "string" ? JSON.parse(figure) : figure;
      const rawLayout = parsed?.layout || {};
      const pageMeta = rawLayout.meta || {};
      const baseMargin = { ...(rawLayout.margin || {}) };
      const commonLayout = {
        ...rawLayout,
        showlegend: false,
        margin: { ...baseMargin, t: 40 },
      };
      delete commonLayout.title;
      delete commonLayout.grid;
      delete commonLayout.xaxis2;
      delete commonLayout.yaxis2;

      const normalizeAxis = (axis, anchor) => {
        if (!axis) return undefined;
        const cleaned = { ...axis };
        delete cleaned.domain;
        cleaned.anchor = anchor;
        return cleaned;
      };

      const heatmapTrace =
        parsed?.data?.find((trace) => trace?.type === "heatmap") ||
        parsed?.data?.[0];
      const scatterTrace =
        parsed?.data?.find((trace) => trace?.type === "scatter") ||
        parsed?.data?.[1];

      const heatmapCopy = heatmapTrace ? { ...heatmapTrace } : null;
      if (heatmapCopy) {
        delete heatmapCopy.xaxis;
        delete heatmapCopy.yaxis;
      }

      const scatterCopy = scatterTrace ? { ...scatterTrace } : null;
      if (scatterCopy) {
        delete scatterCopy.xaxis;
        delete scatterCopy.yaxis;
      }

      const heatmapLayout = {
        ...commonLayout,
        xaxis: normalizeAxis(rawLayout.xaxis, "y"),
        yaxis: normalizeAxis(rawLayout.yaxis, "x"),
      };
      const scatterLayout = {
        ...commonLayout,
        hovermode: "closest",
        separators: ". ",
        margin: { l: 80, r: 30, t: 48, b: 64 },
        xaxis: {
          title: { text: "Koszty", standoff: 20 },
          automargin: true,
          zeroline: false,
          tickformat: ",.0f",
          ticksuffix: " PLN",
          ticklabelstandoff: 8,
        },
        yaxis: {
          title: { text: "Przychód", standoff: 20 },
          automargin: true,
          zeroline: true,
          zerolinecolor: "rgba(100, 116, 139, 0.35)",
          tickformat: ",.0f",
          ticksuffix: " PLN",
          ticklabelstandoff: 8,
        },
      };

      return {
        heatmap: {
          data: heatmapCopy ? [heatmapCopy] : [],
          layout: heatmapLayout,
        },
        scatter: {
          data: scatterCopy ? [scatterCopy] : [],
          layout: scatterLayout,
        },
        pageMeta,
      };
    },
    buildChartUrl(path, extra = {}) {
      const p = new URLSearchParams();
      if (this.appliedFilters.periodStart)
        p.set("start_date", this.appliedFilters.periodStart);
      if (this.appliedFilters.periodEnd)
        p.set("end_date", this.appliedFilters.periodEnd);
      const ids = this.appliedFilters.customerIds;
      if (ids.length === 1) p.set("customer_id", ids[0]);
      else if (ids.length > 1) p.set("customer_ids", ids.join(","));
      Object.entries(extra).forEach(([k, v]) => {
        if (v != null && v !== "") p.set(k, v);
      });
      return `${this.chartsApiBaseUrl}${path}${p.toString() ? "?" + p.toString() : ""}`;
    },
    async fetchChart(path, extra = {}) {
      return this.fetchJson(this.buildChartUrl(path, extra));
    },

    // Dropdown multi-select klientów
    toggleClientDropdown() {
      this.clientDropdownOpen = !this.clientDropdownOpen;
      this.$nextTick(() => {
        if (this.clientDropdownOpen) {
          const el = document.querySelector(".multiselect-search-input");
          if (el) el.focus();
        } else {
          this.clientSearch = "";
        }
      });
    },
    toggleFiltersBar() {
      this.filtersBarVisible = !this.filtersBarVisible;
      if (!this.filtersBarVisible) {
        this.closeClientDropdown();
      }
    },
    closeClientDropdown() {
      this.clientDropdownOpen = false;
      this.clientSearch = "";
    },

    scheduleFilterSync() {
      clearTimeout(this.filterSyncTimer);
      this.filterSyncTimer = setTimeout(() => {
        this.applyFilters({ closeDropdown: false });
      }, 180);
    },

    scheduleProjectionSync() {
      if (!this.selectedServiceId) return;
      // Render dopiero gdy widok managerski jest widoczny — inaczej Plotly inicjuje
      // wykres przy zerowej szerokości (kontener v-show=display:none) i traci wymiary.
      if (this.currentView !== "manager") return;
      clearTimeout(this.projectionSyncTimer);
      this.projectionSyncTimer = setTimeout(() => {
        this.runProjection();
      }, 400);
    },

    async switchView(view) {
      this.currentView = view;
      window.scrollTo({ top: 0, behavior: "auto" });
      if (!this.chartsLoaded[view]) {
        await this.loadViewCharts(view);
      }
    },

    async loadCoreData() {
      this.loading = true;
      this.error = "";
      try {
        const p = new URLSearchParams({ limit: 200 });
        if (this.appliedFilters.periodStart)
          p.set("start_date", this.appliedFilters.periodStart);
        if (this.appliedFilters.periodEnd)
          p.set("end_date", this.appliedFilters.periodEnd);
        const qs = p.toString();
        const [cl, sv, al] = await Promise.all([
          this.fetchJson(`${this.apiBaseUrl}/profitability/clients?${qs}`),
          this.fetchJson(`${this.apiBaseUrl}/profitability/services?${qs}`),
          this.fetchJson(`${this.apiBaseUrl}/profitability/alerts`),
        ]);
        this.clients = cl.items || [];
        this.services = sv.items || [];
        this.alerts = al.alerts || [];
      } catch (e) {
        if (e?.code === "NO_DATA") {
          this.showToast(e.message, "warn");
          this.error = "";
        } else {
          this.error = e.message || "Błąd ładowania danych.";
        }
      } finally {
        this.loading = false;
      }
    },

    async loadCatalog() {
      try {
        const d = await this.fetchJson(`${this.apiBaseUrl}/calculator/catalog`);
        this.catalog = d.services || [];
        if (!this.selectedServiceId && this.catalog.length) {
          this.selectedServiceId = this.catalog[0].id;
        }
        if (this.selectedServiceId)
          this.expandPathToService(this.selectedServiceId);
      } catch (_) {}
    },

    cleanLabel(value) {
      return (value == null ? "" : String(value)).trim();
    },

    toggleTreeNode(key) {
      this.treeExpanded[key] = !this.treeExpanded[key];
    },

    onTreeRowClick(row) {
      if (row.leaf) this.selectedServiceId = row.serviceId;
      else this.toggleTreeNode(row.key);
    },

    // Rozwiń całą ścieżkę do wybranej usługi (żeby liść był widoczny)
    expandPathToService(id) {
      const s = this.catalog.find((x) => x.id === id);
      if (!s) return;
      const deptKey = `d:${s.dzial}`;
      const rodzajKey = `${deptKey}|r:${s.rodzaj_uslugi}`;
      const podKey = `${rodzajKey}|p:${s.podrodzaj_uslugi}`;
      this.treeExpanded[deptKey] = true;
      this.treeExpanded[rodzajKey] = true;
      this.treeExpanded[podKey] = true;
    },

    async applyFilters(options = {}) {
      const { closeDropdown = true } = options;
      if (closeDropdown) {
        this.clientDropdownOpen = false;
        this.clientSearch = "";
      }

      // Kopiujemy filtry pending → zastosowane.
      // Od tego momentu appliedFilters = źródło prawdy dla wykresów, KPI i pilki zakresu.
      this.appliedFilters = {
        customerIds: [...this.filters.customerIds],
        periodStart: this.filters.periodStart,
        periodEnd: this.filters.periodEnd,
        contractStatus: this.filters.contractStatus,
      };
      this.heatmapClientPage = 1;
      this.utilizationDrill = { userId: null, userName: "" };
      this.chartsLoaded = {
        operational: false,
        manager: false,
        executive: false,
      };
      await this.loadCoreData();
      await this.loadViewCharts(this.currentView);
    },

    clearFilter(key) {
      if (key === "customerIds") {
        this.filters.customerIds = [];
      } else {
        this.filters[key] = "";
      }
      this.applyFilters({ closeDropdown: false });
    },

    async refreshView() {
      this.chartsLoaded[this.currentView] = false;
      await this.loadCoreData();
      await this.loadViewCharts(this.currentView);
    },

    async loadViewCharts(view) {
      this.chartsLoading = true;
      this.chartsError = "";
      try {
        if (view === "operational") await this._loadOperationalCharts();
        else if (view === "manager") await this._loadManagerCharts();
        else if (view === "executive") await this._loadExecutiveCharts();
        this.chartsLoaded[view] = true;
      } catch (e) {
        if (e?.code === "NO_DATA") {
          this.showToast(e.message, "warn");
          this.chartsError = "";
        } else {
          this.chartsError = e.message || "Błąd ładowania wykresów.";
          this.showToast(this.chartsError, "error");
        }
      } finally {
        this.chartsLoading = false;
      }
    },

    async _renderBatch(jobs) {
      const settled = await Promise.allSettled(jobs.map((j) => j.req));
      await this.$nextTick();
      const renders = [];
      settled.forEach((r, i) => {
        if (r.status === "fulfilled") {
          const job = jobs[i];
          const fig = job.layoutPatch
            ? {
                ...r.value,
                layout: { ...(r.value.layout || {}), ...job.layoutPatch },
              }
            : r.value;
          renders.push(this.renderPlot(job.id, fig, job.config || {}));
        } else {
          console.warn(
            `Wykres ${jobs[i].id} nie załadowany:`,
            r.reason?.message,
          );
        }
      });
      await Promise.all(renders);
    },

    async _loadOperationalCharts() {
      const operationalDashboard = await this.fetchChart(
        "/dashboard-operational",
        { margin_threshold: this.operationalMarginThreshold },
      );
      this.waterfallZoomed = false;
      await this._renderBatch([
        {
          id: "op-chart-waterfall",
          req: this.fetchChart("/waterfall-profitability"),
        },
      ]);
      const waterfallEl = document.getElementById("op-chart-waterfall");
      if (
        waterfallEl &&
        !waterfallEl.__waterfallRelayoutBound &&
        waterfallEl.on
      ) {
        waterfallEl.on("plotly_relayout", (eventData) => {
          if (eventData["xaxis.autorange"] || eventData["yaxis.autorange"]) {
            this.waterfallZoomed = false;
          } else if (
            eventData["xaxis.range[0]"] !== undefined ||
            eventData["xaxis.range"] !== undefined
          ) {
            this.waterfallZoomed = true;
          }
        });
        waterfallEl.__waterfallRelayoutBound = true;
      }
      await this.renderPlot("op-chart-sla", operationalDashboard.left);
      await this.renderPlot("op-chart-mix", operationalDashboard.right);
    },

    async reloadOperationalKpis() {
      const threshold = Math.min(
        100,
        Math.max(0, this.toNumber(this.operationalMarginThreshold)),
      );
      this.operationalMarginThreshold = threshold;
      const operationalDashboard = await this.fetchChart(
        "/dashboard-operational",
        { margin_threshold: threshold },
      );
      await this.renderPlot("op-chart-sla", operationalDashboard.left);
      await this.renderPlot("op-chart-mix", operationalDashboard.right);
    },

    async _loadManagerCharts() {
      const managerDashboardPromise = this.fetchChart("/dashboard-manager");
      await this._renderBatch([
        {
          id: "mgr-chart-stacked",
          req: this.fetchChart("/stacked-revenue-cost-top10", {
            top_n: this.top10N,
            sort_by: this.zyskSort,
          }),
          layoutPatch: { dragmode: false },
          config: this._frozenConfig(),
        },
        {
          id: "mgr-chart-variance",
          req: this.fetchChart("/margin-variance", {
            top_n: this.varianceTopN,
            sort_by: this.varianceSort,
          }),
          layoutPatch: { dragmode: false },
          config: this._frozenConfig(),
        },
      ]);
      const managerDashboard = await managerDashboardPromise;
      const split = this.splitManagerDashboard(managerDashboard);
      await this.renderPlot("mgr-chart-margin-trend", split.trend);
      await this.renderPlot("mgr-chart-team-efficiency", split.team);
      [
        { id: "mgr-chart-margin-trend", flag: "trendZoomed" },
        { id: "mgr-chart-team-efficiency", flag: "teamEfficiencyZoomed" },
      ].forEach(({ id, flag }) => {
        const el = document.getElementById(id);
        if (!el || el[`__${id}RelayoutBound`] || !el.on) return;
        el.on("plotly_relayout", (eventData) => {
          if (eventData["xaxis.autorange"] || eventData["yaxis.autorange"]) {
            this[flag] = false;
          } else if (
            eventData["xaxis.range[0]"] !== undefined ||
            eventData["xaxis.range"] !== undefined
          ) {
            this[flag] = true;
          }
        });
        el[`__${id}RelayoutBound`] = true;
      });
      if (this.selectedServiceId) await this.runProjection();
    },

    async toggleHeatmapMode() {
      const nextMode =
        this.heatmapMode === "clients" ? "departments" : "clients";
      await this.setHeatmapMode(nextMode);
    },

    async setHeatmapMode(mode) {
      if (mode !== "clients" && mode !== "departments") return;
      if (mode === this.heatmapMode) return;
      this.heatmapMode = mode;
      this.heatmapClientPage = this.heatmapPagesByMode[this.heatmapMode] || 1;
      await this.loadExecutiveHeatmap();
    },

    async loadExecutiveHeatmap() {
      const params = { heatmap_mode: this.heatmapMode };
      this.heatmapClientPage = Math.min(
        this.heatmapClientPage,
        this.heatmapClientTotalPages,
      );
      params.heatmap_page = this.heatmapClientPage;
      const execDashboard = await this.fetchChart(
        "/dashboard-executive",
        params,
      );
      const split = this.splitExecutiveDashboard(execDashboard);
      if (split.pageMeta) {
        this.heatmapPageMeta = {
          currentPage: split.pageMeta.currentPage || this.heatmapClientPage,
          totalPages: split.pageMeta.totalPages || 1,
          totalItems: split.pageMeta.totalItems || 0,
          pageSize:
            split.pageMeta.pageSize ||
            (this.heatmapMode === "clients" ? 25 : 10),
        };
        this.heatmapClientPage = this.heatmapPageMeta.currentPage;
        this.heatmapPagesByMode[this.heatmapMode] = this.heatmapClientPage;
      }
      this.heatmapZoomed = false;
      await this.renderPlot("exec-chart-heatmap", split.heatmap);
      const heatmapEl = document.getElementById("exec-chart-heatmap");
      if (heatmapEl && !heatmapEl.__heatmapRelayoutBound && heatmapEl.on) {
        heatmapEl.on("plotly_relayout", (eventData) => {
          if (eventData["xaxis.autorange"] || eventData["yaxis.autorange"]) {
            this.heatmapZoomed = false;
          } else if (
            eventData["xaxis.range[0]"] !== undefined ||
            eventData["xaxis.range"] !== undefined
          ) {
            this.heatmapZoomed = true;
          }
        });
        heatmapEl.__heatmapRelayoutBound = true;
      }
    },

    async changeHeatmapClientPage(delta) {
      const nextPage = Math.min(
        this.heatmapClientTotalPages,
        Math.max(1, this.heatmapClientPage + delta),
      );
      if (nextPage === this.heatmapClientPage) return;
      this.heatmapClientPage = nextPage;
      this.heatmapPagesByMode[this.heatmapMode] = nextPage;
      await this.loadExecutiveHeatmap();
    },

    async setHeatmapClientPage(page) {
      const nextPage = Math.min(
        this.heatmapClientTotalPages,
        Math.max(1, Math.round(this.toNumber(page))),
      );
      if (nextPage === this.heatmapClientPage) return;
      this.heatmapClientPage = nextPage;
      this.heatmapPagesByMode[this.heatmapMode] = nextPage;
      await this.loadExecutiveHeatmap();
    },

    async _loadExecutiveCharts() {
      const execDashboard = await this.fetchChart("/dashboard-executive", {
        heatmap_mode: this.heatmapMode,
        ...(this.heatmapMode === "clients"
          ? { heatmap_page: this.heatmapClientPage }
          : {}),
      });
      const split = this.splitExecutiveDashboard(execDashboard);
      if (split.pageMeta) {
        this.heatmapPageMeta = {
          currentPage: split.pageMeta.currentPage || this.heatmapClientPage,
          totalPages: split.pageMeta.totalPages || 1,
          totalItems: split.pageMeta.totalItems || 0,
          pageSize:
            split.pageMeta.pageSize ||
            (this.heatmapMode === "clients" ? 25 : 10),
        };
        this.heatmapClientPage = this.heatmapPageMeta.currentPage;
      }
      await this.loadExecutiveUtilizationBranches();
      await this.loadExecutiveUtilizationChart();
      this.heatmapZoomed = false;
      await this.renderPlot("exec-chart-heatmap", split.heatmap);
      const heatmapEl = document.getElementById("exec-chart-heatmap");
      if (heatmapEl && !heatmapEl.__heatmapRelayoutBound && heatmapEl.on) {
        heatmapEl.on("plotly_relayout", (eventData) => {
          if (eventData["xaxis.autorange"] || eventData["yaxis.autorange"]) {
            this.heatmapZoomed = false;
          } else if (
            eventData["xaxis.range[0]"] !== undefined ||
            eventData["xaxis.range"] !== undefined
          ) {
            this.heatmapZoomed = true;
          }
        });
        heatmapEl.__heatmapRelayoutBound = true;
      }
      await this.renderPlot("exec-chart-scatter", split.scatter);
      const scatterEl = document.getElementById("exec-chart-scatter");
      if (scatterEl && !scatterEl.__scatterRelayoutBound && scatterEl.on) {
        scatterEl.on("plotly_relayout", (eventData) => {
          if (eventData["xaxis.autorange"] || eventData["yaxis.autorange"]) {
            this.scatterZoomed = false;
          } else if (
            eventData["xaxis.range[0]"] !== undefined ||
            eventData["xaxis.range"] !== undefined
          ) {
            this.scatterZoomed = true;
          }
        });
        scatterEl.__scatterRelayoutBound = true;
      }
    },

    async loadExecutiveUtilizationBranches() {
      const figure = await this.fetchJson(
        this.buildChartUrl("/stacked-utilization-branches"),
      );
      this.utilizationBranches = figure.branches || [];
      if (
        this.utilizationBranch &&
        !this.utilizationBranches.includes(this.utilizationBranch)
      ) {
        this.utilizationBranch = "";
        this.utilizationDrill = { userId: null, userName: "" };
      }
    },

    async loadExecutiveUtilizationChart() {
      const params = {};
      if (this.utilizationDrill.userId)
        params.drill_user_id = this.utilizationDrill.userId;
      if (this.utilizationBranch) params.branch = this.utilizationBranch;
      if (this.utilizationSort) params.sort_by = this.utilizationSort;
      if (!this.utilizationDrill.userId)
        params.utilization_page = this.utilizationPage;
      const figure = await this.fetchChart("/stacked-utilization", params);
      const meta = figure?.layout?.meta || {};
      if (!this.utilizationDrill.userId) {
        this.utilizationPageSize = this.toNumber(meta.page_size) || 15;
        this.utilizationTotalWorkers = this.toNumber(meta.total_workers) || 0;
        this.utilizationPage = Math.min(
          Math.max(1, this.utilizationPage),
          this.toNumber(meta.total_pages) || 1,
        );
      }
      // Tylko eksport PNG; zoom/pan/scroll/double-click zablokowane (drill-down klikiem zostaje).
      if (figure && figure.layout) figure.layout.dragmode = false;
      await this.renderPlot("exec-chart-utilization", figure, {
        scrollZoom: false,
        doubleClick: false,
        modeBarButtonsToRemove: [
          "zoom2d",
          "pan2d",
          "zoomIn2d",
          "zoomOut2d",
          "autoScale2d",
          "resetScale2d",
          "select2d",
          "lasso2d",
        ],
      });
      const el = document.getElementById("exec-chart-utilization");
      if (!el || el.__utilizationClickBound || !el.on) return;
      el.on("plotly_click", (event) => {
        if (this.utilizationDrill.userId) return;
        const point = event?.points?.[0];
        const userId = point?.customdata?.[0];
        const userName = point?.customdata?.[1] || point?.x;
        if (userId != null) {
          this.drillExecutiveUtilization(userId, userName);
        }
      });
      el.__utilizationClickBound = true;
    },

    async drillExecutiveUtilization(userId, userName) {
      this.utilizationDrill = {
        userId: Number(userId),
        userName: String(userName || `Pracownik ${userId}`),
      };
      await this.loadExecutiveUtilizationChart();
    },

    async changeExecutiveUtilizationBranch() {
      this.utilizationDrill = { userId: null, userName: "" };
      this.utilizationPage = 1;
      await this.loadExecutiveUtilizationChart();
    },

    async changeExecutiveUtilizationSort() {
      this.utilizationPage = 1;
      await this.loadExecutiveUtilizationChart();
    },

    async changeExecutiveUtilizationPage(delta) {
      if (this.utilizationDrill.userId) return;
      const nextPage = Math.min(
        this.utilizationTotalPages,
        Math.max(1, this.utilizationPage + delta),
      );
      if (nextPage === this.utilizationPage) return;
      this.utilizationPage = nextPage;
      await this.loadExecutiveUtilizationChart();
    },

    resetWaterfallZoom() {
      const el = document.getElementById("op-chart-waterfall");
      if (el && window.Plotly) {
        Plotly.relayout(el, {
          "xaxis.autorange": true,
          "yaxis.autorange": true,
        });
      }
      this.waterfallZoomed = false;
    },

    resetHeatmapZoom() {
      const el = document.getElementById("exec-chart-heatmap");
      if (el && window.Plotly) {
        Plotly.relayout(el, {
          "xaxis.autorange": true,
          "yaxis.autorange": true,
        });
      }
      this.heatmapZoomed = false;
    },

    resetTrendZoom() {
      const el = document.getElementById("mgr-chart-margin-trend");
      if (el && window.Plotly) {
        Plotly.relayout(el, {
          "xaxis.autorange": true,
          "yaxis.autorange": true,
        });
      }
      this.trendZoomed = false;
    },

    resetTeamEfficiencyZoom() {
      const el = document.getElementById("mgr-chart-team-efficiency");
      if (el && window.Plotly) {
        Plotly.relayout(el, {
          "xaxis.autorange": true,
          "yaxis.autorange": true,
        });
      }
      this.teamEfficiencyZoomed = false;
    },

    resetScatterZoom() {
      const el = document.getElementById("exec-chart-scatter");
      if (el && window.Plotly) {
        Plotly.relayout(el, {
          "xaxis.autorange": true,
          "yaxis.autorange": true,
        });
      }
      this.scatterZoomed = false;
    },

    async resetExecutiveUtilizationDrill() {
      if (!this.utilizationDrill.userId) return;
      this.utilizationDrill = { userId: null, userName: "" };
      await this.loadExecutiveUtilizationChart();
    },

    sortManagerBy(col) {
      if (this.managerSort.col === col) {
        this.managerSort.dir = this.managerSort.dir === "asc" ? "desc" : "asc";
      } else {
        this.managerSort = { col, dir: "desc" };
      }
    },
    sortIcon(col) {
      if (this.managerSort.col !== col) return "↕";
      return this.managerSort.dir === "asc" ? "↑" : "↓";
    },
    sortRiskBy(col) {
      if (this.riskSort.col === col) {
        this.riskSort.dir = this.riskSort.dir === "asc" ? "desc" : "asc";
      } else {
        this.riskSort = { col, dir: "desc" };
      }
      this.riskTablePage = 1;
    },
    riskSortIcon(col) {
      if (this.riskSort.col !== col) return "↕";
      return this.riskSort.dir === "asc" ? "↑" : "↓";
    },

    async reloadTop10() {
      const fig = await this.fetchChart("/stacked-revenue-cost-top10", {
        top_n: this.top10N,
        sort_by: this.zyskSort,
      });
      await this.renderPlot(
        "mgr-chart-stacked",
        { ...fig, layout: { ...fig.layout, dragmode: false } },
        this._frozenConfig(),
      );
    },
    async reloadVariance() {
      const fig = await this.fetchChart("/margin-variance", {
        top_n: this.varianceTopN,
        sort_by: this.varianceSort,
      });
      await this.renderPlot(
        "mgr-chart-variance",
        { ...fig, layout: { ...fig.layout, dragmode: false } },
        this._frozenConfig(),
      );
    },

    async runProjection() {
      if (!this.selectedServiceId) return;
      this.projectionLoading = true;
      try {
        const payload = {
          service_id: this.selectedServiceId,
          monthly_hours: this.toNumber(this.projectionForm.monthly_hours),
          monthly_units: this.toNumber(this.projectionForm.monthly_units),
          people: this.toNumber(this.projectionForm.people),
          years: Math.max(
            1,
            Math.min(10, Math.round(this.toNumber(this.projectionForm.years))),
          ),
          annual_cost_growth_pct: this.toNumber(
            this.projectionForm.annual_cost_growth_pct,
          ),
          annual_price_growth_pct: this.toNumber(
            this.projectionForm.annual_price_growth_pct,
          ),
          target_margin_pct: this.toNumber(
            this.projectionForm.target_margin_pct,
          ),
        };
        this.projectionResult = await this.fetchJson(
          `${this.apiBaseUrl}/calculator/projection`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
        );
        await this.$nextTick();
        await this._renderProjectionChart();
      } catch (e) {
        this.chartsError = e.message || "Błąd predykcji.";
      } finally {
        this.projectionLoading = false;
      }
    },

    async _renderProjectionChart() {
      if (!this.projectionResult?.rows?.length) return;
      const rows = this.projectionResult.rows;
      const labels = rows.map((r) => `Rok ${r.year}`);
      const fig = {
        data: [
          {
            type: "scatter",
            mode: "lines+markers",
            name: "Koszt roczny",
            x: labels,
            y: rows.map((r) => this.toNumber(r.annual_cost)),
            line: { color: "#2f7dca", width: 3 },
          },
          {
            type: "scatter",
            mode: "lines+markers",
            name: "Wymagany przychód",
            x: labels,
            y: rows.map((r) => this.toNumber(r.required_revenue)),
            line: { color: "#ff6a1a", width: 3 },
          },
          {
            type: "scatter",
            mode: "lines+markers",
            name: "Scenariusz ceny klienta",
            x: labels,
            y: rows.map((r) => this.toNumber(r.suggested_revenue)),
            line: { color: "#6d4ce6", width: 3, dash: "dot" },
          },
        ],
        layout: {
          template: "plotly_white",
          paper_bgcolor: "rgba(0,0,0,0)",
          plot_bgcolor: "#f7f6fb",
          legend: {
            orientation: "h",
            yanchor: "bottom",
            y: 1.12,
            xanchor: "left",
            x: 0,
          },
          margin: { l: 90, r: 40, t: 20, b: 50 },
          separators: ". ",
          xaxis: { automargin: true, ticklabelstandoff: 8 },
          yaxis: {
            title: { text: "PLN / rok", standoff: 20 },
            automargin: true,
            ticklabelstandoff: 8,
            tickformat: ",.0f",
            ticksuffix: " zł",
          },
        },
      };
      await this.renderPlot("mgr-chart-projection", fig);
    },
  },

  async mounted() {
    await Promise.all([this.loadCoreData(), this.loadCatalog()]);
    await this.loadViewCharts("operational");
  },

  template: `
    <div @click.self="closeClientDropdown">

      <!-- NAGŁÓWEK + NAWIGACJA WIDOKÓW -->
      <header class="site-header">
        <div class="header-inner">
          <div class="brand">
            <span class="brand-mark"></span>
            <span>Moduł Rentowności</span>
          </div>
          <nav class="view-nav">
            <button
              type="button"
              class="filters-toggle-btn"
              :class="{ active: filtersBarVisible }"
              @click="toggleFiltersBar"
              :aria-expanded="filtersBarVisible"
              aria-controls="global-filters-bar"
            >
              {{ filtersBarVisible ? 'Ukryj filtry' : 'Pokaż filtry' }}
            </button>
            <button :class="['view-tab', { active: currentView === 'operational' }]" @click="switchView('operational')">
             Operacyjny
            </button>
            <button :class="['view-tab', { active: currentView === 'manager' }]" @click="switchView('manager')">
             Managerski
            </button>
            <button :class="['view-tab', { active: currentView === 'executive' }]" @click="switchView('executive')">
               Zarządczy
            </button>
          </nav>
        </div>
      </header>

      <!-- PASEK FILTRÓW - okres i klient, widoczny na wszystkich widokach -->
      <div id="global-filters-bar" class="filter-bar" :class="{ collapsed: !filtersBarVisible }">
        <div class="filter-bar-inner">
          <div class="filter-group">
            <label class="filter-label">Okres od</label>
            <input type="date" class="input compact" v-model="filters.periodStart" />
          </div>
          <div class="filter-group">
            <label class="filter-label">Okres do</label>
            <input type="date" class="input compact" v-model="filters.periodEnd" />
          </div>
          <div class="filter-group filter-group-wide">
            <label class="filter-label">Filtr klienta</label>
            <div class="multiselect" :class="{ open: clientDropdownOpen }">
              <button
                type="button"
                class="multiselect-trigger"
                @click.stop="toggleClientDropdown"
              >
                <span>{{ pendingClientsLabel }}</span>
                <span class="select-chevron">{{ clientDropdownOpen ? '▲' : '▼' }}</span>
              </button>
              <div v-show="clientDropdownOpen" class="multiselect-dropdown" @click.stop>
                <div class="multiselect-search-wrap">
                  <input
                    type="search"
                    class="input compact multiselect-search-input"
                    v-model="clientSearch"
                    placeholder="Szukaj klienta..."
                  />
                </div>
                <div class="multiselect-options">
                  <label
                    v-for="opt in filteredClientOptions"
                    :key="opt.value"
                    class="multiselect-option"
                  >
                    <input type="checkbox" :value="opt.value" v-model="filters.customerIds" />
                    <span class="multiselect-option-label">{{ opt.label }}</span>
                  </label>
                  <p v-if="!filteredClientOptions.length" class="multiselect-empty">Brak wyników</p>
                </div>
                <div class="multiselect-footer">
                  <span class="multiselect-count" v-if="filters.customerIds.length">
                    Zaznaczono: {{ filters.customerIds.length }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Chipsy zastosowanych filtrów -->
        <div class="active-filters-row" v-if="activeFilterChips.length">
          <div class="active-filters-inner">
            <span class="active-filters-label">Aktywne:</span>
            <button
              v-for="chip in activeFilterChips"
              :key="chip.key"
              class="filter-chip"
              @click="clearFilter(chip.key)"
              :title="'Kliknij, aby usunąć: ' + chip.text"
            >
              {{ chip.text }} <span class="chip-remove">×</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Komunikaty błędów -->
      <div class="status-bar" v-if="error || chartsError">
        <p class="status-note error" v-if="error">{{ error }}</p>
        <p class="status-note error" v-if="chartsError">{{ chartsError }}</p>
      </div>

      <div
        class="toast"
        :class="[toast.visible ? 'show' : '', 'toast-' + toast.variant]"
        role="status"
        aria-live="polite"
      >
        <span class="toast-message">{{ toast.message }}</span>
      </div>


      <!-- ═══════════════════════════════════════════════════════ -->
      <!-- WIDOK OPERACYJNY                                        -->
      <!-- ═══════════════════════════════════════════════════════ -->
      <main v-show="currentView === 'operational'" class="view-section">

        <div class="view-header">
          <h2 class="view-title">Widok Operacyjny</h2>
          <p class="view-desc">Bieżące wykonanie: koszty robocizny, godziny, SLA i struktura usług</p>
        </div>

        <!-- KPI -->
        <div class="kpi-strip">
          <article
            v-for="kpi in operationalKpis"
            :key="kpi.label"
            :class="['card', 'kpi-tile', kpiClass(kpi.color)]"
          >
            <span class="kpi-label">{{ kpi.label }}</span>
            <strong class="kpi-value">{{ kpi.value }}</strong>
            <small v-if="kpi.sub" class="kpi-sub">{{ kpi.sub }}</small>
          </article>
        </div>

        <!-- Waterfall -->
        <article class="card panel chart-panel waterfall-full">
          <div class="chart-header-row">
            <div>
              <h3>Kaskadowy rozkład rentowności</h3>
              <p class="panel-desc">Przychód minus koszty robocizny per dział - wynik to marża brutto.</p>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <button
                v-if="waterfallZoomed"
                type="button"
                class="cta compact"
                @click="resetWaterfallZoom"
                aria-label="Resetuj widok wykresu"
              >&#x21BA; Resetuj</button>
              <div
                :class="['chart-scope-pill', appliedScopeLabel.type === 'client' ? 'chart-scope-client' : 'chart-scope-all']"
              >
                <span>{{ appliedScopeLabel.type === 'client' ? '' : '' }}</span>
                {{ appliedScopeLabel.text }}
              </div>
            </div>
          </div>
          <div id="op-chart-waterfall" class="plotly-container compact-plot"></div>
        </article>

        <!-- Dashboard operacyjny -->
        <div class="operational-dashboard-grid">
          <article class="card panel chart-panel operational-left-panel">
            <div class="chart-header-row">
              <div>
                <h3>Wskaźniki rentowności operacyjnej</h3>
                <p class="panel-desc">Koszt/przychód, % klientów z marżą ≥ próg, średni rabat.</p>
              </div>
              <div class="operational-kpi-controls">
                <label class="kpi-threshold-field">
                  <span class="filter-label">Min. marża (%)</span>
                  <input
                    class="input narrow"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    v-model.number="operationalMarginThreshold"
                    @change="reloadOperationalKpis"
                  />
                </label>
                <div
                  :class="['chart-scope-pill', appliedScopeLabel.type === 'client' ? 'chart-scope-client' : 'chart-scope-all']"
                >
                  <span>{{ appliedScopeLabel.type === 'client' ? '' : '' }}</span>
                  {{ appliedScopeLabel.text }}
                </div>
              </div>
            </div>
            <div id="op-chart-sla" class="plotly-container compact-plot"></div>
          </article>

          <article class="card panel chart-panel operational-right-panel">
            <div class="chart-header-row">
              <div>
                <h3>Billable / non-billable</h3>
              </div>
              <div
                :class="['chart-scope-pill', appliedScopeLabel.type === 'client' ? 'chart-scope-client' : 'chart-scope-all']"
              >
                <span>{{ appliedScopeLabel.type === 'client' ? '' : '' }}</span>
                {{ appliedScopeLabel.text }}
              </div>
            </div>
            <div id="op-chart-mix" class="plotly-container compact-plot"></div>
          </article>
        </div>

        <!-- Dwie kolumny: tabela klientów + bary usług -->
        <div class="overview-grid worker-focused">
          <article class="card panel top-clients-card">
            <h3>Top klienci według przychodu</h3>
            <table class="data-table compact-table">
              <thead>
                <tr><th>#</th><th>Klient</th><th>Przychód</th><th>Koszt</th><th>Marża</th></tr>
              </thead>
              <tbody>
                <tr v-for="(row, idx) in topClientsRows" :key="row.key">
                  <td class="col-rank">{{ idx + 1 }}</td>
                  <td><strong>{{ row.label }}</strong></td>
                  <td>{{ formatCurrency(row.revenue_net) }}</td>
                  <td>{{ formatCurrency(row.total_cost) }}</td>
                  <td><span :class="['badge', marginBadge(row.margin_pct)]">{{ formatPercent(row.margin_pct, 1) }}</span></td>
                </tr>
                <tr v-if="!topClientsRows.length">
                  <td colspan="5" class="empty-row">Brak danych</td>
                </tr>
              </tbody>
            </table>
          </article>

          <article class="card panel">
            <h3>Najbardziej kosztowne usługi</h3>
            <p class="panel-desc">Ranking usług według łącznych kosztów robocizny.<br /><br /></p>
            <div class="fake-bars">
              <div v-for="row in topServiceBars" :key="row.label" class="fake-bar-row">
                <span class="fake-bar-label" :title="row.label">{{ row.label }}</span>
                <div class="fake-bar"><i :style="{ width: row.pct + '%' }"></i></div>
                <strong class="fake-bar-value">{{ formatCurrency(row.value) }}</strong>
              </div>
              <p v-if="!topServiceBars.length" class="empty-row">Brak danych</p>
            </div>
          </article>
        </div>

      </main>


      <!-- ═══════════════════════════════════════════════════════ -->
      <!-- WIDOK MANAGERSKI                                        -->
      <!-- ═══════════════════════════════════════════════════════ -->
      <main v-show="currentView === 'manager'" class="view-section">

        <div class="view-header">
          <h2 class="view-title">Widok Managerski</h2>
          <p class="view-desc">Portfel klientów, trendy marży, porównania planów z realizacją</p>
        </div>

        <!-- KPI -->
        <div class="kpi-strip">
          <article v-for="kpi in managerKpis" :key="kpi.label" :class="['card', 'kpi-tile', kpiClass(kpi.color)]">
            <span class="kpi-label">{{ kpi.label }}</span>
            <strong class="kpi-value">{{ kpi.value }}</strong>
            <small v-if="kpi.sub" class="kpi-sub">{{ kpi.sub }}</small>
          </article>
        </div>

        <!-- Dwa wykresy obok -->
        <div class="two-col-charts">
          <article class="card panel chart-panel">
            <div class="chart-header-row">
              <div>
                <h3>Zysk</h3>
                <p class="panel-desc">Różnica przychodu netto i kosztu całkowitego na klienta.</p>
              </div>
              <div
                :class="['chart-scope-pill', appliedScopeLabel.type === 'client' ? 'chart-scope-client' : 'chart-scope-all']"
              >
                <span>{{ appliedScopeLabel.type === 'client' ? '' : '' }}</span>
                {{ appliedScopeLabel.text }}
              </div>
            </div>
            <div class="chart-filter-row">
              <div class="filter-group filter-topn">
                <label class="filter-label">TOP N</label>
                <div class="select-wrap">
                  <select class="select compact" v-model.number="top10N" @change="reloadTop10">
                    <option v-for="n in topNOptions" :key="n" :value="n">{{ n }}</option>
                  </select>
                </div>
              </div>
              <div class="filter-group">
                <label class="filter-label">Sortuj wg</label>
                <div class="select-wrap">
                  <select class="select compact" v-model="zyskSort" @change="reloadTop10">
                    <option v-for="opt in zyskSortOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                </div>
              </div>
            </div>
            <div id="mgr-chart-stacked" class="plotly-container compact-plot"></div>
          </article>
          <article class="card panel chart-panel">
            <div class="chart-header-row">
              <div>
                <h3>Odchylenia marży: plan vs realizacja</h3>
                <p class="panel-desc">Wpływ rabatów na marżę rzeczywistą względem planowanej.</p>
              </div>
              <div
                :class="['chart-scope-pill', appliedScopeLabel.type === 'client' ? 'chart-scope-client' : 'chart-scope-all']"
              >
                <span>{{ appliedScopeLabel.type === 'client' ? '' : '' }}</span>
                {{ appliedScopeLabel.text }}
              </div>
            </div>
            <div class="chart-filter-row">
              <div class="filter-group filter-topn">
                <label class="filter-label">TOP N</label>
                <div class="select-wrap">
                  <select class="select compact" v-model.number="varianceTopN" @change="reloadVariance">
                    <option v-for="n in topNOptions" :key="n" :value="n">{{ n }}</option>
                  </select>
                </div>
              </div>
              <div class="filter-group">
                <label class="filter-label">Sortuj wg</label>
                <div class="select-wrap">
                  <select class="select compact" v-model="varianceSort" @change="reloadVariance">
                    <option v-for="opt in varianceSortOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                </div>
              </div>
            </div>
            <div id="mgr-chart-variance" class="plotly-container compact-plot"></div>
          </article>
        </div>

        <!-- Manager dashboard -->
        <div class="two-col-charts">
          <article class="card panel chart-panel">
            <div class="chart-header-row">
              <div>
                <h3>Trend marży</h3>
                <p class="panel-desc">Miesięczny trend marży w czasie.</p>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <button
                  v-if="trendZoomed"
                  type="button"
                  class="cta compact"
                  @click="resetTrendZoom"
                  aria-label="Resetuj widok wykresu"
                >↺ Resetuj</button>
                <div
                  :class="['chart-scope-pill', appliedScopeLabel.type === 'client' ? 'chart-scope-client' : 'chart-scope-all']"
                >
                  <span>{{ appliedScopeLabel.type === 'client' ? '' : '' }}</span>
                  {{ appliedScopeLabel.text }}
                </div>
              </div>
            </div>
            <div id="mgr-chart-margin-trend" class="plotly-container compact-plot"></div>
          </article>
          <article class="card panel chart-panel">
            <div class="chart-header-row">
              <div>
                <h3>Efektywność zespołów</h3>
                <p class="panel-desc">Zależność wielkości zespołu od marży.</p>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <button
                  v-if="teamEfficiencyZoomed"
                  type="button"
                  class="cta compact"
                  @click="resetTeamEfficiencyZoom"
                  aria-label="Resetuj widok wykresu"
                >↺ Resetuj</button>
                <div
                  :class="['chart-scope-pill', appliedScopeLabel.type === 'client' ? 'chart-scope-client' : 'chart-scope-all']"
                >
                  <span>{{ appliedScopeLabel.type === 'client' ? '' : '' }}</span>
                  {{ appliedScopeLabel.text }}
                </div>
              </div>
            </div>
            <div id="mgr-chart-team-efficiency" class="plotly-container compact-plot"></div>
          </article>
        </div>

        <!-- Predykcja rentowności nowej umowy -->
        <article class="card panel chart-panel">
          <div class="chart-header-row">
            <div>
              <h3>Predykcja rentowności nowej umowy</h3>
              <p class="panel-desc">Wylicz wymaganą stawkę klienta utrzymującą rentowność przy założonym wzroście kosztów.</p>
            </div>
            <div class="chart-controls">
              <button type="button" class="cta compact billing-btn" @click="showBillingInfo">
                {{ projectionBillingLabel || 'Model rozliczenia' }}
              </button>
            </div>
          </div>
          <div class="predictor-grid">
            <div class="predictor-field predictor-service-field">
              <label class="input-label">Usługa</label>
              <div class="service-tree" role="tree">
                <div
                  v-for="row in treeRows"
                  :key="row.key"
                  class="tree-row"
                  :class="{ 'tree-leaf': row.leaf, 'tree-branch': !row.leaf, selected: row.leaf && row.serviceId === selectedServiceId, expanded: !row.leaf && treeExpanded[row.key] }"
                  :style="{ paddingLeft: (row.level * 20 + 10) + 'px' }"
                  role="treeitem"
                  :aria-expanded="row.leaf ? null : !!treeExpanded[row.key]"
                  :aria-selected="row.leaf ? (row.serviceId === selectedServiceId) : null"
                  @click="onTreeRowClick(row)"
                >
                  <span v-if="!row.leaf" class="tree-caret">▸</span>
                  <span v-else class="tree-bullet">•</span>
                  <span class="tree-label">{{ row.label }}</span>
                </div>
              </div>
              <span v-if="projectionBillingLabel" class="billing-model-badge">{{ projectionBillingLabel }}</span>
            </div>

            <div v-if="projectionShowHours" class="predictor-field">
              <label class="input-label">Godziny / m-c</label>
              <input class="input" type="number" min="0" step="1" v-model.number="projectionForm.monthly_hours" />
            </div>

            <div v-if="projectionShowUnits" class="predictor-field">
              <label class="input-label">{{ projectionUnitsLabel }}</label>
              <input class="input" type="number" min="0" step="1" v-model.number="projectionForm.monthly_units" />
            </div>

            <div class="predictor-field">
              <label class="input-label">Liczba osób</label>
              <input class="input" type="number" min="1" step="1" v-model.number="projectionForm.people" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Lata predykcji</label>
              <input class="input" type="number" min="1" max="10" step="1" v-model.number="projectionForm.years" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Wzrost kosztu % r/r</label>
              <input class="input" type="number" min="0" max="100" step="0.5" v-model.number="projectionForm.annual_cost_growth_pct" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Wzrost ceny % r/r</label>
              <input class="input" type="number" min="0" max="100" step="0.5" v-model.number="projectionForm.annual_price_growth_pct" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Docelowa marża %</label>
              <input class="input" type="number" min="0" max="90" step="0.5" v-model.number="projectionForm.target_margin_pct" />
            </div>
          </div>
          <div id="mgr-chart-projection" class="plotly-container compact-plot"></div>
          <p class="status-note" v-if="projectionResult">{{ projectionResult.assumptions }}</p>
          <div class="projection-table-wrap" v-if="projectionResult?.rows?.length">
            <table class="data-table compact-table">
              <thead>
                <tr><th>Rok</th><th>Koszt roczny</th><th>Wymagany przychód</th><th>Min. opłata / m-c</th><th>Scenariusz / m-c</th><th>Marża</th></tr>
              </thead>
              <tbody>
                <tr v-for="row in projectionResult.rows" :key="row.year">
                  <td><strong>{{ row.year }}</strong></td>
                  <td class="num-cell">{{ formatCurrency(row.annual_cost) }}</td>
                  <td class="num-cell">{{ formatCurrency(row.required_revenue) }}</td>
                  <td class="num-cell">{{ formatCurrency(row.required_monthly_fee) }}</td>
                  <td class="num-cell">{{ formatCurrency(row.suggested_monthly_fee) }}</td>
                  <td><span :class="['badge', marginBadge(row.projected_margin_pct)]">{{ formatPercent(row.projected_margin_pct) }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>

        <!-- Tabela klientów z lokalnymi filtrami -->
        <article class="card panel">
          <div class="table-toolbar">
            <div>
              <h3>Rentowność portfela - tabela szczegółowa</h3>
              <p class="panel-desc">
                Strona {{ managerTablePage }}/{{ managerTablePageCount }} —
                <strong>{{ managerTablePageRows.length }}</strong> z {{ managerTableRows.length }} pasujących ({{ filteredClients.length }} łącznie).
              </p>
            </div>
            <div class="table-local-filters">
              <!-- Status marży - filtr lokalny tabeli -->
              <div class="filter-group">
                <label class="filter-label">Status marży</label>
                <div class="select-wrap">
                  <select class="select compact" v-model="filters.contractStatus">
                    <option value="">Wszystkie</option>
                    <option value="good">Dobra (≥20%)</option>
                    <option value="risk">Zagrożeni (&lt;15%)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th :class="['sortable', { 'active-sort': managerSort.col === 'label' }]" @click="sortManagerBy('label')">Klient <span class="sort-icon">{{ sortIcon('label') }}</span></th>
                  <th :class="['sortable', { 'active-sort': managerSort.col === 'revenue_net' }]" @click="sortManagerBy('revenue_net')">Przychód netto <span class="sort-icon">{{ sortIcon('revenue_net') }}</span></th>
                  <th :class="['sortable', { 'active-sort': managerSort.col === 'total_cost' }]" @click="sortManagerBy('total_cost')">Koszt <span class="sort-icon">{{ sortIcon('total_cost') }}</span></th>
                  <th :class="['sortable', { 'active-sort': managerSort.col === 'margin_amount' }]" @click="sortManagerBy('margin_amount')">Marża PLN <span class="sort-icon">{{ sortIcon('margin_amount') }}</span></th>
                  <th :class="['sortable', { 'active-sort': managerSort.col === 'margin_pct' }]" @click="sortManagerBy('margin_pct')">Marża % <span class="sort-icon">{{ sortIcon('margin_pct') }}</span></th>
                  <th :class="['sortable', { 'active-sort': managerSort.col === 'status' }]" @click="sortManagerBy('status')">Status <span class="sort-icon">{{ sortIcon('status') }}</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in managerTablePageRows" :key="row.key">
                  <td><strong>{{ row.label }}</strong></td>
                  <td class="num-cell">{{ formatCurrency(row.revenue_net) }}</td>
                  <td class="num-cell">{{ formatCurrency(row.total_cost) }}</td>
                  <td class="num-cell">{{ formatCurrency(toNumber(row.revenue_net) - toNumber(row.total_cost)) }}</td>
                  <td><span :class="['badge', marginBadge(row.margin_pct)]">{{ formatPercent(row.margin_pct, 1) }}</span></td>
                  <td>
                    <span v-if="toNumber(row.margin_pct) >= 20" class="badge badge-good">Dobra</span>
                    <span v-else-if="toNumber(row.margin_pct) >= 10" class="badge badge-warn">Obserwuj</span>
                    <span v-else class="badge badge-bad">Zagrożony</span>
                  </td>
                </tr>
                <tr v-if="!managerTableRows.length">
                  <td colspan="6" class="empty-row">Brak wyników dla wybranych filtrów.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="table-pagination" v-if="managerTablePageCount > 1">
            <button type="button" class="pagination-btn" :disabled="managerTablePage <= 1" @click="managerTablePage--">‹ Poprzednia</button>
            <span class="pagination-info">Strona {{ managerTablePage }} z {{ managerTablePageCount }}</span>
            <button type="button" class="pagination-btn" :disabled="managerTablePage >= managerTablePageCount" @click="managerTablePage++">Następna ›</button>
          </div>
        </article>

      </main>


      <!-- ═══════════════════════════════════════════════════════ -->
      <!-- WIDOK ZARZĄDCZY                                         -->
      <!-- ═══════════════════════════════════════════════════════ -->
      <main v-show="currentView === 'executive'" class="view-section">

        <div class="view-header">
          <h2 class="view-title">Widok Zarządczy</h2>
          <p class="view-desc">Portfel rentowności, mapa ryzyka i projekcje długoterminowe</p>
        </div>

        <div class="exec-kpi-strip">
          <article v-for="kpi in execKpis" :key="kpi.label" :class="['card', 'exec-kpi-tile', kpiClass(kpi.color)]">
            <span class="kpi-label">{{ kpi.label }}</span>
            <strong class="exec-kpi-value">{{ kpi.value }}</strong>
            <small v-if="kpi.sub" class="kpi-sub exec-kpi-sub">{{ kpi.sub }}</small>
          </article>
        </div>

        <div class="exec-stacked-charts">
          <article class="card panel chart-panel exec-chart-panel">
            <div class="chart-header-row">
              <div>
                <h3>Heatmapa rentowności portfela</h3>
                <p class="panel-desc">Zysk i strata per {{ heatmapMode === 'clients' ? 'klient' : 'dział' }} i miesiąc.</p>
              </div>
              <div class="dashboard-controls">
                <button
                  v-if="heatmapZoomed"
                  type="button"
                  class="cta compact"
                  @click="resetHeatmapZoom"
                  aria-label="Resetuj widok wykresu"
                >&#x21BA; Resetuj</button>
                <span class="chart-scope-pill">{{ heatmapClientPageLabel }}</span>
                <div class="heatmap-page-control">
                  <span class="heatmap-page-control-label">{{ heatmapMode === 'clients' ? 'Strona klientów' : 'Strona działów' }}</span>
                  <div class="heatmap-page-slider-wrap">
                    <input
                      type="range"
                      class="heatmap-page-slider"
                      :min="1"
                      :max="heatmapClientTotalPages"
                      step="1"
                      :value="heatmapClientPage"
                      :disabled="heatmapClientTotalPages <= 1"
                      @input="setHeatmapClientPage($event.target.value)"
                      :aria-label="(heatmapMode === 'clients' ? 'Strona klientów ' : 'Strona działów ') + heatmapClientPage + ' z ' + heatmapClientTotalPages"
                    />
                    <div class="heatmap-page-ticks" aria-hidden="true">
                      <button
                        v-for="tick in heatmapPageTickValues"
                        :key="tick"
                        type="button"
                        class="heatmap-page-tick"
                        :class="{ active: tick === heatmapClientPage }"
                        :title="'Strona ' + tick"
                        @click="setHeatmapClientPage(tick)"
                      ></button>
                    </div>
                  </div>
                  <span class="heatmap-page-control-value">{{ heatmapClientPage }} / {{ heatmapClientTotalPages }}</span>
                </div>
                <div class="heatmap-mode-switch" role="tablist" aria-label="Przełącz widok heatmapy">
                  <button
                    type="button"
                    class="heatmap-mode-option"
                    :class="{ active: heatmapMode === 'departments' }"
                    @click="setHeatmapMode('departments')"
                  >
                    Pokaż: działy
                  </button>
                  <button
                    type="button"
                    class="heatmap-mode-option"
                    :class="{ active: heatmapMode === 'clients' }"
                    @click="setHeatmapMode('clients')"
                  >
                    Pokaż: klientów
                  </button>
                </div>
              </div>
            </div>
            <div id="exec-chart-heatmap" class="plotly-container exec-plot"></div>
          </article>
          <article class="card panel chart-panel exec-chart-panel">
            <div class="chart-header-row">
              <div>
                <h3>Analiza rentowności usług: Przychód vs Koszty</h3>
                <p class="panel-desc">Oś X = koszty, oś Y = przychód, wielkość bąbla = zysk (przychód - koszty), kolor = zysk.</p>
              </div>
              <button
                v-if="scatterZoomed"
                type="button"
                class="cta compact"
                @click="resetScatterZoom"
                aria-label="Resetuj widok wykresu"
              >↺ Resetuj</button>
            </div>
            <div id="exec-chart-scatter" class="plotly-container exec-plot"></div>
          </article>
        </div>

        <article class="card panel chart-panel exec-chart-panel exec-chart-utilization-panel">
          <div class="chart-header-row">
            <div>
              <h3>{{ utilizationDrill.userId ? 'Szczegóły pracownika: ' + utilizationDrillLabel : 'Struktura czasu: pracownik → klient' }}</h3>
              <p class="panel-desc">
                {{ utilizationDrill.userId ? 'Drill-down do szczegółów usługi dla wybranego pracownika.' : 'Kliknij segment pracownika, aby zejść poziom niżej.' }}
                {{ utilizationBranch ? ' Wybrany oddział: ' + utilizationBranch + '.' : ' Oddział możesz wybrać z filtra po prawej.' }}
              </p>
            </div>
            <div class="utilization-controls">
              <div v-if="!utilizationDrill.userId" class="utilization-branch-field">
                <label class="input-label">Strona</label>
                <div class="dashboard-controls utilization-page-controls">
                  <span class="chart-scope-pill">{{ utilizationPageLabel }}</span>
                  <button
                    type="button"
                    class="cta compact"
                    @click="changeExecutiveUtilizationPage(-1)"
                    :disabled="!canGoUtilizationPrev"
                    aria-label="Poprzednia strona pracowników"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    class="cta compact"
                    @click="changeExecutiveUtilizationPage(1)"
                    :disabled="!canGoUtilizationNext"
                    aria-label="Następna strona pracowników"
                  >
                    →
                  </button>
                </div>
              </div>
              <div class="utilization-branch-field">
                <label class="input-label">Oddział pracownika</label>
                <div class="select-wrap utilization-branch-select">
                  <select
                    class="select compact"
                    v-model="utilizationBranch"
                    @change="changeExecutiveUtilizationBranch"
                  >
                    <option value="">Wszystkie oddziały</option>
                    <option v-for="branch in utilizationBranches" :key="branch" :value="branch">{{ branch }}</option>
                  </select>
                </div>
              </div>
              <div class="utilization-branch-field" v-if="!utilizationDrill.userId">
                <label class="input-label">Sortuj wg</label>
                <div class="select-wrap utilization-branch-select">
                  <select
                    class="select compact"
                    v-model="utilizationSort"
                    @change="changeExecutiveUtilizationSort"
                  >
                    <option v-for="opt in utilizationSortOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                </div>
              </div>
              <button v-if="utilizationDrill.userId" type="button" class="cta compact" @click="resetExecutiveUtilizationDrill">
                Wróć do wszystkich pracowników
              </button>
            </div>
          </div>
          <div id="exec-chart-utilization" class="plotly-container exec-plot"></div>
        </article>

        <article class="card panel" v-if="riskTableRows.length">
          <h3>Klienci wymagający uwagi - marża poniżej 15%</h3>
          <p class="panel-desc">
            Lista klientów z potencjalnym ryzykiem rentowności. Strona {{ riskTablePage }}/{{ riskTablePageCount }} —
            <strong>{{ riskTablePageRows.length }}</strong> z {{ riskTableRows.length }} klientów.
          </p>
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th :class="['sortable', { 'active-sort': riskSort.col === 'label' }]" @click="sortRiskBy('label')">Klient <span class="sort-icon">{{ riskSortIcon('label') }}</span></th>
                  <th :class="['sortable', { 'active-sort': riskSort.col === 'revenue_net' }]" @click="sortRiskBy('revenue_net')">Przychód netto <span class="sort-icon">{{ riskSortIcon('revenue_net') }}</span></th>
                  <th :class="['sortable', { 'active-sort': riskSort.col === 'total_cost' }]" @click="sortRiskBy('total_cost')">Koszt <span class="sort-icon">{{ riskSortIcon('total_cost') }}</span></th>
                  <th :class="['sortable', { 'active-sort': riskSort.col === 'margin_pct' }]" @click="sortRiskBy('margin_pct')">Marża % <span class="sort-icon">{{ riskSortIcon('margin_pct') }}</span></th>
                  <th :class="['sortable', { 'active-sort': riskSort.col === 'priority' }]" @click="sortRiskBy('priority')">Priorytet <span class="sort-icon">{{ riskSortIcon('priority') }}</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, idx) in riskTablePageRows" :key="row.key">
                  <td class="col-rank">{{ (riskTablePage - 1) * riskTablePageSize + idx + 1 }}</td>
                  <td><strong>{{ row.label }}</strong></td>
                  <td class="num-cell">{{ formatCurrency(row.revenue_net) }}</td>
                  <td class="num-cell">{{ formatCurrency(row.total_cost) }}</td>
                  <td><span :class="['badge', marginBadge(row.margin_pct)]">{{ formatPercent(row.margin_pct, 1) }}</span></td>
                  <td>
                    <span v-if="toNumber(row.margin_pct) < 0" class="priority-tag priority-critical">Krytyczny</span>
                    <span v-else-if="toNumber(row.margin_pct) < 5" class="priority-tag priority-high">Wysoki</span>
                    <span v-else class="priority-tag priority-medium">Średni</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="table-pagination" v-if="riskTablePageCount > 1">
            <button type="button" class="pagination-btn" :disabled="riskTablePage <= 1" @click="riskTablePage--">‹ Poprzednia</button>
            <span class="pagination-info">Strona {{ riskTablePage }} z {{ riskTablePageCount }}</span>
            <button type="button" class="pagination-btn" :disabled="riskTablePage >= riskTablePageCount" @click="riskTablePage++">Następna ›</button>
          </div>
        </article>

      </main>

    </div>
  `,
}).mount("#app");
