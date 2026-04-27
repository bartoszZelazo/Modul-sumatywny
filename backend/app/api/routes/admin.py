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


class TimesheetRow(BaseModel):
    row_ref: str
    prac_id: int
    customer_id: int
    rodzaj_czynnosci_id: str | None = None
    czynnosc_id: str | None = None
    data: date
    czas_zadania_h: Decimal


class TimesheetUpdate(BaseModel):
    customer_id: int = Field(ge=1)
    data: date
    czas_zadania_h: Decimal = Field(ge=0)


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


@router.get("")
def admin_panel() -> FileResponse:
    return FileResponse(PANEL_PATH)


@router.get("/timesheety", response_model=list[TimesheetRow])
def list_timesheets(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[TimesheetRow]:
    rows = db.execute(
        text(
            """
            SELECT
                ctid::text AS row_ref,
                prac_id,
                customer_id,
                rodzaj_czynnosci_id,
                czynnosc_id,
                data,
                czas_zadania_h
            FROM timesheety
            ORDER BY data DESC, prac_id
            LIMIT :limit OFFSET :offset
            """
        ),
        {"limit": limit, "offset": offset},
    ).mappings().all()
    return [TimesheetRow(**row) for row in rows]


@router.put("/timesheety/{row_ref}")
def update_timesheet(row_ref: str, payload: TimesheetUpdate, db: Session = Depends(get_db)) -> dict[str, str]:
    result = db.execute(
        text(
            """
            UPDATE timesheety
            SET
                customer_id = :customer_id,
                data = :data,
                czas_zadania_h = :czas_zadania_h
            WHERE ctid = CAST(:row_ref AS tid)
            """
        ),
        {
            "row_ref": row_ref,
            "customer_id": payload.customer_id,
            "data": payload.data,
            "czas_zadania_h": payload.czas_zadania_h,
        },
    )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Nie znaleziono rekordu timesheet.")
    db.commit()
    return {"status": "ok"}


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
