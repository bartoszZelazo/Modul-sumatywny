# AGENTS.md — przewodnik dla agentów AI

> **Cel pliku:** dać AI pracującemu nad projektem wszystko, co musi wiedzieć, **zanim** zacznie czytać pliki źródłowe. Ogranicza liczbę `Read`/`Grep`/`Glob` i zużycie tokenów. Aktualizuj, gdy zmienia się architektura.

---

## 0. Obowiązek aktualizacji dokumentacji ⚠️

**Po każdej zmianie w projekcie agent MUSI sprawdzić i zaktualizować odpowiedni plik `.md`:**

| Co zmieniłeś | Co zaktualizuj |
|---|---|
| Formuła obliczeniowa (koszt, marża, SLA, backlog, predyktor itp.) | **`OBLICZENIA.md`** + `AGENTS.md` §6 jeśli zmienia się magic number |
| Nowy endpoint / zmiana parametrów istniejącego | `AGENTS.md` §5 (Endpointy API) |
| Nowa tabela / kolumna w bazie | `AGENTS.md` §4 (Modele danych) |
| Nowy plik / przeniesienie pliku | `AGENTS.md` §3 (Mapa repo) |
| Zmiana stacku, portu, sposobu uruchomienia | `AGENTS.md` §2 + `README.md` jeśli istnieje |
| Nowa pułapka / nieoczywiste zachowanie | `AGENTS.md` §6 (Gotchas) |
| Zmiana konwencji (nazewnictwo, styl, język) | `AGENTS.md` §7 + `CLAUDE.md` / `.cursorrules` / `.github/copilot-instructions.md` jeśli dotyczy top-5 zasad |
| Nowa „typowa zmiana" warta opisania | `AGENTS.md` §8 |

**Zasada:** dokumentacja jest częścią zmiany, nie dodatkiem. PR/commit bez aktualizacji `.md` przy zmianie z tabeli wyżej jest niekompletny. Jeśli widzisz że istniejąca treść `.md` jest sprzeczna z kodem — to bug w dokumentacji, zgłoś lub popraw.

---

## 1. Czym jest projekt (1 akapit)

**Moduł Rentowności** — webaplikacja PL pokazująca rentowność klientów/usług w firmie usługowej. Frontend = Vue 3 z CDN (bez buildu), backend = FastAPI + pandas + Plotly (figury renderowane server-side jako JSON), baza = PostgreSQL 17. Wszystkie wykresy mają trzy widoki: **operacyjny**, **managerski**, **zarządczy**. Dane demo: 6 klientów (111111–188888), 18 miesięcy (01.2025–06.2026). Aplikacja akademicka — projekt sumatywny.

---

## 2. Stack i uruchomienie

| Warstwa | Tech | Port |
|---|---|---|
| DB | PostgreSQL 17 (Docker) | 8000 → 5432 |
| Backend | Python 3.12 · FastAPI · SQLAlchemy · pandas · Plotly | 8001 |
| Frontend | Vue 3 (CDN) · Plotly.js 2.35.2 · vanilla CSS | 8080 |

```bash
cd database && docker-compose up --build   # DB + backend (port 8001); --build wymagany po zmianach w backendzie (§6)
python -m http.server 8080                  # frontend z katalogu głównego (lub VS Code Live Server, port 5500)
```

- Brak `start.py` — DB+backend startują przez `docker-compose` w `database/`, frontend osobno (statyczny serwer plików).
- CORS dozwala porty `8080` i `5500` (+ warianty `127.0.0.1`) — patrz `config.py`.
- API docs: `http://localhost:8001/docs`

---

## 3. Mapa repo (gdzie czego szukać)

