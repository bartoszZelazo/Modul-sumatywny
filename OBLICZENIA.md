# Moduł Rentowności — jak są liczone wskaźniki

## Źródła danych

| Tabela | Co przechowuje |
|---|---|
| `timesheety` | Godziny pracy: pracownik, klient, czynność, data, `czas_zadania_h` |
| `t_prac` | Pracownicy: `stawka` (miesięczna PLN), `jednostka` (dział) |
| `crm_contracts` | Przychody: `revenue_gross`, `discount_pct`, `period_date`, `customer_id` |
| `cennik` | Katalog usług: dział, rodzaj, model rozliczenia |

Dane demo: **6 klientów** (111111–188888), **18 miesięcy** (01.2025–06.2026), przychody rosnące ~1,2% m/m.

---

## Koszt robocizny

```
labor_cost = czas_zadania_h × (stawka / 160)
```

- `stawka` — miesięczna stawka pracownika z `t_prac` [PLN]
- `160` — norma godzin roboczych miesięcznie
- Wynik: koszt jednego wpisu timesheet w PLN

---

## Przychód netto

```
revenue_net = revenue_gross × (1 − discount_pct / 100)
```

- `revenue_gross` — fakturowana kwota brutto z `crm_contracts`
- `discount_pct` — rabat procentowy (0–25%)

---

## Marża

```
margin_amount  = revenue_net − total_cost
margin_pct     = margin_amount / revenue_net × 100      (rzeczywista, po rabatach)
planned_margin = (revenue_gross − total_cost) / revenue_gross × 100   (planowana, przed rabatami)
```

- Próg alarmowy: marża < 15% → klient zagrożony
- Próg dobry: marża ≥ 20%

---

## Waterfall rentowności

Wykres wodospadowy pokazuje jak przychód spływa przez koszty do marży:

1. **Przychód netto** — punkt startowy (słupek absolutny)
2. **−Koszty działu X** — odjęcie sumy `labor_cost` per dział (słupki relatywne)
3. **Marża brutto** — wynik końcowy (słupek total)

Zakresy:
- Brak filtra → agregat wszystkich klientów
- 1 klient → tylko jego dane
- N klientów → suma wybranych

---

## Wskaźniki rentowności operacyjnej (lewy panel `dashboard-operational`)

3 gauge liczone z prawdziwych danych (`_client_financials` + `_revenue_dataframe`). Zastąpiły dawny syntetyczny SLA + utilization.

```
# 1. Koszt / Przychód (%)
cost_to_revenue_pct = Σ total_cost / Σ revenue_net × 100        (np. 24,1%)

# 2. % klientów spełniających próg marży (parametr margin_threshold, domyślnie 20)
margin_pct(klient)  = (1 − koszt/przychód) × 100 = margin_amount / revenue_net × 100
clients_meeting     = liczba klientów gdzie margin_pct ≥ margin_threshold
clients_meeting_pct = clients_meeting / liczba_wszystkich_klientów × 100   # mianownik = WSZYSCY klienci

# 3. Średni rabat (%)
avg_discount_pct    = średnia discount_pct po kontraktach crm_contracts
```

Wszystkie realne. Próg `margin_threshold` z pola input w UI (`operationalMarginThreshold`, `@change` → `reloadOperationalKpis`).

---

## Utilization Rate (donut operacyjny)

```
utilization (udział) = billable_hours / total_hours × 100
```

Pokazywany jako udział w **donucie** (billable / non-billable / backlog), nie jako osobny gauge. Godziny **non-billable** = czynności administracyjne (wykrywane po nazwie / `czynnosc_id = 2`).

---

## Backlog godzin

```
backlog = max(0,  non_billable_hours × 0,35)
```

Szacunek zaległości: 35% godzin niedolliczalnych traktowane jako potencjalny backlog operacyjny.

---

## Symulacja inflacyjna

