# Moduł Rentowności

> **Analityka rentowności klientów i usług dla firmy usługowej — od surowych timesheetów do gotowych wykresów zarządczych.**

Webaplikacja, która łączy koszt pracy (timesheety) z przychodem (kontrakty CRM) i pokazuje rentowność w trzech perspektywach: **operacyjnej**, **managerskiej** i **zarządczej**. Wszystkie wizualizacje generowane są server-side jako figury Plotly i renderowane w przeglądarce bez kroku build.

![Status](https://img.shields.io/badge/status-akademicki-blue)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Vue 3](https://img.shields.io/badge/Vue-3-4FC08D?logo=vuedotjs&logoColor=white)
![Plotly](https://img.shields.io/badge/Plotly-2.35.2-3F4F75?logo=plotly&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

---

## Spis treści

- [O projekcie](#o-projekcie)
- [Funkcje](#funkcje)
- [Stos technologiczny](#stos-technologiczny)
- [Wymagania wstępne](#wymagania-wstępne)
- [Instalacja i uruchomienie](#instalacja-i-uruchomienie)
- [Sposób użycia](#sposób-użycia)
- [Jak to działa pod maską](#jak-to-działa-pod-maską)
- [Struktura projektu](#struktura-projektu)
- [Konfiguracja](#konfiguracja)
- [Roadmap / możliwe rozszerzenia](#roadmap--możliwe-rozszerzenia)
- [Licencja](#licencja)
- [Autor i podziękowania](#autor-i-podziękowania)

---

## O projekcie

**Moduł Rentowności** odpowiada na jedno pytanie biznesowe: *które usługi i którzy klienci faktycznie zarabiają, a którzy generują stratę?*

W firmie usługowej koszt powstaje z godzin pracy (timesheety × stawka pracownika), a przychód z osobnego źródła — kontraktów CRM. Te dane zwykle żyją w różnych systemach i nikt ich nie zestawia. Aplikacja łączy je po kliencie i okresie, liczy koszt robocizny, marżę rzeczywistą i planowaną, a wynik prezentuje w formie wykresów dopasowanych do roli odbiorcy.

Trzy widoki, bo różne role mają różne potrzeby:

| Widok | Odbiorca | Co pokazuje |
|---|---|---|
| **Operacyjny** | Pracownicy, team leadzi | Drill-down godzin, struktura czasu, KPI rentowności, wodospad kosztów |
| **Managerski** | Menedżerowie | Trendy marży, top klienci, predyktor nowych umów, pełna tabela |
| **Zarządczy** | Zarząd | Heatmapa portfela, analiza usług, klienci wysokiego ryzyka |

Projekt ma charakter **akademicki** (praca sumatywna). Dane są demonstracyjne: 6 klientów (ID 111111–188888), 18 miesięcy (01.2025–06.2026), przychody rosnące ~1,2% m/m.

**Wyróżnik:** cała warstwa obliczeniowa (koszt, marża planowana vs rzeczywista, wodospad, predyktor rentowności umowy) jest zaimplementowana od zera w pandas — bez gotowych narzędzi BI. Wykresy renderowane są server-side jako JSON Plotly, więc frontend pozostaje lekki i nie wymaga build pipeline.

---

## Funkcje

- **Trzy widoki dashboardu** (operacyjny / managerski / zarządczy) z osobnymi zestawami wykresów, przełączane bez przeładowania strony.
- **Globalne filtry** — zakres dat oraz multi-select klientów z chipsami aktywnych filtrów. Brak filtra = agregat całego portfela.
- **Wykres wodospadowy rentowności** — pokazuje, jak przychód netto spływa przez koszty poszczególnych działów do marży brutto. Agreguje po dowolnej liczbie wybranych klientów.
- **KPI rentowności operacyjnej** — trzy wskaźniki liczone z prawdziwych danych: koszt/przychód %, % klientów spełniających próg marży (regulowany w UI), średni rabat.
- **Predyktor rentowności nowej umowy** — projekcja kosztu i sugerowanej ceny rok po roku, z automatycznym wykrywaniem modelu rozliczenia (godzinowy / ryczałt / jednostkowy / abonament). Wybór usługi przez rozwijane drzewo katalogu, przeliczanie automatyczne (debounce).
- **Trend marży** z rozszerzonym tooltipem (przychód, koszt, top klient i dział miesiąca) oraz polskimi nazwami miesięcy.
- **Struktura czasu pracownik → klient** — 9 opcji sortowania (m.in. po godzinach, koszcie, liczbie klientów, alfabetycznie z obsługą polskich znaków).
- **Heatmapa portfela** w trybie klientów lub działów, z oznaczeniem brakujących danych.
- **Regulowany TOP N** (5–50) i selektory sortowania dla wykresów managerskich.
- **Paginowane, sortowalne tabele** klientów z wyszukiwarką i filtrem statusu marży.
- **Panel administracyjny** — inline edycja timesheetów i kontraktów CRM.

---

## Stos technologiczny

| Warstwa | Technologia | Dlaczego |
|---|---|---|
| Baza danych | **PostgreSQL 17** (Docker) | Relacyjny model timesheetów i kontraktów, typ `INTERVAL` dla czasu pracy, rozszerzenie `unaccent`. |
| Backend | **Python 3.12 · FastAPI** | Szybkie API z auto-dokumentacją OpenAPI; async i walidacja przez Pydantic. |
| ORM / dostęp do danych | **SQLAlchemy** | Bezpieczne zapytania i sesje DB. |
| Obliczenia | **pandas** | Cała logika kosztów i marż jako operacje na DataFrame'ach — czytelne i testowalne. |
| Wykresy (backend) | **Plotly (Python)** | Figury budowane server-side i zwracane jako JSON — jedno źródło prawdy dla wizualizacji. |
| Frontend | **Vue 3 (CDN, bez buildu)** | Reaktywny UI bez toolchainu — `F5` wystarczy, zero kroku kompilacji. |
| Wykresy (frontend) | **Plotly.js 2.35.2** | Renderuje gotowe figury z backendu; lokalizacja PL z `plotly-locale-pl`. |
| Style | **vanilla CSS** | Jeden segmentowany arkusz, klasy w konwencji kebab-case / BEM-ish. |
| Uruchomienie | **Docker Compose + Python HTTP server** | DB i backend w kontenerach, frontend serwowany statycznie. |

---

## Wymagania wstępne

Przed uruchomieniem upewnij się, że masz zainstalowane:

- **Docker** + **Docker Compose** — uruchamiają bazę i backend.
- **Statyczny serwer plików** dla frontendu — np. rozszerzenie *Live Server* w VS Code (port 5500) albo `python -m http.server`.
- Wolne porty: **8000** (PostgreSQL), **8001** (backend API), **5500** lub **8080** (frontend).

---

## Instalacja i uruchomienie

### 1. Sklonuj repozytorium

```bash
git clone https://github.com/Gratex-lab/Modul-sumatywny.git
cd Modul-sumatywny
```

### 2. Uruchom bazę i backend

```bash
cd database
docker-compose up --build
```

Startuje PostgreSQL (z seedem z `init.sql` + CSV) oraz backend FastAPI na porcie **8001**.

### 3. Uruchom frontend

Frontend to statyczne pliki (`index.html` + `app.js`) — wystarczy dowolny serwer plików z katalogu głównego projektu:

```bash
# Opcja A: Python
python -m http.server 8080

# Opcja B: VS Code → „Open with Live Server" na index.html (port 5500)
```

> ℹ️ Backend akceptuje CORS z portów **8080** i **5500** (oraz wariantów `127.0.0.1`). Serwując frontend z innego portu, dopisz go do `CORS_ORIGINS`.

### 4. Otwórz aplikację

| Zasób | Adres |
|---|---|
| Frontend | <http://localhost:8080> lub <http://localhost:5500> |
| API | <http://localhost:8001> |
| Dokumentacja API (Swagger) | <http://localhost:8001/docs> |

### Po zmianach w backendzie

Backend w kontenerze **nie ma volume mountu** — kod jest wbudowany w obraz. Po edycji plików `backend/app/**.py` przebuduj obraz:

```bash
cd database
docker-compose up --build
```

> ⚠️ Sam restart kontenera **nie wystarczy** — bez `--build` uruchomisz stary kod.

### Reset danych demo

Dane (klienci, pracownicy, cennik) ładowane są z `init.sql` i plików CSV przy pierwszym starcie. Aby przeładować od zera:

```bash
cd database
docker-compose down -v   # flaga -v czyści volume bazy
docker-compose up --build
```

---

## Sposób użycia

1. **Wybierz widok** — przełącznik Operacyjny / Managerski / Zarządczy u góry.
2. **Filtruj** — ustaw zakres dat i/lub wybierz klientów w multi-selekcie. Aktywne filtry pojawią się jako chipsy; wykresy odświeżą się automatycznie.
3. **Analizuj** — najedź na wykresy, by zobaczyć rozszerzone tooltipy (przychód, koszt, marża, top klient/dział).
4. **Predyktor (widok managerski)** — wybierz usługę z drzewa katalogu, ustaw parametry umowy (liczba osób, godziny, docelowa marża, wzrost kosztów/cen). Projekcja przeliczy się automatycznie.
5. **Tabele** — sortuj kolumny, wyszukuj klientów, filtruj po statusie marży, przeglądaj strony.

### Przykłady wywołań API

API jest samodzielne — można odpytywać je niezależnie od frontendu.

```bash
# Health check
curl http://localhost:8001/api/v1/health

# Rentowność klientów (KPI + tabela)
curl http://localhost:8001/api/v1/clients

# Wodospad rentowności dla dwóch klientów w wybranym okresie (figura Plotly JSON)
curl "http://localhost:8001/api/charts/waterfall-profitability?customer_ids=111111,133333&start_date=2025-01-01&end_date=2025-12-31"
```

> Pełny opis parametrów i schematów (m.in. `POST /api/v1/projection`) znajdziesz w interaktywnej dokumentacji Swagger pod <http://localhost:8001/docs>.

Endpointy dzielą się na dwie grupy:
- `/api/v1/*` — zwracają **dane** (JSON),
- `/api/charts/*` — zwracają **figurę Plotly JSON** gotową do `Plotly.newPlot(id, fig.data, fig.layout)`.

Wszystkie `/api/charts/*` przyjmują opcjonalne parametry `start_date`, `end_date` oraz `customer_id` (jeden klient) lub `customer_ids` (lista po przecinku).

---

## Jak to działa pod maską

### Łączenie kosztu z przychodem

Koszt i przychód pochodzą z różnych źródeł i są łączone po kluczu `customer_id` + okres:

```
labor_cost  = czas_zadania_h × (stawka / 160)        # koszt z timesheetów; 160 = norma godzin/mc
revenue_net = revenue_gross × (1 − discount_pct/100)  # przychód z kontraktów CRM, po rabacie
```

### Marża — rzeczywista vs planowana

```
margin_amount  = revenue_net − total_cost
margin_pct     = margin_amount / revenue_net × 100                    # po rabatach
planned_margin = (revenue_gross − total_cost) / revenue_gross × 100   # przed rabatami
```

Próg alarmowy: marża **< 15%** → klient zagrożony. Próg dobry: **≥ 20%**.

### Predyktor rentowności umowy

Wykrywa model rozliczenia z nazwy usługi w cenniku, liczy bazowy koszt miesięczny wg stawki działu, a następnie projektuje rok po roku minimalną cenę utrzymującą docelową marżę oraz scenariusz indeksacji cen. Jeśli sugerowana cena spada poniżej wymaganej — sygnał do renegocjacji.

> Pełny opis wszystkich formuł (wodospad, KPI gauge, backlog, predyktor) znajduje się w **[`OBLICZENIA.md`](./OBLICZENIA.md)**.

### Architektura renderowania wykresów

Logika i wygląd wykresów żyją **w backendzie**. FastAPI buduje figurę Plotly w Pythonie i zwraca ją jako JSON. Frontend tylko fetchuje i renderuje (`Plotly.react`) z lokalizacją PL. Zaleta: jedno miejsce dla danych i layoutu, lekki frontend bez build pipeline.

---

## Struktura projektu

```
/
├── index.html                  # mount Vue + Plotly (locale PL)
├── app.js                      # cały frontend: data / computed / watch / methods / template
├── styles.css                  # wszystkie style
├── OBLICZENIA.md               # ściąga z formuł obliczeniowych
├── backend/
│   ├── Dockerfile              # python:3.12-slim (kod wbudowany w obraz — bez volume mount)
│   ├── requirements.txt
│   └── app/
│       ├── main.py             # aplikacja FastAPI, montaż routerów
│       ├── core/config.py      # konfiguracja (DATABASE_URL, CORS)
│       ├── db/session.py       # SQLAlchemy engine + get_db()
│       └── api/routes/
│           ├── health.py         # /api/v1/health
│           ├── profitability.py  # /api/v1/clients | services | alerts
│           ├── calculator.py     # /api/v1/catalog, /api/v1/projection
│           ├── charts.py         # /api/charts/* — generowanie figur Plotly
│           └── admin.py          # /admin/* — CRUD na danych
└── database/
    ├── docker-compose.yml      # usługi: db + backend
    ├── init.sql                # schemat + seed (CREATE EXTENSION unaccent)
    ├── cennik.csv              # katalog usług (ładowany przez init.sql)
    └── t_prac.csv              # pracownicy + stawki (ładowany przez init.sql)
```

### Kluczowe tabele

| Tabela | Po co |
|---|---|
| `entry` | Timesheety: pracownik, usługa, klient, dzień, czas (INTERVAL) |
| `service` | Drzewo usług (`parent_id` → grupa nadrzędna) |
| `customer` | Klienci (ID 111111–188888) |
| `user` / `t_prac` | Pracownicy + miesięczne stawki PLN i dział |
| `crm_contracts` | Przychody: `revenue_gross`, `discount_pct`, `period_date` |
| `cennik` | Katalog usług z polami opisowymi (dział, rodzaj, model rozliczenia) |

---

## Konfiguracja

Konfiguracja backendu odbywa się przez zmienne środowiskowe (Pydantic Settings w `backend/app/core/config.py`, opcjonalny plik `.env`). Wartości produkcyjne dla kontenerów ustawia `database/docker-compose.yml`.

| Zmienna | Opis | Domyślnie (`config.py`) |
|---|---|---|
| `DATABASE_URL` | Connection string do PostgreSQL | `postgresql+psycopg2://user:password123@localhost:8000/app_database` |
| `CORS_ORIGINS` | Dozwolone originy frontendu (CSV) | `http://localhost:8080,http://127.0.0.1:8080,http://localhost:5500,http://127.0.0.1:5500` |

> W `docker-compose.yml` `DATABASE_URL` wskazuje na host `db:5432` (sieć Dockera), a nie `localhost:8000`.

| Port | Usługa |
|---|---|
| `8000` | PostgreSQL (host → 5432 w kontenerze) |
| `8001` | Backend API |
| `8080` / `5500` | Frontend (statyczny serwer / Live Server) |

Aplikacja **nie wymaga zewnętrznych kluczy API** — wszystkie dane są lokalne i demonstracyjne.

> ℹ️ Stała `160` (norma godzin roboczych/miesiąc) jest wartością globalną używaną przy `stawka / 160`. Nie ma osobnego pliku konfiguracyjnego dla parametrów obliczeń.

---

## Roadmap / możliwe rozszerzenia

- [ ] **Autentykacja i autoryzacja** — obecnie brak; widoki dostępne bez logowania.
- [ ] **Walidacja wejść** — rozszerzyć poza `_resolve_customer_ids`.
- [ ] **Integracja z realnym CRM** — zamiast danych testowych w `crm_contracts`.
- [ ] **Eksport raportów** — PDF / Excel z bieżącego widoku.
- [ ] **Testy automatyczne** — projekt nie ma jeszcze suite testowej.
- [ ] **Realny backlog** — obecnie szacowany syntetycznie (`non_billable × 0,35`).

---

## Licencja

Projekt akademicki (praca sumatywna) — udostępniony do celów edukacyjnych. Brak osobnej licencji open-source.

---

## Autor i podziękowania

**Autory:** Krzysztof Miller, Kacper Gawlik, Filip Mazurek, Bartosz Żelaziński, Kamil Sieradzki

Projekt powstał jako praca **sumatywna** (akademicka). Dziękujemy prowadzącym za wytyczne dotyczące zakresu modułu oraz formuł obliczeniowych.

Zbudowano z wykorzystaniem otwartych narzędzi: [FastAPI](https://fastapi.tiangolo.com/), [Vue.js](https://vuejs.org/), [Plotly](https://plotly.com/), [pandas](https://pandas.pydata.org/) i [PostgreSQL](https://www.postgresql.org/).