```
/
├── index.html                  # 26 linii, mount Vue + Plotly locale PL
├── app.js                      # 1689 linii — CAŁY frontend (data/computed/methods/template inline)
│                               #   data()      l. 4
│                               #   computed    l. 112–393
│                               #   watch       l. 395–420
│                               #   methods     l. 422–1047
│                               #   template    l. 1048+
├── styles.css                  # 2528 linii — wszystkie style
├── AGENTS.md                   # ten plik
├── CLAUDE.md                   # wskaźnik dla Claude Code
├── .cursorrules                # wskaźnik dla Cursor
├── .github/copilot-instructions.md  # wskaźnik dla Copilot
├── OBLICZENIA.md               # ściąga z formuł (dla prowadzących)
├── backend/
│   ├── Dockerfile              # python:3.12-slim, kopiuje kod (UWAGA: brak volume mount)
│   ├── requirements.txt
│   └── app/
│       ├── main.py             # FastAPI app, montuje routery
│       ├── core/config.py      # pydantic-settings, DATABASE_URL, CORS
│       ├── db/session.py       # SQLAlchemy engine + get_db()
│       └── api/routes/
│           ├── health.py       # /api/v1/health
│           ├── profitability.py# /api/v1/clients|services|alerts
│           ├── calculator.py   # /api/v1/catalog, /api/v1/projection
│           ├── charts.py       # /api/charts/* (NAJWAŻNIEJSZY — 1166 linii)
│           └── admin.py        # /admin/* — CRUD na entry/customer/service/crm
└── database/
    ├── docker-compose.yml      # db + backend
    ├── init.sql                # cały schemat + seed (CREATE EXTENSION unaccent na górze)
    ├── cennik.csv              # ładowane przez init.sql
    └── t_prac.csv              # ładowane przez init.sql
```

---

## 4. Modele danych (PostgreSQL)

Pełny schemat w `database/init.sql`. Kluczowe tabele:

| Tabela | Klucz | Po co |
|---|---|---|
| `entry` | `id` | Timesheety: `user_id`, `service_id`, `customer_id`, `day`, `duration` (INTERVAL), `state` |
| `service` | `id` | Drzewo usług (`parent_id` → grupa nadrzędna) |
| `customer` | `id` | Lista klientów (id = 111111..188888) |
| `user` | `id` | Pracownicy (id INT mapowane do `t_prac.prac_id`) |
| `t_prac` | `prac_id` | Stawki miesięczne PLN + dział (`jednostka`) |
| `crm_contracts` | `id` | Przychody: `revenue_gross`, `discount_pct`, `period_date`, `customer_id` |
| `customer` | `id` | `id` + `name`; `_client_financials` dociąga `customer_name` (join), używane przez margin-variance |
| `cennik` | `id` (VARCHAR) | Katalog usług z polami opisowymi (`dzial`, `rodzaj_uslugi`, `usluga`) |

**Łączenie kosztu z przychodem:** koszt liczony z `entry × t_prac.stawka / 160`. Przychód osobno z `crm_contracts`. Klucz = `customer_id` + okres.

---

## 5. Endpointy API (skrót)

Pełna lista w `backend/app/api/routes/`. Wszystkie `/api/charts/*` przyjmują:
- `start_date`, `end_date` (date, opcjonalne)
- `customer_id` (int) **lub** `customer_ids` (CSV np. `111111,133333`)

