# Wizualizacje pod dużą firmę — plan implementacji

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sprawić, by istniejące wykresy miały sens przy danych dużej firmy (tysiące klientów, setki pracowników, długa historia) — bez prac nad wydajnością backendu.

**Architecture:** Punktowe zmiany w `charts.py` (etykiety = nazwy klientów zamiast surowych ID, parametr `top_n` dla wykresów słupkowych) oraz w `app.js` (selektory „TOP N", paginacja tabeli managerskiej). Brak nowych tabel, brak zmian schematu, brak warstwy cache.

**Tech Stack:** FastAPI + pandas + Plotly (backend), Vue 3 CDN + Plotly.js (frontend), PostgreSQL 17.

> **UWAGA o testach:** projekt **nie ma test suite** (AGENTS.md §10 — „brak suite, nie dodawaj bez prośby"). Zamiast pytest każdy krok weryfikujemy manualnie: backend przez `curl` do API, frontend przez przeładowanie strony (F5). To świadome odstępstwo od domyślnego TDD tej skill.
>
> **Gotcha backend (AGENTS.md §6.1):** kontener nie ma volume mountu — po każdej edycji `backend/app/**.py` trzeba `cd database && docker-compose up --build -d`, inaczej zmiana nie wejdzie.

---

## Diagnoza skalowalności (dlaczego te zmiany)

| Wykres | Zachowanie przy dużych danych | Werdykt |
|---|---|---|
| Waterfall (operacyjny) | działy → top 8 + „Pozostałe" | ✅ skaluje |
| SLA gauge + mix | agregaty | ✅ |
| Bullet (operacyjny) | sztywne top 8 klientów wg godzin | ⚠️ za mało przy dużej firmie |
| Stacked revenue/cost (manager) | sztywne TOP 10 | ⚠️ za mało |
| **Margin-variance (manager)** | top 12, oś X = **surowe ID** (np. „133333") | ❌ nieczytelne |
| Trend marży | po miesiącach | ✅ |
| **Tabela klientów (manager)** | renderuje **wszystkie** wiersze do DOM | ❌ dławi przeglądarkę |
| Heatmapa (zarządczy) | paginowana | ✅ |
| Scatter usług | cap 50 | ✅ |
| Struktura czasu pracownik→klient | paginowana 15/str | ✅ |

Plan adresuje trzy ❌/⚠️: czytelność etykiet (nazwy), elastyczność liczby pozycji (`top_n`), oraz wydolność DOM tabeli (paginacja).

---

## Struktura plików

- `backend/app/api/routes/charts.py` — `_client_financials` (dodaje `customer_name`), `margin_variance`, `stacked_revenue_cost_top10`, `bullet_progress` (parametr `top_n`).
- `app.js` — `data()` (stan TOP-N + paginacji tabeli), `computed` (strony tabeli), `methods` (loadery wykresów + reload), `template` (selektory + paginacja tabeli).
- `AGENTS.md`, `OBLICZENIA.md` — aktualizacja dokumentacji.

---

### Task 1: `_client_financials` dociąga nazwy klientów

Bez tego margin-variance nie ma skąd wziąć nazw — obecnie buduje `client_label = "Klient {id}"`.

**Files:**
- Modify: `backend/app/api/routes/charts.py:562-590` (funkcja `_client_financials`)

- [ ] **Step 1: Zamień budowę `client_label` na realny join z tabelą `customer`**

W `_client_financials`, tuż przed `return merged`, zastąp linię:

```python
    merged["client_label"] = merged["customer_id"].astype(str).map(lambda cid: f"Klient {cid}")
    return merged
```

na:

```python
    merged["customer_id"] = merged["customer_id"].astype(int)
    name_rows = pd.read_sql(text("SELECT id, name FROM customer"), db.bind)
    name_rows = name_rows.rename(columns={"id": "customer_id"})
    name_rows["customer_id"] = name_rows["customer_id"].astype(int)
    merged = merged.merge(name_rows, on="customer_id", how="left")
    merged["customer_name"] = merged["name"].fillna("Klient " + merged["customer_id"].astype(str))
    merged = merged.drop(columns=["name"])
    merged["client_label"] = merged["customer_name"]
    return merged
```

(`text` i `pd` są już zaimportowane w pliku — linie 3 i 9.)

- [ ] **Step 2: Przebuduj backend**

Run: `cd database && docker-compose up --build -d && sleep 8`
Expected: kontener `backend` wstaje bez błędów (`docker-compose ps` → `Up`).

- [ ] **Step 3: Zweryfikuj, że endpoint korzystający z `_client_financials` wciąż działa**

Run: `curl -s "http://localhost:8001/api/charts/margin-variance" | head -c 200`
Expected: zwraca JSON Plotly (zaczyna się od `{"data":`), brak `500`/traceback.

- [ ] **Step 4: Commit**

```bash
git add backend/app/api/routes/charts.py
git commit -m "feat(charts): dociągnij nazwy klientów w _client_financials"
```

---

### Task 2: Margin-variance — nazwy zamiast ID + parametr `top_n`

**Files:**
- Modify: `backend/app/api/routes/charts.py:641-690` (funkcja `margin_variance`)

- [ ] **Step 1: Dodaj parametr `top_n` do sygnatury**

Zmień sygnaturę `margin_variance` z:

```python
def margin_variance(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
```

na:

```python
def margin_variance(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    top_n: int = Query(default=12, ge=3, le=100),
    db: Session = Depends(get_db),
) -> Response:
```

- [ ] **Step 2: Użyj `top_n` i nazw klientów w etykietach osi X**

Zamień blok:

```python
    top = merged.sort_values("revenue_net", ascending=False).head(12)
    x_labels = top["customer_id"].astype(int).astype(str)
```

na:

```python
    top = merged.sort_values("revenue_net", ascending=False).head(top_n)

    def _client_axis_label(name: str, cid: int) -> str:
        base = name if len(name) <= 18 else f"{name[:17]}…"
        return f"{base} ({cid})"

    x_labels = [
        _client_axis_label(str(n), int(c))
        for n, c in zip(top["customer_name"], top["customer_id"])
    ]
    full_names = [f"{n} (ID {int(c)})" for n, c in zip(top["customer_name"], top["customer_id"])]
```

Sufiks `(id)` gwarantuje unikalność etykiet — Plotly traktowałby dwie identyczne nazwy jako jedną kategorię (analogicznie do gotchy heatmapy §6.15).

- [ ] **Step 3: Podmień `hovertemplate`, by pokazywał pełną nazwę, i tytuł osi**

Zamień dwa `go.Bar(...)` (planowana + rzeczywista) na wersje z `customdata`:

```python
    fig.add_trace(
        go.Bar(
            x=x_labels,
            y=top["planned_margin_pct"],
            name="Marża planowana (brutto)",
            marker_color=BRAND_COLORS["nav_light"],
            customdata=full_names,
            hovertemplate="<b>%{customdata}</b><br>Plan: %{y:.2f}%<extra></extra>",
        )
    )
    fig.add_trace(
        go.Bar(
            x=x_labels,
            y=top["margin_pct"],
            name="Marża rzeczywista (po rabatach)",
            marker_color=BRAND_COLORS["accent"],
            customdata=full_names,
            hovertemplate="<b>%{customdata}</b><br>Rzeczywista: %{y:.2f}%<extra></extra>",
        )
    )
```

Następnie w `fig.update_layout(...)` zmień `xaxis_title="ID klienta"` na `xaxis_title="Klient"` i dodaj `xaxis=dict(automargin=True)` do układu, żeby długie nazwy się nie ucinały:

```python
    fig.update_layout(
        template="plotly_white",
        barmode="group",
        xaxis=dict(title="Klient", automargin=True),
        yaxis_title="Marża (%)",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        legend=dict(orientation="h", yanchor="bottom", y=1.12, xanchor="left", x=0),
        margin=dict(l=40, r=20, t=0, b=20),
    )
```

(Usuwasz poprzednie `xaxis_title="ID klienta"`.)

- [ ] **Step 4: Przebuduj i zweryfikuj nazwy + `top_n`**

Run: `cd database && docker-compose up --build -d && sleep 8`
Run: `curl -s "http://localhost:8001/api/charts/margin-variance?top_n=5" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['data'][0]['x'])"`
Expected: lista 5 etykiet w formacie `Nazwa (ID)`, np. `['Acme Sp. z o.o. (133333)', ...]` — nie czyste liczby.

- [ ] **Step 5: Commit**

```bash
git add backend/app/api/routes/charts.py
git commit -m "feat(charts): margin-variance pokazuje nazwy klientów + parametr top_n"
```

---

### Task 3: `top_n` dla stacked-top10 i bullet

**Files:**
- Modify: `backend/app/api/routes/charts.py:593-606` (`stacked_revenue_cost_top10`)
- Modify: `backend/app/api/routes/charts.py:1217-1229` (`bullet_progress`)

- [ ] **Step 1: Dodaj `top_n` do `stacked_revenue_cost_top10`**

W sygnaturze (po `end_date`, przed `db`) dodaj:

```python
    top_n: int = Query(default=10, ge=3, le=100),
```

i zamień:

```python
    top10 = merged.sort_values("revenue_net", ascending=False).head(10)
```

na:

```python
    top10 = merged.sort_values("revenue_net", ascending=False).head(top_n)
```

- [ ] **Step 2: Dodaj `top_n` do `bullet_progress`**

W sygnaturze (po `end_date`, przed `db`) dodaj:

```python
    top_n: int = Query(default=8, ge=3, le=50),
```

i zamień:

```python
    contract_hours = labor_df.groupby("customer_id", as_index=False)["hours"].sum().sort_values("hours", ascending=False).head(8)
```

na:

```python
    contract_hours = labor_df.groupby("customer_id", as_index=False)["hours"].sum().sort_values("hours", ascending=False).head(top_n)
```

- [ ] **Step 3: Przebuduj i zweryfikuj oba parametry**

Run: `cd database && docker-compose up --build -d && sleep 8`
Run: `curl -s "http://localhost:8001/api/charts/stacked-revenue-cost-top10?top_n=20" | python3 -c "import sys,json; d=json.load(sys.stdin); print(len(d['data'][0]['x']))"`
Expected: liczba ≤ 20 (tyle ilu klientów ma dane, max 20).
Run: `curl -s "http://localhost:8001/api/charts/bullet-progress?top_n=12" | head -c 60`
Expected: JSON `{"data":...` bez błędu.

- [ ] **Step 4: Commit**

```bash
git add backend/app/api/routes/charts.py
git commit -m "feat(charts): parametr top_n dla stacked-top10 i bullet"
```

---

### Task 4: Frontend — selektory „TOP N" wpięte w wykresy

**Files:**
- Modify: `app.js` — `data()` (po `managerSort`), `methods` (`_loadOperationalCharts`, `_loadManagerCharts` + nowe reloady), `template` (kontrolki przy wykresach)

- [ ] **Step 1: Dodaj stan TOP-N do `data()`**

Po polu `managerSort: { col: "revenue_net", dir: "desc" },` dodaj:

```javascript
      bulletTopN: 8,
      top10N: 10,
      varianceTopN: 12,
      topNOptions: [5, 8, 10, 15, 20, 30, 50],
```

- [ ] **Step 2: Przekaż `top_n` przy ładowaniu wykresów**

W `_loadOperationalCharts` zamień linię ładowania bullet:

```javascript
        { id: "op-chart-bullet", req: this.fetchChart("/bullet-progress") },
```

na:

```javascript
        { id: "op-chart-bullet", req: this.fetchChart("/bullet-progress", { top_n: this.bulletTopN }) },
```

W `_loadManagerCharts` zamień blok `_renderBatch`:

```javascript
      await this._renderBatch([
        { id: "mgr-chart-stacked", req: this.fetchChart("/stacked-revenue-cost-top10") },
        { id: "mgr-chart-variance", req: this.fetchChart("/margin-variance") },
      ]);
```

na:

```javascript
      await this._renderBatch([
        { id: "mgr-chart-stacked", req: this.fetchChart("/stacked-revenue-cost-top10", { top_n: this.top10N }) },
        { id: "mgr-chart-variance", req: this.fetchChart("/margin-variance", { top_n: this.varianceTopN }) },
      ]);
```

- [ ] **Step 3: Dodaj metody przeładowania pojedynczego wykresu**

Tuż przed `async runProjection() {` wstaw:

```javascript
    async reloadBullet() {
      const fig = await this.fetchChart("/bullet-progress", { top_n: this.bulletTopN });
      await this.renderPlot("op-chart-bullet", fig);
    },
    async reloadTop10() {
      const fig = await this.fetchChart("/stacked-revenue-cost-top10", { top_n: this.top10N });
      await this.renderPlot("mgr-chart-stacked", fig);
    },
    async reloadVariance() {
      const fig = await this.fetchChart("/margin-variance", { top_n: this.varianceTopN });
      await this.renderPlot("mgr-chart-variance", fig);
    },
```

- [ ] **Step 4: Dodaj selektor nad wykresem bullet (widok operacyjny)**

Znajdź w template kontener `op-chart-bullet`. Bezpośrednio przed `<div id="op-chart-bullet" ...>` wstaw kontrolkę (jeśli wykres jest w `<article>` z nagłówkiem, wstaw selektor zaraz po `<h3>`/`<p class="panel-desc">`):

```html
          <div class="filter-group">
            <label class="filter-label">Liczba klientów (TOP N)</label>
            <div class="select-wrap">
              <select class="select compact" v-model.number="bulletTopN" @change="reloadBullet">
                <option v-for="n in topNOptions" :key="n" :value="n">{{ n }}</option>
              </select>
            </div>
          </div>
```

- [ ] **Step 5: Dodaj selektory dla top10 i margin-variance (widok managerski)**

Analogicznie przed `<div id="mgr-chart-stacked" ...>`:

```html
          <div class="filter-group">
            <label class="filter-label">Liczba klientów (TOP N)</label>
            <div class="select-wrap">
              <select class="select compact" v-model.number="top10N" @change="reloadTop10">
                <option v-for="n in topNOptions" :key="n" :value="n">{{ n }}</option>
              </select>
            </div>
          </div>
```

oraz przed `<div id="mgr-chart-variance" ...>`:

```html
          <div class="filter-group">
            <label class="filter-label">Liczba klientów (TOP N)</label>
            <div class="select-wrap">
              <select class="select compact" v-model.number="varianceTopN" @change="reloadVariance">
                <option v-for="n in topNOptions" :key="n" :value="n">{{ n }}</option>
              </select>
            </div>
          </div>
```

- [ ] **Step 6: Sprawdź składnię JS**

Run: `node --check app.js`
Expected: brak outputu (kod poprawny).

- [ ] **Step 7: Weryfikacja w przeglądarce**

Otwórz `http://localhost:8080`, F5. W widoku managerskim zmień selektor „TOP N" przy margin-variance na 20 → wykres przeładowuje się i pokazuje do 20 słupków z **nazwami** klientów na osi X. To samo dla stacked i bullet (operacyjny).
Expected: zmiana selektora natychmiast przerysowuje wykres, etykiety = nazwy (margin-variance).

- [ ] **Step 8: Commit**

```bash
git add app.js
git commit -m "feat(ui): selektory TOP N dla bullet, stacked-top10 i margin-variance"
```

---

### Task 5: Paginacja tabeli klientów (widok managerski)

Tabela renderuje wszystkie wiersze `managerTableRows` do DOM. Przy tysiącach klientów to zabija przeglądarkę. Dodajemy paginację po stronie frontendu (dane już są w pamięci — to wyłącznie warstwa prezentacji, nie optymalizacja backendu).

**Files:**
- Modify: `app.js` — `data()`, `computed`, `watch`, `template` (tabela managerska ~`app.js:1403-1458`)

- [ ] **Step 1: Dodaj stan paginacji do `data()`**

Po polach TOP-N (z Task 4 Step 1) dodaj:

```javascript
      managerTablePage: 1,
      managerTablePageSize: 50,
```

- [ ] **Step 2: Dodaj computed na strony tabeli**

W sekcji `computed`, bezpośrednio po zamknięciu `managerTableRows() { ... }`, dodaj:

```javascript
    managerTablePageCount() {
      return Math.max(1, Math.ceil(this.managerTableRows.length / this.managerTablePageSize));
    },
    managerTablePageRows() {
      const start = (this.managerTablePage - 1) * this.managerTablePageSize;
      return this.managerTableRows.slice(start, start + this.managerTablePageSize);
    },
```

- [ ] **Step 3: Resetuj stronę przy zmianie filtra/sortowania**

W sekcji `watch` (obok istniejących watcherów) dodaj:

```javascript
    "filters.contractStatus"() {
      this.managerTablePage = 1;
    },
    managerSort: {
      deep: true,
      handler() {
        this.managerTablePage = 1;
      },
    },
```

- [ ] **Step 4: Renderuj tylko bieżącą stronę w tabeli**

W template tabeli managerskiej zamień:

```html
                <tr v-for="row in managerTableRows" :key="row.key">
```

na:

```html
                <tr v-for="row in managerTablePageRows" :key="row.key">
```

oraz pusty stan:

```html
                <tr v-if="!managerTableRows.length">
```

zostaw bez zmian (warunek na całość, nie na stronę — komunikat „Brak wyników" ma się pojawiać tylko gdy nic nie pasuje).

- [ ] **Step 5: Dodaj kontrolki paginacji pod tabelą**

Bezpośrednio po `</table>` (przed `</div>` zamykającym `table-scroll`, a właściwie po nim — wstaw jako rodzeństwo tabeli wewnątrz `<article>`) dodaj pasek nawigacji:

```html
          <div class="table-pagination" v-if="managerTablePageCount > 1">
            <button class="select compact" :disabled="managerTablePage <= 1" @click="managerTablePage--">‹ Poprzednia</button>
            <span class="pagination-info">Strona {{ managerTablePage }} z {{ managerTablePageCount }}</span>
            <button class="select compact" :disabled="managerTablePage >= managerTablePageCount" @click="managerTablePage++">Następna ›</button>
          </div>
```

- [ ] **Step 6: Zaktualizuj licznik nagłówka tabeli**

Zamień tekst:

```html
                Wyświetlono: <strong>{{ managerTableRows.length }}</strong> z {{ filteredClients.length }} klientów.
```

na:

```html
                Strona {{ managerTablePage }}/{{ managerTablePageCount }} —
                <strong>{{ managerTablePageRows.length }}</strong> z {{ managerTableRows.length }} pasujących ({{ filteredClients.length }} łącznie).
```

- [ ] **Step 7: Dodaj styl paska paginacji**

W `styles.css`, na końcu sekcji tabel (po regułach `.table-scroll`/`.data-table`), dodaj:

```css
.table-pagination {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
    margin-top: 12px;
}

.table-pagination .pagination-info {
    font-size: 0.85rem;
    font-weight: 700;
    color: var(--muted);
}
```

- [ ] **Step 8: Sprawdź składnię i przeglądarkę**

Run: `node --check app.js`
Expected: brak outputu.
Następnie F5 w widoku managerskim: tabela pokazuje max 50 wierszy, pasek „Strona X z Y" działa, zmiana filtra „Status marży" resetuje do strony 1.

- [ ] **Step 9: Commit**

```bash
git add app.js styles.css
git commit -m "feat(ui): paginacja tabeli klientów w widoku managerskim"
```

---

### Task 6: Aktualizacja dokumentacji

**Files:**
- Modify: `AGENTS.md` (§5 endpointy, §9 stan)
- Modify: `OBLICZENIA.md` (jeśli opisuje liczby TOP-N — dopisz, że są parametryczne)

- [ ] **Step 1: Dopisz parametr `top_n` w §5 AGENTS.md**

Przy endpointach `stacked-revenue-cost-top10`, `margin-variance`, `bullet-progress` dopisz `?top_n=` w opisie. Dodaj zdanie: „`margin-variance` etykietuje oś X nazwami klientów (`customer.name`), nie ID".

- [ ] **Step 2: Zaktualizuj §9 „JEST"**

Dodaj punkt: „Wykresy słupkowe (bullet/stacked-top10/margin-variance) z regulowanym TOP N (selektor 5–50). Tabela managerska paginowana (50/stronę)".

- [ ] **Step 3: Commit**

```bash
git add AGENTS.md OBLICZENIA.md
git commit -m "docs: top_n + nazwy klientów + paginacja tabeli"
```

---

## Poza zakresem (świadomie pominięte)

- **Wydajność backendu** (cache figur, agregacja SQL, indeksy) — użytkownik wprost wykluczył.
- **Agregacja klientów po regionie/segmencie** — schemat nie ma takiego wymiaru (`customer` ma tylko `id`, `name`); wymagałoby zmiany danych.
- **Heatmapa miesiące→kwartały** — wartościowe przy długiej historii, ale dotyka obu gałęzi (działy/klienci), logiki `has_data` i `categoryarray`; osobny plan, by nie wprowadzać ryzyka połowicznie.
- **Server-side typeahead klientów (>200)** — to UX/infra, nie wizualizacja; do osobnego planu.

## Self-review (wykonany)

- **Pokrycie:** 3 zdiagnozowane problemy (❌/⚠️) → Task 2 (nazwy), Task 2/3/4 (top_n), Task 5 (paginacja). ✅
- **Brak placeholderów:** każdy krok ma konkretny kod i komendę. ✅
- **Spójność typów:** `customer_name` z Task 1 użyte w Task 2; `top_n` o tej samej nazwie w backendzie i jako `top_n` w `fetchChart`; `managerTablePageRows`/`managerTablePageCount` spójne między computed a template. ✅
