const { createApp } = Vue;

createApp({
  data() {
    return {
      apiBaseUrl: 'http://localhost:8001/api/v1',
      chartsApiBaseUrl: 'http://localhost:8001/api/charts',
      searchTerm: '',
      selectedCustomerId: '',
      crmState: 'Warstwa nakładki gotowa do podpięcia CRM',
      loading: false,
      chartsLoading: false,
      error: '',
      chartsError: '',
      kpis: [
        { title: 'Koszt całkowity', value: '-', trend: 'LIVE', note: 'Dane z bazy operacyjnej' },
        { title: 'Przychód netto', value: '-', trend: 'LIVE', note: 'Dane CRM po rabatach' },
        { title: 'Marża łączna', value: '-', trend: 'LIVE', note: 'Przychód netto minus koszt' },
        { title: 'Liczba alertów', value: '-', trend: 'LIVE', note: 'Reguły rentowności' }
      ],
      clients: [],
      services: [],
      processes: [],
      alerts: [],
      revenueSeries: [],
      marginSeries: [],
      slaSeries: [],
      slaLabels: [],
      slaFullLabels: [],
      clientMix: [],
    };
  },
  computed: {
    filteredClients() {
      const term = this.searchTerm.trim().toLowerCase();
      if (!term) return this.clients.slice(0, 10);
      return this.clients.filter((item) => item.label.toLowerCase().includes(term)).slice(0, 10);
    },
    filteredServices() {
      const term = this.searchTerm.trim().toLowerCase();
      if (!term) return this.services.slice(0, 10);
      return this.services.filter((item) => item.label.toLowerCase().includes(term)).slice(0, 10);
    },
    filteredProcesses() {
      const term = this.searchTerm.trim().toLowerCase();
      if (!term) return this.processes.slice(0, 10);
      return this.processes.filter((item) => item.label.toLowerCase().includes(term)).slice(0, 10);
    },
    customerFilterOptions() {
      return this.clients.slice(0, 300).map((item) => ({
        value: String(item.key),
        label: item.label,
      }));
    },
    dashboardInsights() {
      const topClientByRevenue = [...this.clients].sort((l, r) => this.toNumber(r.revenue_net) - this.toNumber(l.revenue_net))[0];
      const topClientByCost = [...this.clients].sort((l, r) => this.toNumber(r.total_cost) - this.toNumber(l.total_cost))[0];
      const topServiceByMargin = [...this.services].sort((l, r) => this.toNumber(r.margin_pct) - this.toNumber(l.margin_pct))[0];
      const avgServiceMargin = this.services.length ? this.services.reduce((sum, item) => sum + this.toNumber(item.margin_pct), 0) / this.services.length : 0;
      return [
        { label: 'Najwyższy przychód klienta', value: topClientByRevenue ? topClientByRevenue.label : 'Brak danych', note: topClientByRevenue ? this.formatCurrency(topClientByRevenue.revenue_net) : '-' },
        { label: 'Najwyższy koszt klienta', value: topClientByCost ? topClientByCost.label : 'Brak danych', note: topClientByCost ? this.formatCurrency(topClientByCost.total_cost) : '-' },
        { label: 'Najbardziej rentowna usługa', value: topServiceByMargin ? topServiceByMargin.label : 'Brak danych', note: topServiceByMargin ? this.formatPercent(topServiceByMargin.margin_pct) : '-' },
        { label: 'Średnia marża usług', value: this.formatPercent(avgServiceMargin), note: `Na podstawie ${this.services.length} usług` },
      ];
    },
    revenueMiniInsight() {
      const topClient = [...this.clients].sort((l, r) => this.toNumber(r.revenue_net) - this.toNumber(l.revenue_net))[0];
      if (!topClient) return { label: 'Brak danych', value: '-' };
      return { label: `Lider: ${topClient.label}`, value: this.formatCurrency(topClient.revenue_net) };
    },
    marginMiniInsight() {
      const topService = [...this.services].sort((l, r) => this.toNumber(r.margin_pct) - this.toNumber(l.margin_pct))[0];
      if (!topService) return { label: 'Brak danych', value: '-' };
      return { label: `Najlepsza usługa: ${topService.label}`, value: this.formatPercent(topService.margin_pct) };
    },
    intensityMiniInsight() {
      const topClient = [...this.clients].sort((l, r) => this.toNumber(r.total_hours) - this.toNumber(l.total_hours))[0];
      if (!topClient) return { label: 'Brak danych', value: '-' };
      return { label: `Najwyższe obciążenie: ${topClient.label}`, value: this.formatHours(topClient.total_hours) };
    },
    shareMiniInsight() {
      const topShare = [...this.clientMix].sort((l, r) => this.toNumber(r.value) - this.toNumber(l.value))[0];
      if (!topShare) return { label: 'Brak danych', value: '-' };
      return { label: `Największy udział kosztów: ${topShare.label}`, value: this.formatPercent(topShare.value) };
    },
  },
  methods: {
    toNumber(value) {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : 0;
    },
    formatCurrency(value) {
      return new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', maximumFractionDigits: 0 }).format(this.toNumber(value));
    },
    formatHours(value) {
      return `${this.toNumber(value).toFixed(1)} h`;
    },
    formatHourly(value) {
      return `${this.toNumber(value).toFixed(2)} PLN/h`;
    },
    formatPercent(value, digits = 2) {
      return `${this.toNumber(value).toFixed(digits)}%`;
    },
    compactClientLabel(label, maxLen = 8) {
      const normalized = String(label || '').replace(/^Klient\s+/i, 'K');
      if (normalized.length <= maxLen) return normalized;
      return `${normalized.slice(0, Math.max(3, maxLen - 1))}\u2026`;
    },
    linePath(series, width = 280, height = 120) {
      if (!series.length) return '';
      const max = Math.max(...series), min = Math.min(...series), range = max - min || 1, step = width / Math.max(series.length - 1, 1);
      return series.map((value, index) => {
        const x = index * step, y = height - ((value - min) / range) * (height - 16) - 8;
        return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      }).join(' ');
    },
    areaPath(series, width = 280, height = 120) {
      if (!series.length) return '';
      const max = Math.max(...series), min = Math.min(...series), range = max - min || 1, step = width / Math.max(series.length - 1, 1);
      const points = series.map((value, index) => {
        const x = index * step, y = height - ((value - min) / range) * (height - 16) - 8;
        return { x, y };
      });
      const last = points[points.length - 1], first = points[0], line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
      return `${line} L ${last.x.toFixed(1)} ${height} L ${first.x.toFixed(1)} ${height} Z`;
    },
    barHeight(value, max = 100, height = 100) {
      return Math.max(8, height - (value / max) * height);
    },
    async fetchJson(path) {
      const response = await fetch(`${this.apiBaseUrl}${path}`);
      if (!response.ok) throw new Error(`Błąd API: ${response.status}`);
      return response.json();
    },
    async fetchChartJson(path, query = {}) {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => { if (v !== null && v !== undefined && v !== '') params.set(k, String(v)); });
      const url = `${this.chartsApiBaseUrl}${path}${params.toString() ? `?${params.toString()}` : ''}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Błąd wykresu: ${response.status}`);
      return response.json();
    },
    async renderPlot(containerId, figure) {
      if (!window.Plotly) throw new Error('Brak biblioteki Plotly na froncie.');
      const chartContainer = document.getElementById(containerId);
      if (!chartContainer) return;
      await window.Plotly.react(chartContainer, figure.data || [], figure.layout || {}, { responsive: true, displaylogo: false, displayModeBar: true });
    },
    updateKpis() {
      const totalCost = this.clients.reduce((sum, item) => sum + this.toNumber(item.total_cost), 0);
      const totalRevenue = this.clients.reduce((sum, item) => sum + this.toNumber(item.revenue_net), 0);
      const totalMargin = totalRevenue - totalCost;
      const totalMarginPct = totalRevenue > 0 ? (totalMargin / totalRevenue) * 100 : 0;
      this.kpis = [
        { title: 'Koszt całkowity', value: this.formatCurrency(totalCost), trend: 'LIVE', note: '' },
        { title: 'Przychód netto', value: this.formatCurrency(totalRevenue), trend: 'LIVE', note: '' },
        { title: 'Marża łączna', value: `${this.formatCurrency(totalMargin)} (${this.formatPercent(totalMarginPct)})`, trend: 'LIVE', note: '' },
        { title: 'Liczba alertów', value: String(this.alerts.length), trend: 'LIVE', note: '' },
      ];
    },
    updateCharts() {
      const topClients = [...this.clients].sort((l, r) => this.toNumber(r.revenue_net) - this.toNumber(l.revenue_net)).slice(0, 12);
      const topServices = [...this.services].sort((l, r) => this.toNumber(r.margin_pct) - this.toNumber(l.margin_pct)).slice(0, 12);
      this.revenueSeries = topClients.map(i => this.toNumber(i.revenue_net));
      this.marginSeries = topServices.map(i => this.toNumber(i.margin_pct));
      const intensitySource = [...this.clients].sort((l, r) => this.toNumber(r.total_hours) - this.toNumber(l.total_hours)).slice(0, 10);
      const maxHours = Math.max(...intensitySource.map(i => this.toNumber(i.total_hours)), 1);
      this.slaSeries = intensitySource.map(i => Math.max(0, (this.toNumber(i.total_hours) / maxHours) * 100));
      this.slaLabels = intensitySource.map(i => this.compactClientLabel(i.label, 8));
      this.slaFullLabels = intensitySource.map(i => i.label);
      const mixBase = this.clients.slice(0, 4);
      const totalMixCost = mixBase.reduce((s, i) => s + this.toNumber(i.total_cost), 0) || 1;
      const colors = ['#ff6a1a', '#6fa8dc', '#22004b', '#8a63d2'];
      this.clientMix = mixBase.map((i, idx) => ({ label: i.label, value: Math.max(1, (this.toNumber(i.total_cost) / totalMixCost) * 100), color: colors[idx % colors.length] }));
    },
    async loadProfitability() {
      this.loading = true; this.error = '';
      try {
        const [cl, sv, pr, al] = await Promise.all([this.fetchJson('/profitability/clients?limit=100'), this.fetchJson('/profitability/services?limit=100'), this.fetchJson('/profitability/processes?limit=100'), this.fetchJson('/profitability/alerts')]);
        this.clients = cl.items || []; this.services = sv.items || []; this.processes = pr.items || []; this.alerts = al.alerts || [];
        this.updateKpis(); this.updateCharts();
      } catch (err) { this.error = err?.message || 'Nie udało się pobrać danych z API.'; } finally { this.loading = false; }
    },
    async loadInteractiveCharts() {
      this.chartsLoading = true; this.chartsError = '';
      try {
        const cId = Number.parseInt(this.selectedCustomerId, 10) || undefined;
        const [wf, sb, inf] = await Promise.all([
          this.fetchChartJson('/waterfall-profitability', { customer_id: cId }),
          this.fetchChartJson('/sunburst-utilization'),
          this.fetchChartJson('/inflation-simulation', { inflation_rate: 0.005, months: 12 })
        ]);

        if (inf && inf.data && inf.layout) {
          const vMin = 20000, vMid = 22000, vMax = 90000;
          const logMin = Math.log10(vMin), logMid = Math.log10(vMid), logMax = Math.log10(vMax);

          const transform = (v) => {
            const val = this.toNumber(v);
            if (val <= vMid) {
              return 0.5 * (Math.log10(Math.max(val, vMin)) - logMin) / (logMid - logMin);
            }
            return 0.5 + 0.5 * (Math.log10(Math.min(val, vMax)) - logMid) / (logMax - logMid);
          };

          inf.data.forEach(trace => {
            if (trace.y) {
              const originalYValues = [...trace.y];
              trace.text = originalYValues.map(v => this.formatCurrency(v));
              trace.y = originalYValues.map(v => transform(v));
              trace.hovertemplate = '<b>%{fullData.name}</b><br>Miesiąc: %{x}<br>Kwota: %{text}<extra></extra>';
            }
          });

          inf.layout.yaxis = {
            ...inf.layout.yaxis,
            type: 'linear',
            autorange: false,
            range: [0, 1],
            tickvals: [transform(20000), transform(21000), transform(22000), transform(30000), transform(40000), transform(50000), transform(60000), transform(70000), transform(80000), transform(90000)],
            ticktext: ['20k', '21k', '22k', '30k', '40k', '50k', '60k', '70k', '80k', '90k']
          };
          inf.layout.height = 500;
        }

        await this.$nextTick();
        await Promise.all([this.renderPlot('chart-waterfall', wf), this.renderPlot('chart-sunburst', sb), this.renderPlot('chart-inflation', inf)]);
      } catch (err) { this.chartsError = err?.message || 'Nie udało się załadować wykresów.'; } finally { this.chartsLoading = false; }
    },
    async refreshAllData() { await this.loadProfitability(); await this.loadInteractiveCharts(); }
  },
  mounted() { this.refreshAllData(); },
  template: `
    <div>
      <header class="site-header">
        <div class="header-inner">
          <div class="brand">
            <span class="brand-mark"></span>
            <span>Moduł Rentowności</span>
          </div>
          <nav class="nav">
            <a href="#dashboard">Dashboard</a>
            <a href="#interactive-charts">Wykresy</a>
            <a href="#crm-overlay">CRM</a>
            <a href="#powerbi-section">Power BI</a>
          </nav>
        </div>
      </header>

      <main>
        <section class="hero" style="padding-bottom: 2rem;">
          <div class="ornament" aria-hidden="true"><span v-for="n in 12" :key="n"></span></div>
          <div style="width: 100%; max-width: 1200px; margin: 0 auto; padding: 0 1.5rem;">
            <div class="search-panel" style="width: 100%; max-width: 100%; margin: 0;">
              <div class="crm-strip">
                <span class="crm-chip">Nakładka CRM</span>
                <span class="crm-state">{{ crmState }}</span>
              </div>
              <div class="search-grid" style="display: grid; grid-template-columns: 1fr auto auto; gap: 1rem; width: 100%;">
                <input class="input" v-model="searchTerm" placeholder="Szukaj po nazwie klienta, usługi lub procesu" style="width: 100%;" />
                <div class="select-wrap">
                  <select class="select" v-model="selectedCustomerId" @change="loadInteractiveCharts">
                    <option value="">Automatyczny wybór klienta</option>
                    <option v-for="opt in customerFilterOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                  </select>
                </div>
                <button class="cta" :class="{ 'is-loading': loading || chartsLoading }" :disabled="loading || chartsLoading" @click="refreshAllData">
                  {{ loading || chartsLoading ? 'Odświeżanie...' : 'Odśwież dane' }}
                </button>
              </div>
              <p v-if="loading" class="status-note">Ładowanie danych...</p>
              <p v-if="error" class="status-note error">{{ error }}</p>
            </div>
          </div>
        </section>

        <section class="section" id="dashboard">
          <div class="section-header">
            <div>
              <h2>Panel operacyjny</h2>
              <p>Najważniejsze KPI, rentowność i wykresy w jednym widoku.</p>
            </div>
          </div>
          <div class="card-grid">
            <article v-for="item in kpis" :key="item.title" class="card kpi-card">
              <h3>{{ item.title }}</h3>
              <div class="kpi-value">{{ item.value }}</div>
              <div class="kpi-trend">{{ item.trend }} <span>{{ item.note }}</span></div>
            </article>

            <article class="card dashboard-card">
              <h3>Rentowność</h3>
              <div class="insight-grid">
                <div v-for="insight in dashboardInsights" :key="insight.label" class="insight-item">
                  <span>{{ insight.label }}</span>
                  <strong>{{ insight.value }}</strong>
                  <small>{{ insight.note }}</small>
                </div>
              </div>
              <div class="mini-chart-grid">
                <div class="mini-chart">
                  <div class="chart-header"><strong>Przychód netto klientów</strong></div>
                  <div class="mini-insight"><span>{{ revenueMiniInsight.label }}</span><strong>{{ revenueMiniInsight.value }}</strong></div>
                  <svg viewBox="0 0 280 120" class="sparkline" preserveAspectRatio="none">
                    <defs><linearGradient id="rf" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#ff6a1a" stop-opacity="0.4" /><stop offset="100%" stop-color="#ff6a1a" stop-opacity="0" /></linearGradient></defs>
                    <path :d="areaPath(revenueSeries)" fill="url(#rf)"></path>
                    <path :d="linePath(revenueSeries)" fill="none" stroke="#ff6a1a" stroke-width="3"></path>
                  </svg>
                </div>
                <div class="mini-chart">
                  <div class="chart-header"><strong>Marża % usług</strong></div>
                  <div class="mini-insight"><span>{{ marginMiniInsight.label }}</span><strong>{{ marginMiniInsight.value }}</strong></div>
                  <svg viewBox="0 0 280 120" class="sparkline" preserveAspectRatio="none">
                    <defs><linearGradient id="mf" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#6fa8dc" stop-opacity="0.4" /><stop offset="100%" stop-color="#6fa8dc" stop-opacity="0" /></linearGradient></defs>
                    <path :d="areaPath(marginSeries)" fill="url(#mf)"></path>
                    <path :d="linePath(marginSeries)" fill="none" stroke="#6fa8dc" stroke-width="3"></path>
                  </svg>
                </div>
                <div class="mini-chart">
                  <div class="chart-header"><strong>Intensywność pracy</strong></div>
                  <div class="vertical-bars">
                    <div v-for="(v, idx) in slaSeries" :key="idx" class="v-bar-wrap">
                      <div class="v-bar"><span :style="{ height: barHeight(v, 100, 100) + '%' }"></span></div>
                      <div class="v-bar-label">{{ slaLabels[idx] }}</div>
                    </div>
                  </div>
                </div>
                <div class="mini-chart">
                  <div class="chart-header"><strong>Udział kosztów</strong></div>
                  <div class="stacked-bar"><span v-for="s in clientMix" :key="s.label" class="stacked-segment" :style="{ width: s.value + '%', background: s.color }"></span></div>
                </div>
              </div>
            </article>
          </div>
        </section>

        <section class="section" id="interactive-charts">
          <div class="card-grid">
            <article class="card plot-card"><h3>Waterfall: rentowność</h3><div id="chart-waterfall" class="plotly-container"></div></article>
            <article class="card plot-card"><h3>Sunburst: czas</h3><div id="chart-sunburst" class="plotly-container"></div></article>
            <article class="card plot-card"><h3>Inflacja (Log Zoom 20k-90k)</h3><div id="chart-inflation" class="plotly-container"></div></article>
          </div>
        </section>

        <section class="section" id="crm-overlay">
          <div class="card-grid">
            <article class="card data-card">
              <h3>Rentowność per klient</h3>
              <table class="data-table">
                <thead><tr><th>Klient</th><th>Godziny</th><th>Koszt</th><th>Przychód netto</th><th>Marża %</th></tr></thead>
                <tbody>
                  <tr v-for="item in filteredClients" :key="item.key"><td>{{ item.label }}</td><td>{{ formatHours(item.total_hours) }}</td><td>{{ formatCurrency(item.total_cost) }}</td><td>{{ formatCurrency(item.revenue_net) }}</td><td>{{ formatPercent(item.margin_pct) }}</td></tr>
                </tbody>
              </table>
            </article>
            <article class="card data-card">
              <h3>Rentowność per usługa</h3>
              <table class="data-table">
                <thead><tr><th>Usługa</th><th>Godziny</th><th>Średni koszt/h</th><th>Marża %</th></tr></thead>
                <tbody>
                  <tr v-for="item in filteredServices" :key="item.key"><td>{{ item.label }}</td><td>{{ formatHours(item.total_hours) }}</td><td>{{ formatHourly(item.avg_hourly_cost) }}</td><td>{{ formatPercent(item.margin_pct) }}</td></tr>
                </tbody>
              </table>
            </article>
            <article class="card data-card">
              <h3>Rentowność per proces</h3>
              <table class="data-table">
                <thead><tr><th>Proces</th><th>Godziny</th><th>Koszt</th><th>Marża %</th></tr></thead>
                <tbody>
                  <tr v-for="item in filteredProcesses" :key="item.key"><td>{{ item.label }}</td><td>{{ formatHours(item.total_hours) }}</td><td>{{ formatCurrency(item.total_cost) }}</td><td>{{ formatPercent(item.margin_pct) }}</td></tr>
                </tbody>
              </table>
            </article>
            <article class="card data-card">
              <h3>Alerty</h3>
              <table class="data-table">
                <thead><tr><th>Kod</th><th>Poziom</th><th>Opis</th></tr></thead>
                <tbody>
                  <tr v-for="(alert, index) in alerts" :key="alert.code + '-' + index"><td>{{ alert.code }}</td><td>{{ alert.severity }}</td><td>{{ alert.message }}</td></tr>
                </tbody>
              </table>
            </article>
          </div>
        </section>
      </main>
    </div>
  `
}).mount('#app');