```
GET  /api/v1/health
GET  /api/v1/health/db
GET  /api/v1/clients|services                  # ProfitabilityResponse (KPI + tabela)
GET  /api/v1/alerts                            # marża < 15% itp.
GET  /api/v1/catalog                           # lista usług dla predyktora
POST /api/v1/projection                        # predykcja rentowności kontraktu

GET  /api/charts/waterfall-profitability       # PLOTLY JSON
GET  /api/charts/stacked-utilization           # wykres struktury czasu per pracownik/usługa
                                               # ?branch= ?drill_user_id= ?sort_by= ?utilization_page=1..N
GET  /api/charts/stacked-utilization-branches  # lista działów (JSON {branches:[...]})
GET  /api/charts/stacked-revenue-cost-top10    # ?top_n=3..100 (domyślnie 10); ?sort_by=profit_desc|profit_asc; 2 trace (Zysk=blue_dark / Strata=accent) z legendą, sort+head wg sort_by, hover = nazwa+ID; height=420
GET  /api/charts/margin-variance               # ?top_n=3..100 (domyślnie 12); ?sort_by=revenue_desc|margin_desc|margin_asc|variance_desc (variance=planned_margin_pct−margin_pct); oś X = ID klienta, hover = nazwa+przychód netto (customdata 2D); height=420
GET  /api/charts/dashboard-operational         # { left, right } — dwa figury osobno
                                               # ?margin_threshold=0..100 (domyślnie 20); left = 3 gauge: Koszt/Przychód %, % klientów z marżą ≥ próg (denom = wszyscy klienci), Średni rabat %; right = donut billable/non-billable/backlog
GET  /api/charts/dashboard-manager             # split w JS (splitManagerDashboard)
GET  /api/charts/dashboard-executive           # split w JS (splitExecutiveDashboard) → heatmap + scatter
                                               # ?heatmap_mode=departments|clients (domyślnie: departments)
                                               # ?heatmap_page=1..N (obie tryby; clients = 25 / strona, departments = 10 / strona)
                                               # scatter „Analiza rentowności usług": oś X = Koszty (labor_cost), Y = Przychód (revenue_net), wielkość bąbla = |Dochód| (profit), kolor = zysk; tooltip Usługa/Dział/Przychód/Zysk/Koszty/Liczba klientów; osie + separatory ustawiane w splitExecutiveDashboard (separators ". ", tickformat ",.0f", ticksuffix " PLN")

GET  /admin                                    # listy tabel administracyjnych
GET/PUT /admin/entries, /admin/crm-contracts
GET  /admin/customers, /admin/services
```

**Konwencja:** `/api/v1/*` zwraca JSON danych, `/api/charts/*` zwraca **Plotly figure JSON** gotowy do `Plotly.newPlot(id, fig.data, fig.layout)`.

### Parametry sortowania `/api/charts/stacked-utilization`

| `sort_by` | Opis |
|---|---|
| `hours_desc` (domyślne) | Suma godzin malejąco |
| `hours_asc` | Suma godzin rosnąco |
| `name_asc` / `name_desc` | Alfabetycznie (z obsługą polskich znaków) |
| `clients_desc` / `clients_asc` | Liczba obsługiwanych klientów |
| `cost_desc` / `cost_asc` | Koszt pracy (labor_cost) |
| `dzial_name` | Dział + nazwisko |

---

## 6. Gotchas (najczęstsze pułapki) ⚠️

