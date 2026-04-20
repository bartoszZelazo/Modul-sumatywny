const { createApp } = Vue;

createApp({
    data() {
        return {
            searchTerm: '',
            industry: '',
            crmState: 'Warstwa nakładki gotowa do podpięcia CRM',
            kpis: [
                { title: 'Marża kontrybucyjna', value: '34,8%', trend: '+2,1 pp', note: 'Miesiąc do miesiąca' },
                { title: 'Wykorzystanie', value: '82%', trend: '+5%', note: 'Zespoły operacyjne' },
                { title: 'Backlog', value: '126', trend: '-9%', note: 'Otwarte sprawy' },
                { title: 'Rentowność klienta', value: '1,42 mln zł', trend: '+11%', note: 'Top segment' }
            ],
            revenueSeries: [42, 48, 45, 53, 61, 58, 66, 71, 77, 74, 81, 92],
            marginSeries: [28, 30, 31, 29, 33, 35, 37, 36, 39, 40, 41, 44],
            slaSeries: [88, 86, 89, 91, 90, 92, 93, 94],
            clientMix: [
                { label: 'Klient A', value: 38, color: '#ff6a1a' },
                { label: 'Klient B', value: 24, color: '#6fa8dc' },
                { label: 'Klient C', value: 18, color: '#2f7dca' },
                { label: 'Inni', value: 20, color: '#c7cbe2' }
            ],
            crmHighlights: [
                { label: 'Aktywne konta', value: '18' },
                { label: 'Nowe sprawy', value: '24' },
                { label: 'Ryzyko kontraktu', value: '3' }
            ]
        };
    },
    methods: {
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
        }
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
                <span class="accent">Moduł rentowności</span> z raportowaniem Power BI.
              </h1>
              <div class="hero-copy">
                <p>
                  Panel pokazuje rentowność, koszty, przychody i KPI operacyjne w jednym widoku.
                </p>
                <p>
                  Interfejs działa jako nakładka dla CRM i prezentuje dane przykładowe oraz wykresy.
                </p>
              </div>

              <div class="hero-metrics">
                <div class="metric">
                  <div class="metric-icon">◎</div>
                  <div>
                    <strong>Operacyjne KPI</strong>
                    <span>SLA, backlog, utilization i produktywność</span>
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
                    <strong>Power BI ready</strong>
                    <span>Widoki SQL, API i eksport do BI</span>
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
                <input class="input" v-model="searchTerm" placeholder="Wpisz nazwę stanowiska" />
                <div class="select-wrap">
                  <select class="select" v-model="industry" required>
                    <option value="" disabled hidden>Wybierz branżę</option>
                    <option>HR Consulting</option>
                    <option>IT Contracting</option>
                    <option>Payroll Consulting</option>
                    <option>Executive Search</option>
                  </select>
                </div>
                <button class="cta">Pokaż panel rentowności</button>
              </div>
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
              <p>Przychód, koszt i marża pokazane na bieżąco.</p>
              <div class="mini-chart-grid">
                <div class="mini-chart">
                  <div class="chart-header">
                    <strong>Przychód 12M</strong>
                    <span>Wzrost i sezonowość</span>
                  </div>
                  <svg viewBox="0 0 280 120" class="sparkline" preserveAspectRatio="none" aria-label="Wykres przychodu">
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
                    <strong>Marża 12M</strong>
                    <span>Stabilność operacyjna</span>
                  </div>
                  <svg viewBox="0 0 280 120" class="sparkline" preserveAspectRatio="none" aria-label="Wykres marży">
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
                    <strong>SLA tygodniowe</strong>
                    <span>Obsługa operacyjna</span>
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
                    <strong>Miks klientów</strong>
                    <span>Struktura przychodu</span>
                  </div>
                  <div class="stacked-bar">
                    <span v-for="(segment, index) in clientMix" :key="segment.label" class="stacked-segment" :style="{ width: segment.value + '%', background: segment.color }"></span>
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
                <p>Widok na raport Power BI albo dane z API Django.</p>
              </div>
            </article>
          </div>
        </section>

        <section class="section" id="crm-overlay">
          <div class="section-header">
            <div>
              <h2>Nakładka dla CRM</h2>
              <p>Widok roboczy z KPI, wykresami i miejscem na integrację CRM.</p>
            </div>
          </div>
          <div class="card-grid">
            <article class="card" style="grid-column: span 12;">
              <h3>Power BI view ready</h3>
              <p>
                Widok jest przygotowany pod osadzenie raportu lub podłączenie danych z API Django.
              </p>
            </article>
          </div>
        </section>
      </main>

      <footer class="footer">
      </footer>
    </div>
  `
}).mount('#app');
