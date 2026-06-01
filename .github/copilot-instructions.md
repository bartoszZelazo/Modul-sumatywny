# GitHub Copilot instructions — Moduł Rentowności

Główny przewodnik dla AI w tym repo to plik `AGENTS.md` w katalogu głównym. Otwórz go i zastosuj jako kontekst — zawiera mapę repo, modele danych, listę endpointów, gotchas i konwencje. Jest zoptymalizowany pod minimalne zużycie tokenów (mówi też czego NIE czytać w całości).

Najważniejsze zasady projektowe:

- Język UI: polski. Wszystkie nowe etykiety, błędy, tooltipy po polsku.
- Backend w Dockerze NIE ma volume mountu. Po edycji `backend/app/**.py` trzeba uruchomić `docker-compose up --build` w katalogu `database/`.
- `app.js` (1397 linii) i `styles.css` (2502 linie) to monolity — szukaj po nazwie symbolu/klasy, nie czytaj całości.
- Stack: Vue 3 CDN (bez buildu, bez TypeScriptu) + FastAPI + PostgreSQL 17. Brak bundlera, brak hot reloadu.
- Formuły metryk: `OBLICZENIA.md`. Przy zmianach aktualizuj oba pliki.
- Filtr klienta w `/api/charts/*`: `customer_id` (jeden) LUB `customer_ids` (CSV). Helper: `_resolve_customer_ids` w `backend/app/api/routes/charts.py`.
- Nie refaktoruj proaktywnie — projekt akademicki, zmiany punktowe.
- OBOWIĄZEK aktualizacji dokumentacji: po każdej zmianie merytorycznej (endpoint, formuła, schemat bazy, struktura plików, gotcha) zaktualizuj odpowiedni plik `.md`. Mapa „co zmieniłeś → co aktualizuj" znajduje się w `AGENTS.md` §0. Dokumentacja jest częścią zmiany, nie dodatkiem.