1. **Backend w Dockerze NIE ma volume mountu.** Edycja `backend/app/**.py` wymaga `docker-compose up --build` w `database/`. Sam restart kontenera **nie wystarczy** — kod jest wbudowany w obraz.
2. **`app.js` to JEDEN PLIK 1689 linii** — wszystko: data(), computed (l. 112–393), watch (l. 395–420), methods (l. 422–1047), template (l. 1048+). Brak modułów, brak buildu. Edytuj w miejscu.
3. **Vue 3 CDN, prod build** — żadnych `<script setup>`, żadnego JSX. Template jako string template literal w `app.js`. Brak hot reload — F5 wystarczy.
4. **Polskie nazwy zmiennych w SQL** (`dzial`, `jednostka`, `czynnosc_id`, `rodzaj_czynnosci_nazwa`) — nie tłumacz, są spójne z `init.sql` i CSV.
5. **Encoding**: pliki są UTF-8 z polskimi znakami. Nie zepsuj kodowania w `Edit`.
6. **`160` = norma godzin/miesiąc** — magic number używany przy `stawka / 160`. Globalna stała (nie ma pliku z konfigiem).
7. **Filtr klienta: dwa parametry** — `customer_id` (1 klient) **lub** `customer_ids` (CSV). Helper: `_resolve_customer_ids` w `charts.py:28`.
8. **`filters` vs `appliedFilters`** w `app.js` — pierwszy to pending (inputy), drugi to faktyczny stan wykresów. Sync przez `applyFilters()` / debounce `scheduleFilterSync()`.
9. **SLA usunięty z panelu operacyjnego** — lewy panel `dashboard-operational` to teraz 3 realne gauge (Koszt/Przychód %, % klientów z marżą ≥ `margin_threshold`, Średni rabat %), liczone z `_client_financials` + `_revenue_dataframe`. Donut (right) nadal ma syntetyczny **Backlog** = `non_billable × 0.35`. Patrz `OBLICZENIA.md`.
10. **Billing model** wykrywany ze stringa w `cennik.usluga` (słowa: „kwota ustalona", „x ilość", „rh / szt", „opłata miesięczna"). Mapowanie w `calculator.py` i powielone w `app.js` (computed `selectedService`, `projectionShowHours/Units`).
11. **`dashboard-operational` zwraca `{left, right}`** (dwa figury). `dashboard-manager`/`-executive` zwracają jeden figure rozbijany w JS przez `splitManagerDashboard` / `splitExecutiveDashboard`.
12. **Stare/martwe niedopuszczalne** — nie wprowadzaj `// removed` / re-exportów, projekt jest mały, można po prostu usuwać.
13. **Heatmapa zarządcza — `has_data` przez `pivot.notna()` przed `fillna`**. Kod wykrywa brakujące komórki przez sprawdzenie NaN w pivocie PRZED wywołaniem `fillna(0.0)`. NIE używaj `set` z Timestampami do porównań — zawodne. Patrz `_stacked_utilization_figure` i `dashboard_executive`.
14. **Heatmapa — `categoryarray` obowiązkowe.** Plotly.js sortuje etykiety osi Y case-insensitively, Python case-sensitively → rozbieżność tooltip vs wyświetlana etykieta. Zawsze ustawiaj `yaxis.categoryorder="array"` + `categoryarray=y_labels_short` dla heatmapy.
15. **Heatmapa — duplikaty po truncacji.** Jeśli dwa działy mają ten sam prefiks (np. „OBSZAR ZARZĄDZANIA..."), `_truncate_unique()` wydłuża prefiks aż etykiety będą unikalne. Plotly traktuje duplikaty jako jedną kategorię.
16. **Sortowanie stacked-utilization — polskie znaki.** `sort_values` w pandas nie zna polskiego locale. Przed sortowaniem alphabetycznym twórz kolumnę `pracownik_sort` z zamienionym `ą→a, ć→c, ę→e, ł→l` itd. przez `str.maketrans`.
17. **Plotly horizontal bar — odwrócona oś Y.** `categoryarray[0]` = dół wykresu, `categoryarray[-1]` = góra. Przy sortowaniu malejącym przekazuj `list(reversed(display_order))` do `categoryarray`, żeby TOP sortowania był na górze.
18. **Plotly locale PL** — `plotly-locale-pl-latest.js` załadowany w `index.html`, `locale: "pl"` w każdym wywołaniu `Plotly.react()` przez `renderPlot()`. Działa globalnie dla wszystkich wykresów.
19. **`init.sql` wymaga `unaccent`** — `CREATE EXTENSION IF NOT EXISTS unaccent;` na początku pliku. Używane do generowania emaili bez polskich znaków dla pracowników demo.
20. **Dane demo pracowników** — 120 unikalnych par imię+nazwisko w CTE `names` w `init.sql`. Zmiana wymaga `docker-compose down -v && docker-compose up` (flaga `-v` czyści volume bazy).
21. **Predyktor jest w widoku managerskim** (kontener `mgr-chart-projection`), **liczy się automatycznie** — brak przycisku „Policz predykcję". Zmiana usługi lub dowolnego pola `projectionForm` odpala `runProjection` przez `scheduleProjectionSync` (debounce 400 ms, analogicznie do `scheduleFilterSync`). `runProjection` nadal wołany też w `_loadManagerCharts`. Watch jest osobny od `filters`/`appliedFilters`. **`scheduleProjectionSync` renderuje TYLKO gdy `currentView === "manager"`** — inaczej Plotly zainicjowałby wykres przy zerowej szerokości (kontener `v-show` = `display:none`) i wykres zostałby wąski. Nie usuwaj tego guardu.

---

## 7. Konwencje kodu

- **Język UI:** polski. Wszystkie etykiety, tooltipy, błędy → polski.
- **Komentarze:** minimum. Tylko gdy WHY nie jest oczywiste. Nie pisać docstringów >1 linii.
- **Style:** klasy CSS kebab-case, BEM-ish (`operational-left-panel`, `multiselect-dropdown`). `styles.css` jest długi ale segmentowany komentarzami — `Grep` po sekcji szybciej niż czytanie całości.
- **Plotly layout** — używaj `BRAND_COLORS` z `charts.py:16`. Dla osi: `automargin: true` + `title.standoff: 20` + `ticklabelstandoff: 8` (etykiety nie stykają się z wykresem — stosowane na scatter + wszystkich wykresach managerskich). Separator tysięcy/dziesiętny per-figure: `layout.separators` (np. `". "` = spacja tysięcy, kropka dziesiętna — nadpisuje pl-locale).
- **Daty:** ISO `YYYY-MM-DD` w API, `DD.MM.YYYY` w UI gdy formatowane.
- **Liczby:** `formatCurrency` / `formatPercent` w `app.js:308-317`. PLN.

---

## 8. Typowe zadania → gdzie iść

| Zadanie | Pliki |
|---|---|
| Dodać nowy wykres | `charts.py` (endpoint) + `app.js` (`_loadXxxCharts` + container w template) |
| Zmienić formułę liczenia | `charts.py` (najpierw `_labor_dataframe`) lub `profitability.py`. Aktualizuj `OBLICZENIA.md`! |
| Dodać filtr globalny | `app.js` `filters` + `appliedFilters` + `buildChartUrl` + parametr w `charts.py` |
| Edycja stylów wykresu | `charts.py` (layout Plotly) — NIE w CSS |
| Edycja layoutu strony | `styles.css` + template w `app.js` (l. 832+) |
| Nowy endpoint CRUD | `admin.py` + sekcja w `app.js` |
| Predyktor (nowa logika) | `calculator.py` (backend) + `runProjection`/`_renderProjectionChart` w `app.js`. Auto-trigger: watch `selectedServiceId`+`projectionForm` → `scheduleProjectionSync` (debounce 400 ms) |

---

## 9. Co JEST i co NIE JEST gotowe

**JEST:**
- 3 widoki (operational/manager/executive) z osobnymi zestawami wykresów
- Filtr okresu + multi-select klientów + chipsy aktywnych filtrów
- Waterfall agregujący po N klientach (`_resolve_customer_ids`)
- Panel operacyjny: 3 gauge rentowności (Koszt/Przychód %, % klientów z marżą ≥ próg z polem input, Średni rabat %) + donut billable/non-billable/backlog (subplot, height=460)
- Predyktor rentowności z dynamicznymi polami (zależnie od `billing_model`) — **w widoku managerskim**, **liczony automatycznie** (debounce 400 ms na `selectedServiceId` + `projectionForm`, bez przycisku „Policz"). **Wybór usługi = drzewo rozwijane** (dzial → rodzaj_uslugi → podrodzaj_uslugi → usluga-liść): computed `serviceTree` (zagnieżdżone) + `treeRows` (spłaszczone wg `treeExpanded`), `onTreeRowClick` toggluje gałąź lub ustawia `selectedServiceId` na liściu, `expandPathToService` rozwija ścieżkę do zaznaczonego. Klasy `.service-tree/.tree-row/.tree-caret`. Katalog `/calculator/catalog` zwraca pełną hierarchię (bez zmian backendu). **Cennik = 9 działów** (IT, Płace, Kadry, HR Consulting, Consumer Goods, ISO/RODO, Zespół ds. Personalnych, Obszar Usług Kadrowo-Płacowych, Wdrożeń IT); nazwy `dzial` dobrane tak, by `jednostka ILIKE %dzial%` w `_department_rate` trafiało w realne jednostki org (te same co heatmapa działowa). Zmiana cennik.csv → reseed `docker-compose down -v && up`.
- Sekcja admin (edycja entry/crm_contracts inline)
- **Trend marży** — rozszerzony tooltip: przychód, koszt, kwota marży, top klient miesiąca, top dział kosztowy; polskie nazwy miesięcy na osi X; adaptacyjne ticki (max ~8 etykiet)
- **Struktura czasu: pracownik → klient** — 9 opcji sortowania, scroll wewnętrzny przy dużej liczbie pracowników, brak kategorii „Pozostali klienci"
- **Heatmapa zarządcza** — tryb klientów / działów (przycisk), szare komórki = brak danych (sentinel colorscale), pionowe linie między miesiącami (xgap=2), polskie skróty miesięcy, truncate_unique dla długich nazw działów
- Polskie UI w Plotly (modebar, tooltipy) przez `plotly-locale-pl-latest.js`
- **Regulowany TOP N** (selektor 5–50) + **selektor sortowania** dla `stacked-top10` i `margin-variance` w widoku managerskim (`top10N`/`varianceTopN` + `zyskSort`/`varianceSort` → `reloadTop10`/`reloadVariance`); sort_by steruje wyborem **i** kolejnością (model B)
- **Margin-variance: oś X = ID klienta**, hover = pełna nazwa (`customer.name (ID …)`)
- **Tabela managerska paginowana** (50/stronę, `managerTablePageRows`/`managerTablePageCount`); strona resetuje się przy zmianie filtra marży lub sortowania

**Świadome uproszczenia / fake dane:**
- Backlog (donut operacyjny) to **syntetyczne KPI** (`non_billable × 0.35`, nie z prawdziwych pomiarów). SLA usunięty.
- **Klienci stratni** — w seedzie `crm_contracts` klienty o `id % 10 IN (4, 9)` dostają zaniżony `revenue_gross` (20–130 PLN/mies., poniżej kosztu pracy) → ujemny zysk → pomarańczowy słupek „Strata" na `stacked-revenue-cost-top10`. Reszta klientów dochodowa. Zmiana progu = `init.sql` (sekcja crm_contracts) + reseed `docker-compose down -v && up`.
- `crm_contracts` to dane testowe, nie real CRM
- Brak autentykacji / autoryzacji
- Brak walidacji wejść poza `_resolve_customer_ids`

---

## 10. Skróty mentalne (gdy AI ma decydować)

- **„Czy to bug, czy feature?"** → sprawdź `OBLICZENIA.md` i ten plik §6. Wiele „dziwactw" jest celowe (np. mnożnik 0,35).
- **„Czy refaktorować?"** → projekt akademicki, deadline. **Nie refaktoruj proaktywnie**. Naprawiaj punktowo.
- **„Czy dodać testy?"** → brak suite. Nie dodawaj bez prośby.
- **„Build się nie udaje"** → 90% przypadków = stary obraz Docker. `docker-compose up --build`.
- **„Czy CSS jest globalny?"** → tak, jeden `styles.css`. Klasa może być używana w kilku miejscach — `Grep` przed zmianą.

---

## 11. Dla kontekstu: pliki, które rzadko warto czytać w całości

- `app.js` (1689 l.) — `Grep` po nazwie metody. Sekcje: data l.4, computed l.112, watch l.395, methods l.422, template l.1048.
- `styles.css` (2528 l.) — `Grep` po klasie. Plik posortowany tematycznie.
- `charts.py` (1166 l.) — `Grep` po `@router.get("/xxx")` lub nazwie helpera.
- `init.sql` — przeczytaj raz (schemat + CTE names), potem `Grep` po tabeli/kolumnie.

**Małe pliki — czytaj w całości:** `main.py`, `config.py`, `session.py`, `health.py`, `Dockerfile`, `docker-compose.yml`, `index.html`, `OBLICZENIA.md`.
