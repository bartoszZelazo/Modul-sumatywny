"""Test dymny (smoke test).

Weryfikuje, że aplikacja uruchamia się bez błędu i ma zarejestrowane kluczowe
endpointy. Nie sprawdza logiki ani odpowiedzi - tylko poprawne złożenie aplikacji
i kompletność routingu (szybkie wykrycie zepsutego importu lub brakującej trasy).
"""

from fastapi import FastAPI

from app.main import app


def test_aplikacja_sie_uruchamia():
    assert isinstance(app, FastAPI)


def test_kluczowe_endpointy_zarejestrowane():
    sciezki = {route.path for route in app.routes}
    oczekiwane = {
        "/api/v1/health",
        "/api/v1/profitability/clients",
        "/api/v1/calculator/projection",
        "/api/charts/dashboard-operational",
        "/admin",
    }
    brakujace = oczekiwane - sciezki
    assert not brakujace, f"Brak tras: {brakujace}"
