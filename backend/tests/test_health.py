"""Test integracyjny endpointu health przez FastAPI TestClient.

Sprawdza pełną ścieżkę HTTP (routing + serializacja) bez dotykania bazy danych.
"""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_zwraca_ok():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
