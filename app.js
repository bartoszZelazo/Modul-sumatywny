const { createApp } = Vue;

createApp({
  data() {
    return {
      apiBaseUrl: 'http://localhost:8001/api/v1',
      chartsApiBaseUrl: 'http://localhost:8001/api/charts',
      searchTerm: '',
      industry: '',
      crmState: 'Warstwa nakladki gotowa do podpiecia CRM',
      loading: false,
      chartsLoading: false,
      error: '',
      chartsError: '',
      kpis: [
        { title: 'Koszt calkowity', value: '-', trend: 'LIVE', note: 'Dane z bazy' },
        { title: 'Przychod netto', value: '-', trend: 'LIVE', note: 'Dane CRM' },
        { title: 'Marza laczna', value: '-', trend: 'LIVE', note: 'Przychod - koszt' },
        { title: 'Liczba alertow', value: '-', trend: 'LIVE', note: 'Dane z bazy' }
      ],
      clients: [],
      services: [],
      processes: [],
      alerts: [],
      revenueSeries: [],
      marginSeries: [],
      slaSeries: [],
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
        throw new Error(`Blad API: ${response.status}`);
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
        throw new Error(`Blad wykresu: ${response.status}`);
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
        { title: 'Koszt calkowity', value: this.formatCurrency(totalCost), trend: 'LIVE', note: 'Na podstawie timesheetow' },
        { title: 'Przychod netto', value: this.formatCurrency(totalRevenue), trend: 'LIVE', note: 'Po rabatach CRM' },
        { title: 'Marza laczna', value: `${this.formatCurrency(totalMargin)} (${totalMarginPct.toFixed(1)}%)`, trend: 'LIVE', note: 'Przychod netto - koszt' },
        { title: 'Liczba alertow', value: String(this.alerts.length), trend: 'LIVE', note: 'Reguly rentownosci' },
      ];
    },
    updateCharts() {
      const topClients = this.clients.slice(0, 12);
      const topServices = this.services.slice(0, 12);

      this.revenueSeries = topClients.map((item) => this.toNumber(item.revenue_net));
      this.marginSeries = topServices.map((item) => this.toNumber(item.margin_pct));
      this.slaSeries = this.clients.slice(0, 8).map((item) => {
        const hours = this.toNumber(item.total_hours);
        return Math.min(100, Math.max(0, Math.round((hours / 10) * 100)));
      });

      const mixBase = this.clients.slice(0, 4);
      const totalMixCost = mixBase.reduce((sum, item) => sum + this.toNumber(item.total_cost), 0) || 1;
      const colors = ['#ff6a1a', '#6fa8dc', '#22004b', '#8a63d2'];
      this.clientMix = mixBase.map((item, index) => ({
        label: item.label,
        value: Math.max(1, Math.round((this.toNumber(item.total_cost) / totalMixCost) * 100)),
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

        this.crmState = 'Dane pobrane z API FastAPI';
        this.updateKpis();
        this.updateCharts();
      } catch (err) {
        this.error = err?.message || 'Nie udalo sie pobrac danych z API.';
        this.crmState = 'Blad polaczenia z API';
      } finally {
        this.loading = false;
      }
    },
    async loadInteractiveCharts() {
      this.chartsLoading = true;
      this.chartsError = '';
      try {
        const customerCandidate = Number.parseInt(this.searchTerm, 10);
        const customerId = Number.isFinite(customerCandidate) ? customerCandidate : undefined;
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
        this.chartsError = err?.message || 'Nie udalo sie zaladowac wykresow Plotly.';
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
            <span>Modul Rentownosci</span>
          </div>
          <nav class="nav" aria-label="Glowna nawigacja">
            <a href="#dashboard">Dashboard</a>
            <a href="#interactive-charts">Wykresy</a>
            <a href="#crm-overlay">CRM</a>
            <a href="#powerbi">Power BI</a>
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
                <span class="accent">Modul rentownosci</span> z raportowaniem Power BI.
              </h1>
              <div class="hero-copy">
                <p>
                  Panel pokazuje rentownosc, koszty, przychody i KPI operacyjne w jednym widoku.
                </p>
              </div>

              <div class="hero-metrics">
                <div class="metric">
                  <div class="metric-icon">◎</div>
                  <div>
                    <strong>Operacyjne KPI</strong>
                    <span>SLA, backlog, utilization i produktywnosc</span>
                  </div>
                </div>
                <div class="metric">
                  <div class="metric-icon">▣</div>
                  <div>
                    <strong>Rentownosc per klient</strong>
                    <span>Przychod, koszt i marza w jednym widoku</span>
                  </div>
                </div>
                <div class="metric">
                  <div class="metric-icon">◌</div>
                  <div>
                    <strong>Power BI ready</strong>
                    <span>Widoki SQL, API i eksport do BI</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="search-panel" aria-label="Wyszukiwarka ofert i dashboard startowy">
              <div class="crm-strip">
                <span class="crm-chip">Nakladka CRM</span>
                <span class="crm-state">{{ crmState }}</span>
              </div>
              <div class="search-grid">
                <input class="input" v-model="searchTerm" placeholder="Szukaj po nazwie klienta/uslugi/procesu" />
                <div class="select-wrap">
                  <select class="select" v-model="industry" required>
                    <option value="" disabled hidden>Wybierz branze</option>
                    <option>HR Consulting</option>
                    <option>IT Contracting</option>
                    <option>Payroll Consulting</option>
                    <option>Executive Search</option>
                  </select>
                </div>
                <button class="cta" @click="refreshAllData">Odswiez dane z API</button>
              </div>
              <p v-if="loading" class="status-note">Ladowanie danych...</p>
              <p v-if="error" class="status-note error">{{ error }}</p>
            </div>
          </div>
        </section>

        <section class="section" id="dashboard">
          <div class="section-header">
            <div>
              <h2>Panel operacyjny</h2>
              <p>Najwazniejsze KPI, rentownosc i wykresy w jednym widoku.</p>
            </div>
          </div>
          <div class="card-grid">
            <article v-for="item in kpis" :key="item.title" class="card kpi-card">
              <h3>{{ item.title }}</h3>
              <div class="kpi-value">{{ item.value }}</div>
              <div class="kpi-trend">{{ item.trend }} <span>{{ item.note }}</span></div>
            </article>

            <article class="card dashboard-card">
              <h3>Rentownosc</h3>
              <p>Wykresy sa zasilane danymi z endpointow FastAPI.</p>
              <div class="mini-chart-grid">
                <div class="mini-chart">
                  <div class="chart-header">
                    <strong>Przychod netto klientow</strong>
                    <span>Top 12 klientow po przychodzie</span>
                  </div>
                  <svg viewBox="0 0 280 120" class="sparkline" preserveAspectRatio="none" aria-label="Wykres kosztu klientow">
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
                    <strong>Marza % uslug</strong>
                    <span>Top 12 uslug po marzy</span>
                  </div>
                  <svg viewBox="0 0 280 120" class="sparkline" preserveAspectRatio="none" aria-label="Wykres kosztu godzinowego uslug">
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
                    <strong>Intensywnosc pracy</strong>
                    <span>Przyblizenie na bazie godzin</span>
                  </div>
                  <div class="vertical-bars">
                    <div v-for="(value, index) in slaSeries" :key="index" class="v-bar-wrap">
                      <div class="v-bar-value">{{ value }}%</div>
                      <div class="v-bar"><span :style="{ height: barHeight(value, 100, 100) + '%' }"></span></div>
                    </div>
                  </div>
                </div>
                <div class="mini-chart">
                  <div class="chart-header">
                    <strong>Miks klientow</strong>
                    <span>Struktura kosztu top klientow</span>
                  </div>
                  <div class="stacked-bar">
                    <span v-for="segment in clientMix" :key="segment.label" class="stacked-segment" :style="{ width: segment.value + '%', background: segment.color }"></span>
                  </div>
                  <div class="stack-legend">
                    <div v-for="segment in clientMix" :key="segment.label" class="legend-item">
                      <span class="legend-dot" :style="{ background: segment.color }"></span>
                      <span>{{ segment.label }} {{ segment.value }}%</span>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article class="card sidebar-card" id="powerbi">
              <div class="pbi-badge">Power BI</div>
              <h3 style="margin-top: 14px">Panel raportowy</h3>
              <div class="pbi-frame">
                <strong>Embed lub API</strong>
                <p>Widok na raport Power BI albo dane z API FastAPI.</p>
              </div>
            </article>
          </div>
        </section>

        <section class="section" id="interactive-charts">
          <div class="section-header">
            <div>
              <h2>Interaktywne wykresy Plotly</h2>
              <p>Wykresy menedzerskie osadzone bezposrednio z endpointow FastAPI.</p>
            </div>
          </div>
          <p v-if="chartsLoading" class="status-note">Ladowanie wykresow...</p>
          <p v-if="chartsError" class="status-note error">{{ chartsError }}</p>
          <div class="card-grid">
            <article class="card plot-card">
              <h3>Waterfall: rentownosc klienta</h3>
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

        <section class="section" id="crm-overlay">
          <div class="section-header">
            <div>
              <h2>Nakladka dla CRM</h2>
              <p>Widok roboczy z KPI i tabelami zasilanymi bezposrednio danymi z backendu.</p>
            </div>
          </div>
          <div class="card-grid">
            <article class="card data-card">
              <h3>Rentownosc per klient</h3>
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Klient</th>
                    <th>Godziny</th>
                    <th>Koszt</th>
                    <th>Przychod netto</th>
                    <th>Marza %</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in filteredClients" :key="item.key">
                    <td>{{ item.label }}</td>
                    <td>{{ formatHours(item.total_hours) }}</td>
                    <td>{{ formatCurrency(item.total_cost) }}</td>
                    <td>{{ formatCurrency(item.revenue_net) }}</td>
                    <td>{{ toNumber(item.margin_pct).toFixed(1) }}%</td>
                  </tr>
                </tbody>
              </table>
            </article>

            <article class="card data-card">
              <h3>Rentownosc per usluga</h3>
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Usluga</th>
                    <th>Godziny</th>
                    <th>Sredni koszt/h</th>
                    <th>Marza %</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in filteredServices" :key="item.key">
                    <td>{{ item.label }}</td>
                    <td>{{ formatHours(item.total_hours) }}</td>
                    <td>{{ formatHourly(item.avg_hourly_cost) }}</td>
                    <td>{{ toNumber(item.margin_pct).toFixed(1) }}%</td>
                  </tr>
                </tbody>
              </table>
            </article>

            <article class="card data-card">
              <h3>Rentownosc per proces</h3>
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Proces</th>
                    <th>Godziny</th>
                    <th>Koszt</th>
                    <th>Marza %</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in filteredProcesses" :key="item.key">
                    <td>{{ item.label }}</td>
                    <td>{{ formatHours(item.total_hours) }}</td>
                    <td>{{ formatCurrency(item.total_cost) }}</td>
                    <td>{{ toNumber(item.margin_pct).toFixed(1) }}%</td>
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
