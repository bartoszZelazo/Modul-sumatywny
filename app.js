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
      const topClientByRevenue = [...this.clients]
        .sort((left, right) => this.toNumber(right.revenue_net) - this.toNumber(left.revenue_net))[0];
      const topClientByCost = [...this.clients]
        .sort((left, right) => this.toNumber(right.total_cost) - this.toNumber(left.total_cost))[0];
      const topServiceByMargin = [...this.services]
        .sort((left, right) => this.toNumber(right.margin_pct) - this.toNumber(left.margin_pct))[0];
      const avgServiceMargin = this.services.length
        ? this.services.reduce((sum, item) => sum + this.toNumber(item.margin_pct), 0) / this.services.length
        : 0;

      return [
        {
          label: 'Najwyższy przychód klienta',
          value: topClientByRevenue ? topClientByRevenue.label : 'Brak danych',
          note: topClientByRevenue ? this.formatCurrency(topClientByRevenue.revenue_net) : '-',
        },
        {
          label: 'Najwyższy koszt klienta',
          value: topClientByCost ? topClientByCost.label : 'Brak danych',
          note: topClientByCost ? this.formatCurrency(topClientByCost.total_cost) : '-',
        },
        {
          label: 'Najbardziej rentowna usługa',
          value: topServiceByMargin ? topServiceByMargin.label : 'Brak danych',
          note: topServiceByMargin ? this.formatPercent(topServiceByMargin.margin_pct) : '-',
        },
        {
          label: 'Średnia marża usług',
          value: this.formatPercent(avgServiceMargin),
          note: `Na podstawie ${this.services.length} usług`,
        },
      ];
    },
    revenueMiniInsight() {
      const topClient = [...this.clients]
        .sort((left, right) => this.toNumber(right.revenue_net) - this.toNumber(left.revenue_net))[0];
      if (!topClient) {
        return { label: 'Brak danych', value: '-' };
      }
      return {
        label: `Lider: ${topClient.label}`,
        value: this.formatCurrency(topClient.revenue_net),
      };
    },
    marginMiniInsight() {
      const topService = [...this.services]
        .sort((left, right) => this.toNumber(right.margin_pct) - this.toNumber(left.margin_pct))[0];
      if (!topService) {
        return { label: 'Brak danych', value: '-' };
      }
      return {
        label: `Najlepsza usługa: ${topService.label}`,
        value: this.formatPercent(topService.margin_pct),
      };
    },
    intensityMiniInsight() {
      const topClient = [...this.clients]
        .sort((left, right) => this.toNumber(right.total_hours) - this.toNumber(left.total_hours))[0];
      if (!topClient) {
        return { label: 'Brak danych', value: '-' };
      }
      return {
        label: `Najwyższe obciążenie: ${topClient.label}`,
        value: this.formatHours(topClient.total_hours),
      };
    },
    shareMiniInsight() {
      const topShare = [...this.clientMix]
        .sort((left, right) => this.toNumber(right.value) - this.toNumber(left.value))[0];
      if (!topShare) {
        return { label: 'Brak danych', value: '-' };
      }
      return {
        label: `Największy udział kosztów: ${topShare.label}`,
        value: this.formatPercent(topShare.value),
      };
    },
  },
  methods: {
    toNumber(value) {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : 0;
    },
    formatCurrency(value) {
      return new Intl.NumberFormat('pl-PL', {
        style: 'currency',
        currency: 'PLN',
        maximumFractionDigits: 0,
      }).format(this.toNumber(value));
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
      if (normalized.length <= maxLen) {
        return normalized;
      }
      return `${normalized.slice(0, Math.max(3, maxLen - 1))}\u2026`;
    },
    linePath(series, width = 280, height = 120) {
      if (!series.length) return '';
      const max = Math.max(...series);
      const min = Math.min(...series);
      const range = max - min || 1;
      const step = width / Math.max(series.length - 1, 1);

      return series
        .map((value, index) => {
          const x = index * step;
          const y = height - ((value - min) / range) * (height - 16) - 8;
          return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ');
    },
    areaPath(series, width = 280, height = 120) {
      if (!series.length) return '';
      const max = Math.max(...series);
      const min = Math.min(...series);
      const range = max - min || 1;
      const step = width / Math.max(series.length - 1, 1);
      const points = series.map((value, index) => {
        const x = index * step;
        const y = height - ((value - min) / range) * (height - 16) - 8;
        return { x, y };
      });
      const last = points[points.length - 1];
      const first = points[0];
      const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
      return `${line} L ${last.x.toFixed(1)} ${height} L ${first.x.toFixed(1)} ${height} Z`;
    },
    barHeight(value, max = 100, height = 100) {
      return Math.max(8, height - (value / max) * height);
    },
    async fetchJson(path) {
      const response = await fetch(`${this.apiBaseUrl}${path}`);
      if (!response.ok) {
        throw new Error(`Błąd API: ${response.status}`);
      }
      return response.json();
    },
    async fetchChartJson(path, query = {}) {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([key, value]) => {
        if (value !== null && value !== undefined && value !== '') {
          params.set(key, String(value));
        }
      });
      const url = `${this.chartsApiBaseUrl}${path}${params.toString() ? `?${params.toString()}` : ''}`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Błąd wykresu: ${response.status}`);
      }
      return response.json();
    },
    async renderPlot(containerId, figure) {
      if (!window.Plotly) {
        throw new Error('Brak biblioteki Plotly na froncie.');
      }
      const chartContainer = document.getElementById(containerId);
      if (!chartContainer) {
        return;
      }
      await window.Plotly.react(
        chartContainer,
        figure.data || [],
        figure.layout || {},
        {
          responsive: true,
          displaylogo: false,
          displayModeBar: true,
        }
      );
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
      const topClients = [...this.clients]
        .sort((left, right) => this.toNumber(right.revenue_net) - this.toNumber(left.revenue_net))
        .slice(0, 12);
      const topServices = [...this.services]
        .sort((left, right) => this.toNumber(right.margin_pct) - this.toNumber(left.margin_pct))
        .slice(0, 12);

      this.revenueSeries = topClients.map((item) => this.toNumber(item.revenue_net));
      this.marginSeries = topServices.map((item) => this.toNumber(item.margin_pct));
      const intensitySource = [...this.clients]
        .sort((left, right) => this.toNumber(right.total_hours) - this.toNumber(left.total_hours))
        .slice(0, 10);
      const maxHours = Math.max(...intensitySource.map((item) => this.toNumber(item.total_hours)), 1);
      this.slaSeries = intensitySource.map((item) => {
        const hours = this.toNumber(item.total_hours);
        return Math.max(0, (hours / maxHours) * 100);
      });
      this.slaLabels = intensitySource.map((item) => this.compactClientLabel(item.label, 8));
      this.slaFullLabels = intensitySource.map((item) => item.label);

      const mixBase = this.clients.slice(0, 4);
      const totalMixCost = mixBase.reduce((sum, item) => sum + this.toNumber(item.total_cost), 0) || 1;
      const colors = ['#ff6a1a', '#6fa8dc', '#22004b', '#8a63d2'];
      this.clientMix = mixBase.map((item, index) => ({
        label: item.label,
        value: Math.max(1, (this.toNumber(item.total_cost) / totalMixCost) * 100),
        color: colors[index % colors.length],
      }));
    },
    async loadProfitability() {
      this.loading = true;
      this.error = '';
      try {
        const [clientsData, servicesData, processesData, alertsData] = await Promise.all([
          this.fetchJson('/profitability/clients?limit=100'),
          this.fetchJson('/profitability/services?limit=100'),
          this.fetchJson('/profitability/processes?limit=100'),
          this.fetchJson('/profitability/alerts'),
        ]);

        this.clients = clientsData.items || [];
        this.services = servicesData.items || [];
        this.processes = processesData.items || [];
        this.alerts = alertsData.alerts || [];

        if (this.selectedCustomerId && !this.clients.some((item) => String(item.key) === this.selectedCustomerId)) {
          this.selectedCustomerId = '';
        }

        this.crmState = 'Dane pobrane z API FastAPI';
        this.updateKpis();
        this.updateCharts();
      } catch (err) {
        this.error = err?.message || 'Nie udało się pobrać danych z API.';
        this.crmState = 'Błąd połączenia z API';
      } finally {
        this.loading = false;
      }
    },
    async loadInteractiveCharts() {
      this.chartsLoading = true;
      this.chartsError = '';
      try {
        const selectedCustomerCandidate = Number.parseInt(this.selectedCustomerId, 10);
        const searchCustomerCandidate = Number.parseInt(this.searchTerm, 10);
        const customerId = Number.isFinite(selectedCustomerCandidate)
          ? selectedCustomerCandidate
          : (Number.isFinite(searchCustomerCandidate) ? searchCustomerCandidate : undefined);
        const [waterfall, sunburst, inflation] = await Promise.all([
          this.fetchChartJson('/waterfall-profitability', { customer_id: customerId }),
          this.fetchChartJson('/sunburst-utilization'),
          this.fetchChartJson('/inflation-simulation', { inflation_rate: 0.005, months: 12 }),
        ]);
        await this.$nextTick();
        await Promise.all([
          this.renderPlot('chart-waterfall', waterfall),
          this.renderPlot('chart-sunburst', sunburst),
          this.renderPlot('chart-inflation', inflation),
        ]);
      } catch (err) {
        this.chartsError = err?.message || 'Nie udało się załadować wykresów Plotly.';
      } finally {
        this.chartsLoading = false;
      }
    },
    async refreshAllData() {
      await this.loadProfitability();
      await this.loadInteractiveCharts();
    }
  },
  mounted() {
    this.refreshAllData();
  },
  template: `
    <div>
      <header class="site-header">
        <div class="header-inner">
          <div class="brand">
            <span class="brand-mark"></span>
            <span>Moduł Rentowności</span>
          </div>
          <nav class="nav" aria-label="Główna nawigacja">
            <a href="#dashboard">Dashboard</a>
            <a href="#interactive-charts">Wykresy</a>
            <a href="#crm-overlay">CRM</a>
            <a href="#powerbi-section">Power BI</a>
          </nav>
        </div>
      </header>

      <main>
        <section class="hero">
          <div class="ornament" aria-hidden="true">
            <span v-for="n in 12" :key="n"></span>
          </div>
          <div class="hero-grid">
            <div>
              <h1 class="hero-title">
                <span class="accent">Moduł rentowności</span> dla danych operacyjnych i CRM.
              </h1>
              <div class="hero-copy">
                <p>
                  Panel pokazuje rentowność, koszty, przychody i KPI operacyjne w jednym widoku.
                </p>
              </div>

              <div class="hero-metrics">
                <div class="metric">
                  <div class="metric-icon">◎</div>
                  <div>
                    <strong>Operacyjne KPI</strong>
                    <span>SLA, backlog, wykorzystanie i produktywność</span>
                  </div>
                </div>
                <div class="metric">
                  <div class="metric-icon">▣</div>
                  <div>
                    <strong>Rentowność per klient</strong>
                    <span>Przychód, koszt i marża w jednym widoku</span>
                  </div>
                </div>
                <div class="metric">
                  <div class="metric-icon">◌</div>
                  <div>
                    <strong>Gotowe do integracji</strong>
                    <span>Widoki SQL, API i eksport do raportowania</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="search-panel" aria-label="Wyszukiwarka ofert i dashboard startowy">
              <div class="crm-strip">
                <span class="crm-chip">Nakładka CRM</span>
                <span class="crm-state">{{ crmState }}</span>
              </div>
              <div class="search-grid">
                <input class="input" v-model="searchTerm" placeholder="Szukaj po nazwie klienta, usługi lub procesu" />
                <div class="select-wrap">
                  <select class="select" v-model="selectedCustomerId" @change="loadInteractiveCharts">
                    <option value="">Automatyczny wybór klienta</option>
                    <option v-for="option in customerFilterOptions" :key="option.value" :value="option.value">
                      {{ option.label }}
                    </option>
                  </select>
                </div>
                <button class="cta" :class="{ 'is-loading': loading || chartsLoading }" :disabled="loading || chartsLoading" @click="refreshAllData">
                  {{ loading || chartsLoading ? 'Odświeżanie...' : 'Odśwież dane z API' }}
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
              <p>Wykresy są zasilane danymi z endpointów FastAPI.</p>
              <div class="insight-grid">
                <div v-for="insight in dashboardInsights" :key="insight.label" class="insight-item">
                  <span>{{ insight.label }}</span>
                  <strong>{{ insight.value }}</strong>
                  <small>{{ insight.note }}</small>
                </div>
              </div>
              <div class="mini-chart-grid">
                <div class="mini-chart">
                  <div class="chart-header">
                    <strong>Przychód netto klientów</strong>
                    <span>Top 12 klientów według przychodu</span>
                  </div>
                  <div class="mini-insight">
                    <span>{{ revenueMiniInsight.label }}</span>
                    <strong>{{ revenueMiniInsight.value }}</strong>
                  </div>
                  <svg viewBox="0 0 280 120" class="sparkline" preserveAspectRatio="none" aria-label="Wykres przychodu klientów">
                    <defs>
                      <linearGradient id="revenueFill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stop-color="#ff6a1a" stop-opacity="0.42" />
                        <stop offset="100%" stop-color="#ff6a1a" stop-opacity="0.04" />
                      </linearGradient>
                    </defs>
                    <path :d="areaPath(revenueSeries)" fill="url(#revenueFill)"></path>
                    <path :d="linePath(revenueSeries)" fill="none" stroke="#ff6a1a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path>
                  </svg>
                </div>
                <div class="mini-chart">
                  <div class="chart-header">
                    <strong>Marża % usług</strong>
                    <span>Top 12 usług według marży</span>
                  </div>
                  <div class="mini-insight">
                    <span>{{ marginMiniInsight.label }}</span>
                    <strong>{{ marginMiniInsight.value }}</strong>
                  </div>
                  <svg viewBox="0 0 280 120" class="sparkline" preserveAspectRatio="none" aria-label="Wykres marży usług">
                    <defs>
                      <linearGradient id="marginFill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stop-color="#6fa8dc" stop-opacity="0.42" />
                        <stop offset="100%" stop-color="#6fa8dc" stop-opacity="0.04" />
                      </linearGradient>
                    </defs>
                    <path :d="areaPath(marginSeries)" fill="url(#marginFill)"></path>
                    <path :d="linePath(marginSeries)" fill="none" stroke="#6fa8dc" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path>
                  </svg>
                </div>
                <div class="mini-chart">
                  <div class="chart-header">
                    <strong>Intensywność pracy</strong>
                    <span>Przybliżenie na bazie godzin</span>
                  </div>
                  <div class="mini-insight">
                    <span>{{ intensityMiniInsight.label }}</span>
                    <strong>{{ intensityMiniInsight.value }}</strong>
                  </div>
                  <div class="vertical-bars">
                    <div v-for="(value, index) in slaSeries" :key="index" class="v-bar-wrap">
                      <div class="v-bar-value">{{ formatPercent(value, 2) }}</div>
                      <div class="v-bar"><span :style="{ height: barHeight(value, 100, 100) + '%' }"></span></div>
                      <div class="v-bar-label" :title="slaFullLabels[index]">{{ slaLabels[index] }}</div>
                    </div>
                  </div>
                </div>
                <div class="mini-chart">
                  <div class="chart-header">
                    <strong>Udział kosztów klientów</strong>
                    <span>Struktura kosztów top klientów</span>
                  </div>
                  <div class="mini-insight">
                    <span>{{ shareMiniInsight.label }}</span>
                    <strong>{{ shareMiniInsight.value }}</strong>
                  </div>
                  <div class="stacked-bar">
                    <span v-for="segment in clientMix" :key="segment.label" class="stacked-segment" :style="{ width: segment.value + '%', background: segment.color }"></span>
                  </div>
                  <div class="stack-legend">
                    <div v-for="segment in clientMix" :key="segment.label" class="legend-item">
                      <span class="legend-dot" :style="{ background: segment.color }"></span>
                      <span>{{ segment.label }} {{ formatPercent(segment.value, 2) }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </section>

        <section class="section" id="interactive-charts">
          <div class="section-header">
            <div>
              <h2>Wykresy</h2>
              <p>Wykresy menedżerskie osadzone bezpośrednio z endpointów FastAPI.</p>
            </div>
          </div>
          <p v-if="chartsLoading" class="status-note">Ładowanie wykresów...</p>
          <p v-if="chartsError" class="status-note error">{{ chartsError }}</p>
          <div class="card-grid">
            <article class="card plot-card">
              <h3>Waterfall: rentowność klienta</h3>
              <div id="chart-waterfall" class="plotly-container"></div>
            </article>
            <article class="card plot-card">
              <h3>Sunburst: wykorzystanie czasu</h3>
              <div id="chart-sunburst" class="plotly-container"></div>
            </article>
            <article class="card plot-card">
              <h3>Symulacja inflacyjna</h3>
              <div id="chart-inflation" class="plotly-container"></div>
            </article>
          </div>
        </section>

        <!-- POWER BI EMBED DEMO (łatwy do revertowania) -->
        <section class="section" id="powerbi-section">
          <div class="section-header">
            <div>
              <h2>Raport Power BI</h2>
              <p>Demo: Power BI Playground embed. Można zamiast tego użyć własnego workspace URL.</p>
            </div>
          </div>
          <div class="card-grid">
            <article class="card plot-card" id="powerbi-embed">
              <iframe title="Sample Report Demo" width="100%" height="541" src="https://playground.powerbi.com/sampleReportEmbed" frameborder="0" allowFullScreen="true"></iframe>
            </article>
          </div>
        </section>
        <!-- KONIEC POWER BI DEMO -->

        <section class="section" id="crm-overlay">
          <div class="section-header">
            <div>
              <h2>Warstwa CRM</h2>
              <p>Widok roboczy z KPI i tabelami zasilanymi bezpośrednio danymi z backendu.</p>
            </div>
          </div>
          <div class="card-grid">
            <article class="card data-card">
              <h3>Rentowność per klient</h3>
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Klient</th>
                    <th>Godziny</th>
                    <th>Koszt</th>
                    <th>Przychód netto</th>
                    <th>Marża %</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in filteredClients" :key="item.key">
                    <td>{{ item.label }}</td>
                    <td>{{ formatHours(item.total_hours) }}</td>
                    <td>{{ formatCurrency(item.total_cost) }}</td>
                    <td>{{ formatCurrency(item.revenue_net) }}</td>
                    <td>{{ formatPercent(item.margin_pct) }}</td>
                  </tr>
                </tbody>
              </table>
            </article>

            <article class="card data-card">
              <h3>Rentowność per usługa</h3>
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Usługa</th>
                    <th>Godziny</th>
                    <th>Średni koszt/h</th>
                    <th>Marża %</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in filteredServices" :key="item.key">
                    <td>{{ item.label }}</td>
                    <td>{{ formatHours(item.total_hours) }}</td>
                    <td>{{ formatHourly(item.avg_hourly_cost) }}</td>
                    <td>{{ formatPercent(item.margin_pct) }}</td>
                  </tr>
                </tbody>
              </table>
            </article>

            <article class="card data-card">
              <h3>Rentowność per proces</h3>
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Proces</th>
                    <th>Godziny</th>
                    <th>Koszt</th>
                    <th>Marża %</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in filteredProcesses" :key="item.key">
                    <td>{{ item.label }}</td>
                    <td>{{ formatHours(item.total_hours) }}</td>
                    <td>{{ formatCurrency(item.total_cost) }}</td>
                    <td>{{ formatPercent(item.margin_pct) }}</td>
                  </tr>
                </tbody>
              </table>
            </article>

            <article class="card data-card">
              <h3>Alerty</h3>
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Kod</th>
                    <th>Poziom</th>
                    <th>Opis</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(alert, index) in alerts" :key="alert.code + '-' + index">
                    <td>{{ alert.code }}</td>
                    <td>{{ alert.severity }}</td>
                    <td>{{ alert.message }}</td>
                  </tr>
                </tbody>
              </table>
            </article>
          </div>
        </section>
      </main>

      <footer class="footer">
      </footer>
    </div>
  `
}).mount('#app');
