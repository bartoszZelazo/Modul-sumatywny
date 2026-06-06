# CLAUDE.md

**Główny przewodnik dla agentów AI w tym repo to [`AGENTS.md`](./AGENTS.md).** Przeczytaj go w pierwszej kolejności — zawiera mapę repo, modele danych, listę endpointów, gotchas i konwencje. Plik jest zoptymalizowany pod minimalne zużycie tokenów (mówi też **czego NIE czytać w całości**).

Skrót zasad specyficznych dla tego projektu:

- **Polski UI/UX** — wszystkie nowe etykiety, komunikaty błędów, tooltipy po polsku.
- **Backend w Dockerze nie ma volume mountu** — po edycji `backend/app/**.py` uruchom `docker-compose up --build` w `database/`.
- **`app.js` to monolit 1634 linii** (data/computed/watch/methods/template inline). Używaj `Grep` po nazwie metody zamiast czytać całość.
- **Nie refaktoruj proaktywnie** — projekt akademicki, naprawiaj punktowo.
- Formuły obliczeniowe są opisane w [`OBLICZENIA.md`](./OBLICZENIA.md) — przy zmianach formuł aktualizuj oba pliki.

## Obowiązek aktualizacji dokumentacji

Po każdej zmianie merytorycznej (endpoint, formuła, schemat bazy, struktura plików, gotcha) **MUSISZ** zaktualizować odpowiedni plik `.md`. Pełna mapa „co zmieniłeś → co aktualizuj" w `AGENTS.md` §0. Dokumentacja jest częścią zmiany, nie dodatkiem.