> ⚠️ **Nieaktywne w UI** — wykres usunięty z widoku managerskiego (zastąpiony predyktorem). Endpoint `/api/charts/inflation-simulation` nadal istnieje w backendzie, ale frontend go nie wywołuje.

Punkt wyjścia: aktualne sumy z wybranego okresu.

```
monthly_cost[0]    = Σ labor_cost (bazowy)
monthly_revenue[0] = Σ revenue_net (stały — ceny nie zmieniane)

cost[n]    = monthly_cost[0] × (1 + inflation_rate)^n
revenue[n] = monthly_revenue[0]                         (niezmieniony)
margin[n]  = revenue[n] − cost[n]
```

- `inflation_rate` — inflacja kosztów m/m (suwak 0–5%)
- `n` — numer miesiąca od teraz (oś X)
- Wykres pokazuje moment, gdy rosnący koszt przecina stały przychód

---

## Predykcja rentowności nowej umowy

### 1. Stawka wewnętrzna działu

```
hourly_rate = AVG(stawka / 160)  z t_prac  WHERE jednostka LIKE '%dział%'
```

Fallback: średnia globalna ze wszystkich pracowników.

### 2. Wykrywanie modelu rozliczenia (z pola `usluga` w cenniku)

| Słowo kluczowe w nazwie usługi | Model |
|---|---|
| „kwota ustalona" | `fixed` |
| „x liczba osób" / „x ilość" | `unit` |
| „rh / szt" / „x ilość godzin" | `hourly` |
| „opłata miesięczna" | `subscription` |
| inne | `mixed` |

### 3. Bazowy koszt miesięczny

| Model | Wzór |
|---|---|
| `hourly` / `fixed` / `mixed` | `monthly_hours × people × hourly_rate` |
| `unit` | `monthly_units × people × hourly_rate × 0,5` |
| `subscription` | `monthly_units × people × hourly_rate × 12` |

### 4. Projekcja rok po roku

```
annual_cost[Y]          = monthly_base_cost × 12 × (1 + cost_growth%)^(Y−1)
required_revenue[Y]     = annual_cost[Y] / (1 − target_margin / 100)
required_monthly_fee[Y] = required_revenue[Y] / 12

suggested_revenue[Y]     = required_revenue[1] × (1 + price_growth%)^(Y−1)
suggested_monthly_fee[Y] = suggested_revenue[Y] / 12

projected_margin[Y] = (suggested_revenue[Y] − annual_cost[Y]) / suggested_revenue[Y] × 100
```

- `required_revenue` — minimalna cena utrzymująca docelową marżę przy rosnącym koszcie
- `suggested_revenue` — scenariusz indeksacji cen dla klienta (wychodzi od roku 1 i rośnie o `price_growth%`)
- Jeśli `suggested < required` → marża spada poniżej celu → sygnał do renegocjacji

---

## Dane wejściowe do filtrowania

Wszystkie endpointy `/api/charts/*` przyjmują opcjonalne parametry:

| Parametr | Opis |
|---|---|
| `start_date` / `end_date` | Filtr okresu (tabele: `timesheety.data`, `crm_contracts.period_date`) |
| `customer_id` | Jeden klient (integer) |
| `customer_ids` | Lista klientów po przecinku, np. `111111,133333` |

Brak parametrów = pełny portfel (agregat wszystkich klientów i całego zakresu dat).

---

## Stos technologiczny

| Warstwa | Technologia |
|---|---|
| Baza danych | PostgreSQL 17 (Docker) |
| Backend | Python 3.12 · FastAPI · SQLAlchemy · pandas · Plotly |
| Frontend | Vue 3 (CDN, bez buildu) · Plotly.js 2.35.2 |
| Wykresy | Generowane server-side jako JSON Plotly, renderowane client-side |
| Uruchomienie | Docker Compose (DB + backend) + statyczny serwer plików dla frontendu (Python HTTP server / VS Code Live Server) |
