const { createApp } = Vue;

createApp({
  data() {
    return {
      apiBaseUrl: "http://localhost:8001/api/v1",
      chartsApiBaseUrl: "http://localhost:8001/api/charts",

      currentView: "operational",

      loading: false,
      error: "",
      chartsLoading: false,
      chartsError: "",

      // Stan pending (co jest w inputach, jeszcze niezastosowane)
      filters: {
        customerIds: [],
        periodStart: "",
        periodEnd: "",
        contractStatus: "",
      },

      // Stan zastosowany (co FAKTYCZNIE widać na wykresach i w KPI)
      // Aktualizowany dopiero po kliknięciu "Zastosuj filtry"
      appliedFilters: {
        customerIds: [],
        periodStart: "",
        periodEnd: "",
        contractStatus: "",
      },

      clientDropdownOpen: false,
      clientSearch: "",

      inflationRate: 0.5,
      inflationMonths: 12,

      clients: [],
      services: [],
      alerts: [],
      catalog: [],

      managerSort: { col: "revenue_net", dir: "desc" },
      managerSearch: "",

      projectionLoading: false,
      projectionResult: null,
      selectedServiceId: "",
      projectionForm: {
        monthly_hours: 160,
        monthly_units: 1,
        people: 1,
        years: 5,
        annual_cost_growth_pct: 6,
        annual_price_growth_pct: 3,
        target_margin_pct: 20,
      },

      chartsLoaded: { operational: false, manager: false, executive: false },
    };
  },

  computed: {
    customerOptions() {
      return this.clients.slice(0, 200).map((c) => ({ value: String(c.key), label: c.label }));
    },

    filteredClientOptions() {
      if (!this.clientSearch) return this.customerOptions;
      const q = this.clientSearch.toLowerCase();
      return this.customerOptions.filter((o) => o.label.toLowerCase().includes(q));
    },

    // Etykieta przycisku dropdownu (stan PENDING — co zaznaczono, ale nie zastosowano)
    pendingClientsLabel() {
      const ids = this.filters.customerIds;
      if (!ids.length) return "Wszyscy klienci";
      if (ids.length === 1) {
        const c = this.clients.find((c) => String(c.key) === ids[0]);
        return c?.label || `Klient ${ids[0]}`;
      }
      return `${ids.length} klientów`;
    },

    // Pilka zakresu przy wykresie (stan ZASTOSOWANY — co faktycznie widać na wykresie)
    appliedScopeLabel() {
      const ids = this.appliedFilters.customerIds;
      if (!ids.length) return { text: "Pełny portfel", type: "all" };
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
        chips.push({ key: "customerIds", text: c?.label || `Klient ${ids[0]}`, icon: "👤" });
      } else if (ids.length > 1) {
        chips.push({ key: "customerIds", text: `${ids.length} klientów`, icon: "👤" });
      }
      if (this.appliedFilters.periodStart) {
        chips.push({ key: "periodStart", text: `Od: ${this.appliedFilters.periodStart}`, icon: "📅" });
      }
      if (this.appliedFilters.periodEnd) {
        chips.push({ key: "periodEnd", text: `Do: ${this.appliedFilters.periodEnd}`, icon: "📅" });
      }
      return chips;
    },

    // Czy filtry pending różnią się od zastosowanych (jest coś do zastosowania)
    hasUnappliedChanges() {
      const f = this.filters;
      const a = this.appliedFilters;
      return (
        JSON.stringify(f.customerIds.slice().sort()) !== JSON.stringify(a.customerIds.slice().sort()) ||
        f.periodStart !== a.periodStart ||
        f.periodEnd !== a.periodEnd
      );
    },

    // Jedyne źródło prawdy dla filtrowania klientów — ZAWSZE czyta z appliedFilters
    filteredClients() {
      const ids = this.appliedFilters.customerIds;
      if (!ids.length) return this.clients;
      return this.clients.filter((c) => ids.includes(String(c.key)));
    },

    operationalKpis() {
      const scope = this.filteredClients;
      const scopedAlerts = this.appliedFilters.customerIds.length
        ? this.alerts.filter((a) => this.appliedFilters.customerIds.includes(String(a.ref)))
        : this.alerts;
      const cost = scope.reduce((s, c) => s + this.toNumber(c.total_cost), 0);
      const rev = scope.reduce((s, c) => s + this.toNumber(c.revenue_net), 0);
      const margin = rev - cost;
      const marginPct = rev > 0 ? (margin / rev) * 100 : 0;
      return [
        { label: "Koszt całkowity", value: this.formatCurrency(cost), color: "blue" },
        { label: "Przychód netto", value: this.formatCurrency(rev), color: "orange" },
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
        .sort((a, b) => this.toNumber(b.revenue_net) - this.toNumber(a.revenue_net))
        .slice(0, 8);
    },

    topServiceBars() {
      const rows = [...this.services]
        .sort((a, b) => this.toNumber(b.total_cost) - this.toNumber(a.total_cost))
        .slice(0, 6);
      const max = Math.max(...rows.map((r) => this.toNumber(r.total_cost)), 1);
      return rows.map((r) => ({
        label: r.label,
        value: this.toNumber(r.total_cost),
        pct: (this.toNumber(r.total_cost) / max) * 100,
      }));
    },

    managerKpis() {
      const totalRev = this.clients.reduce((s, c) => s + this.toNumber(c.revenue_net), 0);
      const totalCost = this.clients.reduce((s, c) => s + this.toNumber(c.total_cost), 0);
      const avgMarginPct = totalRev > 0 ? ((totalRev - totalCost) / totalRev) * 100 : 0;
      const atRisk = this.clients.filter((c) => this.toNumber(c.margin_pct) < 15).length;
      return [
        {
          label: "Śr. marża portfela",
          value: this.formatPercent(avgMarginPct, 1),
          color: avgMarginPct >= 20 ? "green" : avgMarginPct >= 10 ? "yellow" : "red",
        },
        { label: "Łączny przychód netto", value: this.formatCurrency(totalRev), color: "orange" },
        { label: "Klientów w portfelu", value: String(this.clients.length), color: "blue" },
        {
          label: "Klientów zagrożonych",
          value: String(atRisk),
          sub: "marża < 15%",
          color: atRisk > 0 ? "red" : "green",
        },
      ];
    },

    managerTableRows() {
      let rows = [...this.clients];
      if (this.managerSearch) {
        const q = this.managerSearch.toLowerCase();
        rows = rows.filter((r) => String(r.label).toLowerCase().includes(q));
      }
      if (this.filters.contractStatus === "risk") {
        rows = rows.filter((r) => this.toNumber(r.margin_pct) < 15);
      } else if (this.filters.contractStatus === "good") {
        rows = rows.filter((r) => this.toNumber(r.margin_pct) >= 20);
      }
      const { col, dir } = this.managerSort;
      rows.sort((a, b) => {
        if (col === "label") {
          const diff = String(a.label || "").localeCompare(String(b.label || ""), "pl");
          return dir === "asc" ? diff : -diff;
        }
        const diff = this.toNumber(a[col]) - this.toNumber(b[col]);
        return dir === "asc" ? diff : -diff;
      });
      return rows;
    },

    execKpis() {
      const totalRev = this.clients.reduce((s, c) => s + this.toNumber(c.revenue_net), 0);
      const totalCost = this.clients.reduce((s, c) => s + this.toNumber(c.total_cost), 0);
      const margin = totalRev - totalCost;
      const marginPct = totalRev > 0 ? (margin / totalRev) * 100 : 0;
      const active = this.clients.filter((c) => this.toNumber(c.revenue_net) > 0).length;
      return [
        { label: "Przychód portfela", value: this.formatCurrency(totalRev), color: "orange" },
        { label: "Koszty operacyjne", value: this.formatCurrency(totalCost), color: "blue" },
        {
          label: "Marża brutto",
          value: this.formatCurrency(margin),
          sub: this.formatPercent(marginPct, 1),
          color: marginPct >= 20 ? "green" : marginPct >= 10 ? "yellow" : "red",
        },
        { label: "Klientów aktywnych", value: String(active), color: "blue" },
        {
          label: "Alerty otwarte",
          value: String(this.alerts.length),
          color: this.alerts.length > 5 ? "red" : "green",
        },
      ];
    },

    riskClients() {
      return [...this.clients]
        .filter((c) => this.toNumber(c.margin_pct) < 15)
        .sort((a, b) => this.toNumber(a.margin_pct) - this.toNumber(b.margin_pct))
        .slice(0, 10);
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
        { green: "kpi-green", red: "kpi-red", orange: "kpi-orange", blue: "kpi-blue", yellow: "kpi-yellow" }[
          color
        ] || ""
      );
    },

    async fetchJson(url, opts = {}) {
      const res = await fetch(url, opts);
      if (!res.ok) throw new Error(`API ${res.status}: ${url}`);
      return res.json();
    },
    async renderPlot(id, figure) {
      await this.$nextTick();
      const el = document.getElementById(id);
      if (!el || !window.Plotly) return;
      Plotly.react(el, figure.data || [], figure.layout || {}, { responsive: true, displaylogo: false });
    },
    buildChartUrl(path, extra = {}) {
      const p = new URLSearchParams();
      if (this.appliedFilters.periodStart) p.set("start_date", this.appliedFilters.periodStart);
      if (this.appliedFilters.periodEnd) p.set("end_date", this.appliedFilters.periodEnd);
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
      if (!this.clientDropdownOpen) this.clientSearch = "";
    },
    closeClientDropdown() {
      this.clientDropdownOpen = false;
      this.clientSearch = "";
    },
    applyClientFilter() {
      this.clientDropdownOpen = false;
      this.clientSearch = "";
      this.applyFilters();
    },
    clearClientFilter() {
      this.filters.customerIds = [];
      this.clientSearch = "";
    },

    async switchView(view) {
      this.currentView = view;
      if (!this.chartsLoaded[view]) {
        await this.loadViewCharts(view);
      }
    },

    async loadCoreData() {
      this.loading = true;
      this.error = "";
      try {
        const p = new URLSearchParams({ limit: 200 });
        if (this.appliedFilters.periodStart) p.set("start_date", this.appliedFilters.periodStart);
        if (this.appliedFilters.periodEnd) p.set("end_date", this.appliedFilters.periodEnd);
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
        this.error = e.message || "Błąd ładowania danych.";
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
      } catch (_) {}
    },

    async applyFilters() {
      // Kopiujemy filtry pending → zastosowane.
      // Od tego momentu appliedFilters = źródło prawdy dla wykresów, KPI i pilki zakresu.
      this.appliedFilters = {
        customerIds: [...this.filters.customerIds],
        periodStart: this.filters.periodStart,
        periodEnd: this.filters.periodEnd,
        contractStatus: this.filters.contractStatus,
      };
      this.chartsLoaded = { operational: false, manager: false, executive: false };
      await this.loadCoreData();
      await this.loadViewCharts(this.currentView);
    },

    clearFilter(key) {
      if (key === "customerIds") {
        this.filters.customerIds = [];
      } else {
        this.filters[key] = "";
      }
      this.applyFilters();
    },

    clearAllFilters() {
      this.filters = { customerIds: [], periodStart: "", periodEnd: "", contractStatus: "" };
      this.applyFilters();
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
        this.chartsError = e.message || "Błąd ładowania wykresów.";
      } finally {
        this.chartsLoading = false;
      }
    },

    async _renderBatch(jobs) {
      const settled = await Promise.allSettled(jobs.map((j) => j.req));
      await this.$nextTick();
      const renders = [];
      settled.forEach((r, i) => {
        if (r.status === "fulfilled") renders.push(this.renderPlot(jobs[i].id, r.value));
        else console.warn(`Wykres ${jobs[i].id} nie załadowany:`, r.reason?.message);
      });
      await Promise.all(renders);
    },

    async _loadOperationalCharts() {
      const ids = this.appliedFilters.customerIds;
      let waterfallExtra = {};
      if (ids.length === 1) {
        waterfallExtra.customer_id = Number.parseInt(ids[0], 10);
      } else if (ids.length > 1) {
        waterfallExtra.customer_ids = ids.join(",");
      }
      await this._renderBatch([
        { id: "op-chart-waterfall", req: this.fetchChart("/waterfall-profitability", waterfallExtra) },
        { id: "op-chart-dashboard", req: this.fetchChart("/dashboard-operational") },
        { id: "op-chart-bullet", req: this.fetchChart("/bullet-progress") },
        { id: "op-chart-sunburst", req: this.fetchChart("/sunburst-utilization") },
      ]);
    },

    async _loadManagerCharts() {
      await this._renderBatch([
        { id: "mgr-chart-stacked", req: this.fetchChart("/stacked-revenue-cost-top10") },
        { id: "mgr-chart-variance", req: this.fetchChart("/margin-variance") },
        { id: "mgr-chart-dashboard", req: this.fetchChart("/dashboard-manager") },
        {
          id: "mgr-chart-inflation",
          req: this.fetchChart("/inflation-simulation", {
            inflation_rate: this.inflationRate / 100,
            months: this.inflationMonths,
          }),
        },
      ]);
    },

    async _loadExecutiveCharts() {
      await this._renderBatch([{ id: "exec-chart-dashboard", req: this.fetchChart("/dashboard-executive") }]);
      if (this.selectedServiceId) await this.runProjection();
    },

    async refreshInflation() {
      try {
        const fig = await this.fetchChart("/inflation-simulation", {
          inflation_rate: this.inflationRate / 100,
          months: this.inflationMonths,
        });
        await this.renderPlot("mgr-chart-inflation", fig);
      } catch (_) {}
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

    async runProjection() {
      if (!this.selectedServiceId) return;
      this.projectionLoading = true;
      try {
        const payload = {
          service_id: this.selectedServiceId,
          monthly_hours: this.toNumber(this.projectionForm.monthly_hours),
          monthly_units: this.toNumber(this.projectionForm.monthly_units),
          people: this.toNumber(this.projectionForm.people),
          years: Math.max(1, Math.min(10, Math.round(this.toNumber(this.projectionForm.years)))),
          annual_cost_growth_pct: this.toNumber(this.projectionForm.annual_cost_growth_pct),
          annual_price_growth_pct: this.toNumber(this.projectionForm.annual_price_growth_pct),
          target_margin_pct: this.toNumber(this.projectionForm.target_margin_pct),
        };
        this.projectionResult = await this.fetchJson(`${this.apiBaseUrl}/calculator/projection`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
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
            type: "scatter", mode: "lines+markers", name: "Koszt roczny",
            x: labels, y: rows.map((r) => this.toNumber(r.annual_cost)),
            line: { color: "#2f7dca", width: 3 },
          },
          {
            type: "scatter", mode: "lines+markers", name: "Wymagany przychód",
            x: labels, y: rows.map((r) => this.toNumber(r.required_revenue)),
            line: { color: "#ff6a1a", width: 3 },
          },
          {
            type: "scatter", mode: "lines+markers", name: "Scenariusz ceny klienta",
            x: labels, y: rows.map((r) => this.toNumber(r.suggested_revenue)),
            line: { color: "#6d4ce6", width: 3, dash: "dot" },
          },
        ],
        layout: {
          template: "plotly_white",
          paper_bgcolor: "rgba(0,0,0,0)",
          plot_bgcolor: "#f7f6fb",
          legend: { orientation: "h", yanchor: "bottom", y: 1.12, xanchor: "left", x: 0 },
          margin: { l: 40, r: 20, t: 20, b: 40 },
          yaxis: { title: "PLN / rok" },
        },
      };
      await this.renderPlot("exec-chart-projection", fig);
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
            <button :class="['view-tab', { active: currentView === 'operational' }]" @click="switchView('operational')">
              <span class="tab-icon">⚙</span> Operacyjny
            </button>
            <button :class="['view-tab', { active: currentView === 'manager' }]" @click="switchView('manager')">
              <span class="tab-icon">📋</span> Managerski
            </button>
            <button :class="['view-tab', { active: currentView === 'executive' }]" @click="switchView('executive')">
              <span class="tab-icon">🏛</span> Zarządczy
            </button>
          </nav>
        </div>
      </header>

      <!-- PASEK FILTRÓW — tylko okres, widoczny na wszystkich widokach -->
      <div class="filter-bar">
        <div class="filter-bar-inner">
          <div class="filter-group">
            <label class="filter-label">Okres od</label>
            <input type="date" class="input compact" v-model="filters.periodStart" />
          </div>
          <div class="filter-group">
            <label class="filter-label">Okres do</label>
            <input type="date" class="input compact" v-model="filters.periodEnd" />
          </div>
          <div class="filter-actions">
            <button
              :class="['cta compact', { 'cta-pending': hasUnappliedChanges }]"
              @click="applyFilters"
              :disabled="loading || chartsLoading"
            >
              {{ loading || chartsLoading ? 'Ładowanie...' : (hasUnappliedChanges ? 'Zastosuj filtry ●' : 'Zastosuj filtry') }}
            </button>
            <button
              v-if="activeFilterChips.length"
              class="btn-secondary compact btn-clear-all"
              @click="clearAllFilters"
              :disabled="loading || chartsLoading"
            >
              Wyczyść ({{ activeFilterChips.length }})
            </button>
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
              {{ chip.icon }} {{ chip.text }} <span class="chip-remove">×</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Komunikaty błędów -->
      <div class="status-bar" v-if="error || chartsError">
        <p class="status-note error" v-if="error">{{ error }}</p>
        <p class="status-note error" v-if="chartsError">{{ chartsError }}</p>
      </div>


      <!-- ═══════════════════════════════════════════════════════ -->
      <!-- WIDOK OPERACYJNY                                        -->
      <!-- ═══════════════════════════════════════════════════════ -->
      <main v-show="currentView === 'operational'" class="view-section">

        <div class="view-header">
          <h2 class="view-title">Widok Operacyjny</h2>
          <p class="view-desc">Bieżące wykonanie: koszty robocizny, godziny, SLA i struktura usług</p>
        </div>

        <!-- FILTR KLIENTÓW — lokalny, wielokrotny wybór -->
        <div class="card client-filter-card">
          <div class="client-filter-row">
            <div class="client-filter-left">
              <span class="client-filter-title">Filtr klienta</span>
            </div>
            <div class="client-filter-right">
              <!-- Multi-select dropdown -->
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
                    <button class="btn-secondary compact" @click="clearClientFilter">
                      Wyczyść
                    </button>
                    <span class="multiselect-count" v-if="filters.customerIds.length">
                      Zaznaczono: {{ filters.customerIds.length }}
                    </span>
                    <button class="cta compact" @click="applyClientFilter">
                      Zastosuj
                    </button>
                  </div>
                </div>
              </div>

              <!-- Zaznaczone klienty jako tagi -->
              <div class="selected-clients-tags" v-if="appliedFilters.customerIds.length">
                <span
                  v-for="id in appliedFilters.customerIds"
                  :key="id"
                  class="client-tag"
                >
                  {{ clients.find(c => String(c.key) === id)?.label || id }}
                </span>
              </div>
              <span v-else class="no-filter-note">Brak filtra — widoczny pełny portfel</span>
            </div>
          </div>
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
              <p class="panel-desc">Przychód minus koszty robocizny per dział — wynik to marża brutto.</p>
            </div>
            <div
              :class="['chart-scope-pill', appliedScopeLabel.type === 'client' ? 'chart-scope-client' : 'chart-scope-all']"
            >
              <span>{{ appliedScopeLabel.type === 'client' ? '🔍' : '📊' }}</span>
              {{ appliedScopeLabel.text }}
            </div>
          </div>
          <div id="op-chart-waterfall" class="plotly-container compact-plot"></div>
        </article>

        <!-- Dashboard operacyjny -->
        <article class="card panel chart-panel">
          <div class="chart-header-row">
            <div>
              <h3>Dashboard operacyjny: SLA, wykorzystanie i backlog godzin</h3>
              <p class="panel-desc">Wskaźniki terminowości, utilization rate i podział billable/non-billable.</p>
            </div>
            <div class="chart-scope-pill chart-scope-all"><span>📊</span> Pełny portfel</div>
          </div>
          <div id="op-chart-dashboard" class="plotly-container compact-plot"></div>
        </article>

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
            <h3>Najbardziej kosztotwórcze usługi</h3>
            <p class="panel-desc">Ranking usług według łącznych kosztów robocizny.</p>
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

        <!-- Bullet + Sunburst -->
        <div class="two-col-charts">
          <article class="card panel chart-panel">
            <h3>Godziny kontraktowe vs limit (115%)</h3>
            <p class="panel-desc">Każdy pasek to rzeczywiste godziny — linia to próg ostrzegawczy.</p>
            <div id="op-chart-bullet" class="plotly-container bullet-plot"></div>
          </article>
          <article class="card panel chart-panel">
            <h3>Struktura czasu: dział → pracownik → klient</h3>
            <p class="panel-desc">Drill-down: kliknij segment, aby zobaczyć szczegóły.</p>
            <div id="op-chart-sunburst" class="plotly-container compact-plot"></div>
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
                <h3>Przychody vs koszty — top 10 klientów</h3>
                <p class="panel-desc">Wizualne porównanie struktury przychodów i kosztów na klienta.</p>
              </div>
              <div class="chart-scope-pill chart-scope-all"><span>📊</span> Pełny portfel</div>
            </div>
            <div id="mgr-chart-stacked" class="plotly-container compact-plot"></div>
          </article>
          <article class="card panel chart-panel">
            <div class="chart-header-row">
              <div>
                <h3>Odchylenia marży: plan vs realizacja</h3>
                <p class="panel-desc">Wpływ rabatów na marżę rzeczywistą względem planowanej.</p>
              </div>
              <div class="chart-scope-pill chart-scope-all"><span>📊</span> Pełny portfel</div>
            </div>
            <div id="mgr-chart-variance" class="plotly-container compact-plot"></div>
          </article>
        </div>

        <!-- Manager dashboard -->
        <article class="card panel chart-panel">
          <div class="chart-header-row">
            <div>
              <h3>Trend marży i efektywność zespołów</h3>
              <p class="panel-desc">Lewa oś: miesięczny trend marży. Prawa oś: zależność wielkości zespołu od marży.</p>
            </div>
            <div class="chart-scope-pill chart-scope-all"><span>📊</span> Pełny portfel</div>
          </div>
          <div id="mgr-chart-dashboard" class="plotly-container compact-plot"></div>
        </article>

        <!-- Symulacja inflacyjna -->
        <article class="card panel chart-panel">
          <div class="panel-header-row">
            <div>
              <h3>Symulacja inflacyjna — wpływ na marżę</h3>
              <p class="panel-desc">Stała cena vs rosnący koszt robocizny w czasie.</p>
            </div>
            <div class="inflation-controls">
              <label class="inflation-control-item">
                <span>Inflacja m/m</span>
                <input type="range" min="0" max="5" step="0.1" v-model.number="inflationRate" @change="refreshInflation" class="range-input" />
                <strong>{{ inflationRate.toFixed(1) }}%</strong>
              </label>
              <label class="inflation-control-item">
                <span>Okres (mc)</span>
                <input type="number" min="3" max="36" step="1" v-model.number="inflationMonths" @change="refreshInflation" class="input compact narrow" />
              </label>
            </div>
          </div>
          <div id="mgr-chart-inflation" class="plotly-container compact-plot"></div>
        </article>

        <!-- Tabela klientów z lokalnymi filtrami -->
        <article class="card panel">
          <div class="table-toolbar">
            <div>
              <h3>Rentowność portfela — tabela szczegółowa</h3>
              <p class="panel-desc">
                Wyświetlono: <strong>{{ managerTableRows.length }}</strong> z {{ clients.length }} klientów.
              </p>
            </div>
            <div class="table-local-filters">
              <!-- Status marży — filtr lokalny tabeli -->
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
              <!-- Wyszukiwarka -->
              <div class="filter-group">
                <label class="filter-label">Szukaj</label>
                <input type="search" class="input compact" v-model="managerSearch" placeholder="Nazwa klienta..." />
              </div>
            </div>
          </div>

          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="sortable" @click="sortManagerBy('label')">Klient <span class="sort-icon">{{ sortIcon('label') }}</span></th>
                  <th class="sortable" @click="sortManagerBy('revenue_net')">Przychód netto <span class="sort-icon">{{ sortIcon('revenue_net') }}</span></th>
                  <th class="sortable" @click="sortManagerBy('total_cost')">Koszt <span class="sort-icon">{{ sortIcon('total_cost') }}</span></th>
                  <th>Marża PLN</th>
                  <th class="sortable" @click="sortManagerBy('margin_pct')">Marża % <span class="sort-icon">{{ sortIcon('margin_pct') }}</span></th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in managerTableRows" :key="row.key">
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

        <article class="card panel chart-panel exec-chart-full">
          <h3>Mapa rentowności portfela</h3>
          <p class="panel-desc">
            Lewa strona: heatmapa zysku per klient i miesiąc (zielony = zysk, czerwony = strata).
            Prawa strona: treemapa udziału usług w zysku.
          </p>
          <div id="exec-chart-dashboard" class="plotly-container exec-plot"></div>
        </article>

        <article class="card panel" v-if="riskClients.length">
          <h3>Klienci wymagający uwagi — marża poniżej 15%</h3>
          <p class="panel-desc">Lista klientów z potencjalnym ryzykiem rentowności.</p>
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr><th>#</th><th>Klient</th><th>Przychód netto</th><th>Koszt</th><th>Marża %</th><th>Priorytet</th></tr>
              </thead>
              <tbody>
                <tr v-for="(row, idx) in riskClients" :key="row.key">
                  <td class="col-rank">{{ idx + 1 }}</td>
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
        </article>
        <div v-else class="empty-state card">
          <span class="empty-icon">✓</span>
          <p>Wszyscy klienci mają marżę powyżej 15%.</p>
        </div>

        <article class="card panel chart-panel">
          <h3>Predykcja rentowności nowej umowy</h3>
          <p class="panel-desc">Wylicz wymaganą stawkę klienta utrzymującą rentowność przy założonym wzroście kosztów.</p>
          <div class="predictor-grid">
            <div class="predictor-field">
              <label class="input-label">Usługa</label>
              <div class="select-wrap">
                <select class="select" v-model="selectedServiceId">
                  <option v-for="s in catalog" :key="s.id" :value="s.id">{{ s.id }} | {{ s.dzial }} | {{ s.usluga }}</option>
                </select>
              </div>
            </div>
            <div class="predictor-field"><label class="input-label">Godziny / m-c</label><input class="input" type="number" min="0" step="1" v-model.number="projectionForm.monthly_hours" /></div>
            <div class="predictor-field"><label class="input-label">Jednostki / m-c</label><input class="input" type="number" min="0" step="1" v-model.number="projectionForm.monthly_units" /></div>
            <div class="predictor-field"><label class="input-label">Liczba osób</label><input class="input" type="number" min="1" step="1" v-model.number="projectionForm.people" /></div>
            <div class="predictor-field"><label class="input-label">Lata predykcji</label><input class="input" type="number" min="1" max="10" step="1" v-model.number="projectionForm.years" /></div>
            <div class="predictor-field"><label class="input-label">Wzrost kosztu % r/r</label><input class="input" type="number" min="0" max="100" step="0.5" v-model.number="projectionForm.annual_cost_growth_pct" /></div>
            <div class="predictor-field"><label class="input-label">Wzrost ceny % r/r</label><input class="input" type="number" min="0" max="100" step="0.5" v-model.number="projectionForm.annual_price_growth_pct" /></div>
            <div class="predictor-field"><label class="input-label">Docelowa marża %</label><input class="input" type="number" min="0" max="90" step="0.5" v-model.number="projectionForm.target_margin_pct" /></div>
            <div class="predictor-field predictor-action">
              <label class="input-label">Akcja</label>
              <button class="cta" :disabled="projectionLoading" @click="runProjection">{{ projectionLoading ? 'Liczenie...' : 'Policz predykcję' }}</button>
            </div>
          </div>
          <div id="exec-chart-projection" class="plotly-container compact-plot"></div>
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

      </main>

    </div>
  `,
}).mount("#app");
