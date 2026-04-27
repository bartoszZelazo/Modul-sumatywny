const { createApp } = Vue;

createApp({
  data() {
    return {
      apiBaseUrl: "http://localhost:8001/api/v1",
      chartsApiBaseUrl: "http://localhost:8001/api/charts",
      loading: false,
      chartsLoading: false,
      calculatorLoading: false,
      projectionLoading: false,
      error: "",
      chartsError: "",
      clients: [],
      services: [],
      alerts: [],
      catalog: [],
      selectedCustomerId: "",
      selectedServiceId: "",
      estimateForm: { hours: 8, units: 1, people: 1, fixed_amount: 0 },
      projectionForm: {
        monthly_hours: 160,
        monthly_units: 1,
        people: 1,
        years: 5,
        annual_cost_growth_pct: 6,
        annual_price_growth_pct: 3,
        target_margin_pct: 20,
      },
      estimateResult: null,
      projectionResult: null,
      kpis: [
        { title: "Koszt całkowity", value: "-" },
        { title: "Przychód netto", value: "-" },
        { title: "Marża łączna", value: "-" },
        { title: "Alerty", value: "-" },
      ],
    };
  },
  computed: {
    customerFilterOptions() {
      return this.clients.slice(0, 200).map((item) => ({ value: String(item.key), label: item.label }));
    },
    tableRows() {
      return [...this.clients]
        .sort((a, b) => this.toNumber(b.revenue_net) - this.toNumber(a.revenue_net))
        .slice(0, 8);
    },
    topServiceBars() {
      const rows = [...this.services]
        .sort((a, b) => this.toNumber(b.total_cost) - this.toNumber(a.total_cost))
        .slice(0, 6);
      const max = Math.max(...rows.map((row) => this.toNumber(row.total_cost)), 1);
      return rows.map((row) => ({
        label: row.label,
        value: this.toNumber(row.total_cost),
        pct: (this.toNumber(row.total_cost) / max) * 100,
      }));
    },
  },
  methods: {
    toNumber(value) {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : 0;
    },
    formatCurrency(value) {
      return new Intl.NumberFormat("pl-PL", {
        style: "currency",
        currency: "PLN",
        maximumFractionDigits: 0,
      }).format(this.toNumber(value));
    },
    formatPercent(value, digits = 2) {
      return `${this.toNumber(value).toFixed(digits)}%`;
    },
    async fetchJson(url, options = {}) {
      const response = await fetch(url, options);
      if (!response.ok) throw new Error(`Błąd API ${response.status} dla ${url}`);
      return response.json();
    },
    async renderPlot(containerId, figure) {
      const el = document.getElementById(containerId);
      if (!el || !window.Plotly) return;
      await window.Plotly.react(el, figure.data || [], figure.layout || {}, {
        responsive: true,
        displaylogo: false,
      });
    },
    updateKpis() {
      const selectedId = String(this.selectedCustomerId || "").trim();
      const scopedClients = selectedId
        ? this.clients.filter((item) => String(item.key) === selectedId)
        : this.clients;
      const scopedAlerts = selectedId
        ? this.alerts.filter((item) => String(item.ref) === selectedId)
        : this.alerts;

      const totalCost = scopedClients.reduce((sum, item) => sum + this.toNumber(item.total_cost), 0);
      const totalRevenue = scopedClients.reduce((sum, item) => sum + this.toNumber(item.revenue_net), 0);
      const margin = totalRevenue - totalCost;
      const marginPct = totalRevenue > 0 ? (margin / totalRevenue) * 100 : 0;
      this.kpis = [
        { title: "Koszt całkowity", value: this.formatCurrency(totalCost) },
        { title: "Przychód netto", value: this.formatCurrency(totalRevenue) },
        { title: "Marża łączna", value: `${this.formatCurrency(margin)} (${this.formatPercent(marginPct)})` },
        { title: "Alerty", value: String(scopedAlerts.length) },
      ];
    },
    async onCustomerChange() {
      this.updateKpis();
      await this.loadCharts();
    },
    async loadProfitability() {
      this.loading = true;
      this.error = "";
      try {
        const [cl, sv, al] = await Promise.all([
          this.fetchJson(`${this.apiBaseUrl}/profitability/clients?limit=120`),
          this.fetchJson(`${this.apiBaseUrl}/profitability/services?limit=120`),
          this.fetchJson(`${this.apiBaseUrl}/profitability/alerts`),
        ]);
        this.clients = cl.items || [];
        this.services = sv.items || [];
        this.alerts = al.alerts || [];
        this.updateKpis();
      } catch (err) {
        this.error = err?.message || "Nie udało się pobrać danych.";
      } finally {
        this.loading = false;
      }
    },
    async loadCatalog() {
      const data = await this.fetchJson(`${this.apiBaseUrl}/calculator/catalog`);
      this.catalog = data.services || [];
      if (!this.selectedServiceId && this.catalog.length) {
        this.selectedServiceId = this.catalog[0].id;
      }
    },
    async estimateServiceCost() {
      if (!this.selectedServiceId) return;
      this.calculatorLoading = true;
      try {
        const payload = {
          service_id: this.selectedServiceId,
          hours: this.toNumber(this.estimateForm.hours),
          units: this.toNumber(this.estimateForm.units),
          people: this.toNumber(this.estimateForm.people),
          fixed_amount: this.toNumber(this.estimateForm.fixed_amount),
        };
        this.estimateResult = await this.fetchJson(`${this.apiBaseUrl}/calculator/estimate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch (err) {
        this.error = err?.message || "Nie udało się przeliczyć kosztu.";
      } finally {
        this.calculatorLoading = false;
      }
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
        await this.renderProjectionChart();
      } catch (err) {
        this.error = err?.message || "Nie udało się policzyć predykcji.";
      } finally {
        this.projectionLoading = false;
      }
    },
    async renderProjectionChart() {
      if (!this.projectionResult?.rows?.length) return;
      const rows = this.projectionResult.rows;
      const years = rows.map((row) => `Rok ${row.year}`);
      const figure = {
        data: [
          {
            type: "scatter",
            mode: "lines+markers",
            name: "Koszt roczny",
            x: years,
            y: rows.map((row) => this.toNumber(row.annual_cost)),
            line: { color: "#2f7dca", width: 3 },
          },
          {
            type: "scatter",
            mode: "lines+markers",
            name: "Wymagany przychód (break-even + marża)",
            x: years,
            y: rows.map((row) => this.toNumber(row.required_revenue)),
            line: { color: "#ff6a1a", width: 3 },
          },
          {
            type: "scatter",
            mode: "lines+markers",
            name: "Scenariusz ceny klienta",
            x: years,
            y: rows.map((row) => this.toNumber(row.suggested_revenue)),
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
      await this.renderPlot("chart-projection", figure);
    },
    async fetchChart(path, query = {}) {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== null && v !== undefined && v !== "") params.set(k, String(v));
      });
      return this.fetchJson(`${this.chartsApiBaseUrl}${path}${params.toString() ? `?${params.toString()}` : ""}`);
    },
    async loadCharts() {
      this.chartsLoading = true;
      this.chartsError = "";
      try {
        const customerId = Number.parseInt(this.selectedCustomerId, 10) || undefined;
        const chartRequests = [
          { id: "chart-stacked", request: this.fetchChart("/stacked-revenue-cost-top10") },
          { id: "chart-waterfall", request: this.fetchChart("/waterfall-profitability", { customer_id: customerId }) },
          { id: "chart-variance", request: this.fetchChart("/margin-variance") },
          { id: "chart-inflation", request: this.fetchChart("/inflation-simulation", { inflation_rate: 0.005, months: 12 }) },
        ];
        const results = await Promise.allSettled(chartRequests.map((item) => item.request));
        await this.$nextTick();
        const failed = [];
        const renderJobs = [];
        results.forEach((result, idx) => {
          if (result.status === "fulfilled") renderJobs.push(this.renderPlot(chartRequests[idx].id, result.value));
          else failed.push(chartRequests[idx].id);
        });
        await Promise.all(renderJobs);
        if (failed.length) this.chartsError = `Nie udało się załadować: ${failed.join(", ")}.`;
      } catch (err) {
        this.chartsError = err?.message || "Nie udało się załadować wykresów.";
      } finally {
        this.chartsLoading = false;
      }
    },
    async refreshAllData() {
      await this.loadProfitability();
      await this.loadCatalog();
      await this.loadCharts();
      await this.runProjection();
    },
  },
  async mounted() {
    await this.refreshAllData();
  },
  template: `
    <div>
      <header class="site-header">
        <div class="header-inner">
          <div class="brand"><span class="brand-mark"></span><span>Moduł Rentowności</span></div>
          <nav class="nav">
            <a href="#dashboard-main">Dashboard</a>
            <a href="#contract-prediction">Predykcja umowy</a>
          </nav>
        </div>
      </header>

      <main class="section dashboard-main" id="dashboard-main">
        <div class="dashboard-toolbar card">
          <div class="dashboard-title">
            <strong>Analiza nowej umowy klienta</strong>
            <span>Cel: wyliczyć koszty i stawkę, która utrzyma rentowność w kolejnych latach.</span>
          </div>
          <div class="dashboard-controls">
            <div class="select-wrap">
              <select class="select compact" v-model="selectedCustomerId" @change="onCustomerChange">
                <option value="">Wszyscy klienci</option>
                <option v-for="opt in customerFilterOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
              </select>
            </div>
            <button class="cta compact" :disabled="loading || chartsLoading || projectionLoading" @click="refreshAllData">
              {{ loading || chartsLoading || projectionLoading ? 'Odświeżanie...' : 'Odśwież dane' }}
            </button>
          </div>
        </div>

        <div class="kpi-strip">
          <article class="card kpi-tile" v-for="kpi in kpis" :key="kpi.title"><span>{{ kpi.title }}</span><strong>{{ kpi.value }}</strong></article>
        </div>

        <p class="status-note" v-if="loading">Ładowanie danych...</p>
        <p class="status-note error" v-if="error">{{ error }}</p>
        <p class="status-note error" v-if="chartsError">{{ chartsError }}</p>

        <article class="card panel chart-panel waterfall-full">
          <h3>Wykres kaskadowy rentowności</h3>
          <div id="chart-waterfall" class="plotly-container compact-plot"></div>
        </article>

        <div class="overview-grid worker-focused">
          <article class="card panel top-clients-card">
            <h3>Najbardziej dochodowi klienci</h3>
            <table class="data-table compact-table">
              <thead><tr><th>#</th><th>Klient</th><th>Przychód</th><th>Marża</th></tr></thead>
              <tbody>
                <tr v-for="(row, idx) in tableRows" :key="row.key">
                  <td>{{ idx + 1 }}</td><td>{{ row.label }}</td><td>{{ formatCurrency(row.revenue_net) }}</td><td>{{ formatPercent(row.margin_pct, 1) }}</td>
                </tr>
              </tbody>
            </table>
          </article>
          <article class="card panel">
            <h3>Najbardziej kosztotwórcze usługi</h3>
            <div class="fake-bars">
              <div v-for="row in topServiceBars" :key="row.label" class="fake-bar-row">
                <span>{{ row.label }}</span>
                <div class="fake-bar"><i :style="{ width: row.pct + '%' }"></i></div>
                <strong>{{ formatCurrency(row.value) }}</strong>
              </div>
            </div>
          </article>
        </div>

        <article class="card panel chart-panel role-chart-full" id="contract-prediction">
          <h3>Predykcja kosztów i wymaganej ceny klienta</h3>
          <div class="predictor-grid">
            <div class="predictor-field">
              <label class="input-label">Usługa</label>
              <div class="select-wrap"><select class="select" v-model="selectedServiceId"><option v-for="s in catalog" :key="s.id" :value="s.id">{{ s.id }} | {{ s.dzial }} | {{ s.usluga }}</option></select></div>
            </div>
            <div class="predictor-field">
              <label class="input-label">Godziny / m-c</label>
              <input class="input" type="number" min="0" step="1" v-model.number="projectionForm.monthly_hours" placeholder="Godziny / m-c" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Jednostki / m-c</label>
              <input class="input" type="number" min="0" step="1" v-model.number="projectionForm.monthly_units" placeholder="Jednostki / m-c" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Liczba osób</label>
              <input class="input" type="number" min="1" step="1" v-model.number="projectionForm.people" placeholder="Liczba osób" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Lata predykcji</label>
              <input class="input" type="number" min="1" max="10" step="1" v-model.number="projectionForm.years" placeholder="Lata" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Wzrost kosztu % r/r</label>
              <input class="input" type="number" min="0" max="100" step="0.5" v-model.number="projectionForm.annual_cost_growth_pct" placeholder="Wzrost kosztu % r/r" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Wzrost ceny % r/r</label>
              <input class="input" type="number" min="0" max="100" step="0.5" v-model.number="projectionForm.annual_price_growth_pct" placeholder="Wzrost ceny % r/r" />
            </div>
            <div class="predictor-field">
              <label class="input-label">Docelowa marża %</label>
              <input class="input" type="number" min="0" max="90" step="0.5" v-model.number="projectionForm.target_margin_pct" placeholder="Docelowa marża %" />
            </div>
            <div class="predictor-field predictor-action">
              <label class="input-label">Akcja</label>
              <button class="cta" :disabled="projectionLoading" @click="runProjection">{{ projectionLoading ? 'Liczenie...' : 'Policz predykcję' }}</button>
            </div>
          </div>
          <div id="chart-projection" class="plotly-container compact-plot"></div>
          <p class="status-note" v-if="projectionResult">{{ projectionResult.assumptions }}</p>
          <div class="projection-table-wrap" v-if="projectionResult && projectionResult.rows && projectionResult.rows.length">
            <table class="data-table compact-table">
              <thead><tr><th>Rok</th><th>Koszt roczny</th><th>Wymagany przychód</th><th>Minimalna opłata / m-c</th><th>Scenariusz ceny / m-c</th><th>Marża scenariusza</th></tr></thead>
              <tbody>
                <tr v-for="row in projectionResult.rows" :key="row.year">
                  <td>{{ row.year }}</td>
                  <td>{{ formatCurrency(row.annual_cost) }}</td>
                  <td>{{ formatCurrency(row.required_revenue) }}</td>
                  <td>{{ formatCurrency(row.required_monthly_fee) }}</td>
                  <td>{{ formatCurrency(row.suggested_monthly_fee) }}</td>
                  <td>{{ formatPercent(row.projected_margin_pct) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>

        <div class="bottom-charts">
          <article class="card panel chart-panel"><h3>Przychody vs koszty</h3><div id="chart-stacked" class="plotly-container compact-plot"></div></article>
          <article class="card panel chart-panel"><h3>Odchylenia marży</h3><div id="chart-variance" class="plotly-container compact-plot"></div></article>
          <article class="card panel chart-panel inflation-full"><h3>Symulacja w odniesieniu do inflacji</h3><div id="chart-inflation" class="plotly-container compact-plot"></div></article>
        </div>
      </main>

    </div>
  `,
}).mount("#app");