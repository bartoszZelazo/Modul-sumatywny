# Dokumentacja Systemu: Moduł Rentowności HRK

## 1. Stack Technologiczny
* **Backend:** FastAPI (Python) - obsługa logiki biznesowej, kalkulacji i API.
* **Frontend:** Vue.js - reaktywny interfejs użytkownika.
* **Wizualizacje:** Plotly - interaktywne wykresy zaprojektowanei w python.
* **Baza danych:** PostgreSQL - trwałe przechowywanie danych handlowych, pracowniczych i finansowych.
* **Infrastruktura:** Docker Desktop - konteneryzacja całej architektury.

---

## 2. Architektura i Przepływ Danych
Moduł Rentowności pełni funkcję analitycznego "serca" ekosystemu, integrując dane z rozproszonych źródeł:
1.  **CRM:** Dane o klientach, stawkach kontraktowych i umowach.
2.  **Timesheet:** Realny czas pracy poświęcony na konkretne zadania i projekty.
3.  **System Kadrowo-Płacowy:** Stawki wewnętrzne pracowników (koszt pracodawcy) oraz absencje.
4.  **Fakturowanie:** Zaksięgowane przychody per klient i usługa.

---

## 3. Struktura Aplikacji (Podstrony)

### 3.1. Podstrona: Kalkulator Kosztów Usług
Narzędzie operacyjne umożliwiające precyzyjną wycenę lub weryfikację kosztów w oparciu o zagnieżdżoną strukturę usług.

**Funkcjonalność:**
* Menu wyboru usług oparte na hierarchii działów.
* Możliwość wprowadzania zmiennych (liczba godzin, liczba osób, kwoty ryczałtowe).
* Automatyczne przeliczanie kosztu końcowego w oparciu o przypisane stawki wewnętrzne.

**Struktura wyboru usług:**

| ID | Dział | Rodzaj usługi | Podrodzaj usługi | Usługa / Model rozliczenia |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **IT** | --- | --- | --- |
| 1.1 | IT | Koszty Administracyjne | --- | --- |
| 1.1.1 | IT | Koszty Administracyjne | Dodatkowe czynności | --- |
| 1.1.1.1 | IT | Koszty Administracyjne | Dodatkowe czynności | Rh / szt (x Ilość godzin) |
| 1.1.1.2 | IT | Koszty Administracyjne | Dodatkowe czynności | Kwota ustalona |
| 1.2 | IT | Systemy | --- | --- |
| 1.2.1 | IT | Systemy | Enova | --- |
| 1.2.1.1 | IT | Systemy | Enova | Koszt wdrożenia usługi |
| 1.2.1.2 | IT | Systemy | Enova | Opłata miesięczna |
| **2** | **Płace** | --- | --- | --- |
| 2.1 | Płace | Koszty Płacowcowe | --- | --- |
| 2.1.1 | Płace | Koszty Płacowcowe | Wynagrodzenia OFP | --- |
| 2.1.1.1 | Płace | Koszty Płacowcowe | Wynagrodzenia OFP | Administrowanie wynagrodzeniami Kwota ustalona |
| 2.1.1.2 | Płace | Koszty Płacowcowe | Wynagrodzenia OFP | Administrowanie wynagrodzeniami stawka (x liczba osób OFP) |
| 2.2 | Płace | PIT (Opłata za wystawienie) | --- | --- |
| 2.2.1 | Płace | PIT (Opłata za wystawienie) | PIT 11 | --- |
| 2.2.1.1 | Płace | PIT (Opłata za wystawienie) | PIT 11 | E-PIT (stawka x ilość) |
| 2.2.1.2 | Płace | PIT (Opłata za wystawienie) | PIT 11 | Wydruk |
| 2.2.1.3 | Płace | PIT (Opłata za wystawienie) | PIT 11 | Wystawienie i wysyłka (stawka x ilość) |
| 2.2.2 | Płace | PIT (Opłata za wystawienie) | PIT 8C | --- |
| 2.2.2.1 | Płace | PIT (Opłata za wystawienie) | PIT 8C | E-PIT (stawka x ilość) |
| 2.2.2.2 | Płace | PIT (Opłata za wystawienie) | PIT 8C | Wydruk |
| 2.2.2.3 | Płace | PIT (Opłata za wystawienie) | PIT 8C | Wystawienie i wysyłka (stawka x ilość) |
| **3** | **Kadry** | --- | --- | --- |
| 3.1 | Kadry | Koszty Administracyjne | --- | --- |
| 3.1.1 | Kadry | Koszty Administracyjne | Administracja kadrowa | --- |
| 3.1.1.1 | Kadry | Koszty Administracyjne | Administracja kadrowa | Rh / szt (x Ilość godzin) |
| 3.1.1.2 | Kadry | Koszty Administracyjne | Administracja kadrowa | Kwota ustalona (+ info o godzinach) |
| 3.1.2 | Kadry | Koszty Administracyjne | Dodatkowe czynności | --- |
| 3.1.2.1 | Kadry | Koszty Administracyjne | Dodatkowe czynności | Rh / szt (x Ilość godzin) |
| 3.1.2.2 | Kadry | Koszty Administracyjne | Dodatkowe czynności | Kwota ustalona |

