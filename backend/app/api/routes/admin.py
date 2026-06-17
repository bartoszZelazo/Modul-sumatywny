"""Panel administracyjny (prefiks /admin): serwuje admin_panel.html + CRUD na danych.

Edycja wpisów czasu (entry), klientów, usług i kontraktów CRM. Bez auth - narzędzie demo/dev.
"""

from datetime import date
from decimal import Decimal
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db

router = APIRouter(prefix="/admin", tags=["admin"])

PANEL_PATH = Path(__file__).resolve().parents[2] / "admin_panel.html"


class CrmContractRow(BaseModel):
    id: int
    customer_id: int
    rodzaj_czynnosci_id: str | None = None
    czynnosc_id: str | None = None
    period_date: date
    revenue_gross: Decimal
    discount_pct: Decimal


class CrmContractUpdate(BaseModel):
    customer_id: int = Field(ge=1)
    period_date: date
    revenue_gross: Decimal = Field(ge=0)
    discount_pct: Decimal = Field(ge=0, le=100)


class EntryRow(BaseModel):
    row_ref: str
    id: int
    note: str | None = None
    user_id: str
    user_name: str | None = None
    service_id: int
    service_name: str | None = None
    customer_id: int
    customer_name: str | None = None
    day: date
    started_at: str | None = None
    duration_hours: Decimal
    state: str
    updated_by: str
    impersonated_by: str | None = None
    manager_note: str | None = None


class EntryUpdate(BaseModel):
    note: str | None = None
    customer_id: int = Field(ge=1)
    service_id: int = Field(ge=1)
    day: date
    started_at: str | None = None
    duration_hours: Decimal = Field(ge=0)
    state: str
    updated_by: str
    impersonated_by: str | None = None
    manager_note: str | None = None


class CustomerRow(BaseModel):
    id: int
    name: str
    entries_count: int
    revenue_net: Decimal | None = None


class ServiceRow(BaseModel):
    id: int
    parent_id: int | None = None
    name: str
    entries_count: int


@router.get("")
def admin_panel() -> FileResponse:
    """Serwuje statyczny HTML panelu admina."""
    return FileResponse(PANEL_PATH)


