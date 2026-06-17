"""Test jednostkowy logiki biznesowej kalkulatora.

Sprawdza _billing_model - mapowanie opisu usługi z cennika na model rozliczeń.
Funkcja czysta, bez bazy danych.
"""

import pytest

from app.api.routes.calculator import _billing_model


@pytest.mark.parametrize(
    "opis, oczekiwany_model",
    [
        ("Kwota ustalona za projekt", "fixed"),
        ("RH / szt", "hourly"),
        ("Stawka x ilość godzin", "hourly"),
        ("Cena x liczba osób", "unit"),
        ("Opłata miesięczna abonament", "subscription"),
        ("Coś nietypowego", "mixed"),
        ("", "mixed"),
        (None, "mixed"),
    ],
)
def test_billing_model_rozpoznaje_modele(opis, oczekiwany_model):
    assert _billing_model(opis) == oczekiwany_model