---

### 3.2. Podstrona: Analiza Przychodów i Kosztów
Szczegółowy widok danych finansowych agregujący informacje z faktur i ewidencji czasu pracy.

**Kluczowe funkcje:**
* **Kalkulacja kosztów:** Automatyczne wyliczanie kosztu aktywności pracownika na podstawie stawek wewnętrznych (koszt całkowity pracodawcy) oraz alokacji kosztów pośrednich.
* **Agregacja przychodów:** Zestawienie przychodów per klient, projekt i konkretna usługa.
* **Wizualizacja Plotly:** Wykres słupkowy (Stacked Bar Chart) pokazujący strukturę kosztów vs przychody dla TOP 10 klientów.

---

### 3.3. Podstrona: Analiza Marży i Odchyleń
Miejsce pogłębionej analizy rentowności kontraktów.

**Kluczowe funkcje:**
* **Wyliczanie marży:** Obliczanie marży brutto (przychód - koszty bezpośrednie) oraz marży kontrybucyjnej.
* **Analiza odchyleń:** Porównanie marży planowanej (z wyceny w CRM) z marżą rzeczywistą (z danych Timesheet i faktur).
* **Wizualizacja Plotly:** Wykres typu Waterfall pokazujący "drogę" od przychodu do marży końcowej (potrącenia kosztów po kolei).

---

### 3.4. Dashboardy Raportowe

#### A. Dashboard Operacyjny (Dla Liderów Zespołów)
WAŻNA NOTATKA: NARAZIE NIE PROJEKTUJEMY SYSTEMU LOGOWANIA, STWÓRZ TYLKO MENU WYBORU UŻYTKOWNIKA KTÓRE PO KLIKNIĘCIU W PRZYCISK OD RAZU PRZENOSI DO WIDOKU KONKTENTEGO UŻYTKOWNIKA, PROJEKT LOGOWANIA BĘDZIE KONTYNUOWANY W PRZYSZŁOŚCI.
Skupia się na bieżącej efektywności "tu i teraz".
* **Wskaźniki:** Terminowość SLA, wskaźnik wykorzystania (Utilization Rate), wielkość backlogu zadań.
* **Wizualizacja:** Gauge Charts (liczniki) dla kluczowych SLA oraz wykres kołowy (Donut Chart) prezentujący rozkład czasu pracy zespołu (billable vs non-billable).

#### B. Dashboard Managerski (Dla Dyrektorów Działów)
Widok taktyczny ułatwiający zarządzanie rentownością grup klientów.
* **Wskaźniki:** Rentowność poszczególnych zespołów, trendy marży w czasie, prognozy wyniku finansowego na koniec kwartału.
* **Wizualizacja:** Wykres liniowy (Time Series) pokazujący trend rentowności oraz Scatter Plot (wykres kropkowy) analizujący zależność między wielkością zespołu a marżą.

#### C. Dashboard Zarządczy (Dla Zarządu)
Agregaty strategiczne wspierające decyzje o rozwoju firmy.
* **Wskaźniki:** Skumulowana marża netto, dynamika wzrostu, ryzyko kontraktowe (identyfikacja umów o niskiej marży).
* **Wizualizacja:** Heatmapa rentowności klientów (segmentacja) oraz Treemap pokazujący udział poszczególnych usług w całkowitym zysku firmy.

---

## 4. Wytyczne dla Wizualizacji Plotly
Dla zachowania przejrzystości i użyteczności:
1.  **Waterfall Chart:** Na podstronie analizy marży, aby pokazać składowe kosztowe obniżające zysk.
2.  **Stacked Bar Chart:** W analizie przychodów, do porównania budżetu z wykonaniem.
3.  **Sunburst Chart:** Opcjonalnie dla Zarządu, do wizualizacji struktury zysku (Dział -> Usługa -> Klient).
4.  **Bullet Charts:** Na dashboardzie operacyjnym do monitorowania postępu prac w stosunku do limitów godzinowych z umów.