@router.get("/entries", response_model=list[EntryRow])
def list_entries(
    limit: int = Query(default=80, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[EntryRow]:
    rows = db.execute(
        text(
            """
            SELECT
                e.ctid::text AS row_ref,
                e.id,
                e.note,
                e.user_id,
                COALESCE(u.name, e.user_id) AS user_name,
                e.service_id,
                COALESCE(s.name, 'Usługa ' || e.service_id::text) AS service_name,
                e.customer_id,
                COALESCE(c.name, 'Klient ' || e.customer_id::text) AS customer_name,
                e.day,
                e.started_at::text AS started_at,
                ROUND(EXTRACT(EPOCH FROM e.duration) / 3600.0, 2)::numeric AS duration_hours,
                e.state::text AS state,
                e.updated_by,
                e.impersonated_by,
                e.manager_note
            FROM entry e
            LEFT JOIN "user" u ON u.id = e.user_id
            LEFT JOIN service s ON s.id = e.service_id
            LEFT JOIN customer c ON c.id = e.customer_id
            ORDER BY e.day DESC, e.id DESC
            LIMIT :limit OFFSET :offset
            """
        ),
        {"limit": limit, "offset": offset},
    ).mappings().all()
    return [EntryRow(**row) for row in rows]


@router.put("/entries/{row_ref}")
def update_entry(row_ref: str, payload: EntryUpdate, db: Session = Depends(get_db)) -> dict[str, str]:
    """Aktualizuje wpis czasu pracy (entry) wskazany przez row_ref."""
    result = db.execute(
        text(
            """
            UPDATE entry
            SET
                note = :note,
                customer_id = :customer_id,
                service_id = :service_id,
                day = :day,
                started_at = CAST(:started_at AS time),
                duration = make_interval(secs => CAST(:duration_hours * 3600 AS integer)),
                state = CAST(:state AS entry_state),
                updated_at = now(),
                updated_by = :updated_by,
                impersonated_by = :impersonated_by,
                manager_note = :manager_note
            WHERE ctid = CAST(:row_ref AS tid)
            """
        ),
        {
            "row_ref": row_ref,
            "note": payload.note,
            "customer_id": payload.customer_id,
            "service_id": payload.service_id,
            "day": payload.day,
            "started_at": payload.started_at,
            "duration_hours": payload.duration_hours,
            "state": payload.state,
            "updated_by": payload.updated_by,
            "impersonated_by": payload.impersonated_by,
            "manager_note": payload.manager_note,
        },
    )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Nie znaleziono rekordu entry.")
    db.commit()
    return {"status": "ok"}


@router.get("/customers", response_model=list[CustomerRow])
def list_customers(
    limit: int = Query(default=80, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[CustomerRow]:
    rows = db.execute(
        text(
            """
            WITH customer_stats AS (
                SELECT
                    c.id,
                    c.name,
                    COUNT(e.id)::int AS entries_count,
                    SUM(cr.revenue_gross * (1 - COALESCE(cr.discount_pct, 0) / 100.0))::numeric AS revenue_net
                FROM customer c
                LEFT JOIN entry e ON e.customer_id = c.id
                LEFT JOIN crm_contracts cr ON cr.customer_id = c.id
                GROUP BY c.id, c.name
            )
            SELECT id, name, entries_count, revenue_net
            FROM customer_stats
            ORDER BY entries_count DESC, id
            LIMIT :limit OFFSET :offset
            """
        ),
        {"limit": limit, "offset": offset},
    ).mappings().all()
    return [CustomerRow(**row) for row in rows]


@router.get("/services", response_model=list[ServiceRow])
def list_services(
    limit: int = Query(default=80, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[ServiceRow]:
    rows = db.execute(
        text(
            """
            SELECT
                s.id,
                s.parent_id,
                s.name,
                COUNT(e.id)::int AS entries_count
            FROM service s
            LEFT JOIN entry e ON e.service_id = s.id
            GROUP BY s.id, s.parent_id, s.name
            ORDER BY entries_count DESC, s.id
            LIMIT :limit OFFSET :offset
            """
        ),
        {"limit": limit, "offset": offset},
    ).mappings().all()
    return [ServiceRow(**row) for row in rows]


@router.get("/crm-contracts", response_model=list[CrmContractRow])
def list_crm_contracts(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[CrmContractRow]:
    rows = db.execute(
        text(
            """
            SELECT
                id,
                customer_id,
                rodzaj_czynnosci_id,
                czynnosc_id,
                period_date,
                revenue_gross,
                discount_pct
            FROM crm_contracts
            ORDER BY period_date DESC, id DESC
            LIMIT :limit OFFSET :offset
            """
        ),
        {"limit": limit, "offset": offset},
    ).mappings().all()
    return [CrmContractRow(**row) for row in rows]


@router.put("/crm-contracts/{contract_id}")
def update_crm_contract(contract_id: int, payload: CrmContractUpdate, db: Session = Depends(get_db)) -> dict[str, str]:
    """Aktualizuje kontrakt CRM (przychód brutto + rabat) - wpływa na marżę w wykresach."""
    result = db.execute(
        text(
            """
            UPDATE crm_contracts
            SET
                customer_id = :customer_id,
                period_date = :period_date,
                revenue_gross = :revenue_gross,
                discount_pct = :discount_pct
            WHERE id = :contract_id
            """
        ),
        {
            "contract_id": contract_id,
            "customer_id": payload.customer_id,
            "period_date": payload.period_date,
            "revenue_gross": payload.revenue_gross,
            "discount_pct": payload.discount_pct,
        },
    )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Nie znaleziono rekordu crm_contracts.")
    db.commit()
    return {"status": "ok"}
