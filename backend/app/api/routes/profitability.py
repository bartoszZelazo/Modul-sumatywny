from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db

router = APIRouter(prefix="/profitability", tags=["profitability"])


class ProfitabilityRow(BaseModel):
    key: str
    label: str
    total_hours: Decimal
    total_cost: Decimal
    avg_hourly_cost: Decimal
    entries_count: int
    revenue_net: Decimal | None = None
    margin_amount: Decimal | None = None
    margin_pct: Decimal | None = None
    has_revenue_data: bool = False


class ProfitabilityResponse(BaseModel):
    items: list[ProfitabilityRow]
    total_items: int
    has_revenue_data: bool


class AlertRow(BaseModel):
    code: str
    severity: str
    scope: str
    ref: str
    message: str


class AlertsResponse(BaseModel):
    alerts: list[AlertRow]


def _query_aggregates(
    db: Session,
    group_id_expr: str,
    group_label_expr: str,
    start_date: date | None,
    end_date: date | None,
    limit: int,
    offset: int,
) -> tuple[list[ProfitabilityRow], int]:
    base_sql = f"""
        WITH normalized AS (
            SELECT
                ts.customer_id,
                ts.rodzaj_czynnosci_id,
                ts.rodzaj_czynnosci_nazwa,
                ts.czynnosc_id,
                ts.czynnosc_nazwa,
                COALESCE(NULLIF(REPLACE(TRIM(ts.czas_zadania_h), ',', '.'), ''), '0')::numeric AS hours,
                COALESCE(tp.stawka, 0)::numeric AS monthly_rate
            FROM timesheety ts
            LEFT JOIN t_prac tp ON tp.prac_id = ts.prac_id
            WHERE (:start_date IS NULL OR ts.data >= :start_date)
              AND (:end_date IS NULL OR ts.data <= :end_date)
        ),
        grouped AS (
            SELECT
                {group_id_expr} AS key,
                {group_label_expr} AS label,
                SUM(hours) AS total_hours,
                SUM(hours * (monthly_rate / 160.0)) AS total_cost,
                COUNT(*)::int AS entries_count
            FROM normalized
            GROUP BY 1, 2
        )
        SELECT
            key,
            label,
            COALESCE(total_hours, 0)::numeric AS total_hours,
            COALESCE(total_cost, 0)::numeric AS total_cost,
            COALESCE(total_cost / NULLIF(total_hours, 0), 0)::numeric AS avg_hourly_cost,
            entries_count
        FROM grouped
        ORDER BY total_cost DESC, key
        LIMIT :limit OFFSET :offset;
    """

    count_sql = f"""
        WITH normalized AS (
            SELECT
                ts.customer_id,
                ts.rodzaj_czynnosci_id,
                ts.rodzaj_czynnosci_nazwa,
                ts.czynnosc_id,
                ts.czynnosc_nazwa
            FROM timesheety ts
            WHERE (:start_date IS NULL OR ts.data >= :start_date)
              AND (:end_date IS NULL OR ts.data <= :end_date)
        )
        SELECT COUNT(*)::int FROM (
            SELECT {group_id_expr} AS key, {group_label_expr} AS label
            FROM normalized
            GROUP BY 1, 2
        ) t;
    """

    params = {
        "start_date": start_date,
        "end_date": end_date,
        "limit": limit,
        "offset": offset,
    }

    rows = db.execute(text(base_sql), params).mappings().all()
    total_items = db.execute(text(count_sql), params).scalar_one()
    items = [
        ProfitabilityRow(
            key=str(row["key"]),
            label=str(row["label"]),
            total_hours=row["total_hours"],
            total_cost=row["total_cost"],
            avg_hourly_cost=row["avg_hourly_cost"],
            entries_count=row["entries_count"],
        )
        for row in rows
    ]
    return items, int(total_items)


@router.get("/clients", response_model=ProfitabilityResponse)
def profitability_by_clients(
    start_date: date | None = None,
    end_date: date | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> ProfitabilityResponse:
    items, total_items = _query_aggregates(
        db=db,
        group_id_expr="customer_id::text",
        group_label_expr="'Klient ' || customer_id::text",
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )
    return ProfitabilityResponse(items=items, total_items=total_items, has_revenue_data=False)


@router.get("/services", response_model=ProfitabilityResponse)
def profitability_by_services(
    start_date: date | None = None,
    end_date: date | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> ProfitabilityResponse:
    items, total_items = _query_aggregates(
        db=db,
        group_id_expr="rodzaj_czynnosci_id",
        group_label_expr="COALESCE(rodzaj_czynnosci_nazwa, rodzaj_czynnosci_id)",
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )
    return ProfitabilityResponse(items=items, total_items=total_items, has_revenue_data=False)


@router.get("/processes", response_model=ProfitabilityResponse)
def profitability_by_processes(
    start_date: date | None = None,
    end_date: date | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> ProfitabilityResponse:
    items, total_items = _query_aggregates(
        db=db,
        group_id_expr="czynnosc_id",
        group_label_expr="COALESCE(czynnosc_nazwa, czynnosc_id)",
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )
    return ProfitabilityResponse(items=items, total_items=total_items, has_revenue_data=False)


@router.get("/alerts", response_model=AlertsResponse)
def profitability_alerts(
    start_date: date | None = None,
    end_date: date | None = None,
    cost_threshold: Decimal = Query(default=Decimal("1000"), ge=Decimal("0")),
    hourly_cost_threshold: Decimal = Query(default=Decimal("120"), ge=Decimal("0")),
    db: Session = Depends(get_db),
) -> AlertsResponse:
    sql = """
        WITH normalized AS (
            SELECT
                ts.customer_id,
                COALESCE(NULLIF(REPLACE(TRIM(ts.czas_zadania_h), ',', '.'), ''), '0')::numeric AS hours,
                COALESCE(tp.stawka, 0)::numeric AS monthly_rate
            FROM timesheety ts
            LEFT JOIN t_prac tp ON tp.prac_id = ts.prac_id
            WHERE (:start_date IS NULL OR ts.data >= :start_date)
              AND (:end_date IS NULL OR ts.data <= :end_date)
        ),
        by_client AS (
            SELECT
                customer_id::text AS key,
                SUM(hours) AS total_hours,
                SUM(hours * (monthly_rate / 160.0)) AS total_cost
            FROM normalized
            GROUP BY customer_id
        )
        SELECT
            key,
            COALESCE(total_hours, 0)::numeric AS total_hours,
            COALESCE(total_cost, 0)::numeric AS total_cost,
            COALESCE(total_cost / NULLIF(total_hours, 0), 0)::numeric AS avg_hourly_cost
        FROM by_client
        ORDER BY total_cost DESC;
    """

    rows = db.execute(text(sql), {"start_date": start_date, "end_date": end_date}).mappings().all()
    alerts: list[AlertRow] = [
        AlertRow(
            code="MISSING_REVENUE_DATA",
            severity="warning",
            scope="global",
            ref="revenue",
            message="Brak tabeli przychodowej CRM - marza i rentownosc nie sa jeszcze liczone.",
        )
    ]

    for row in rows:
        client_key = str(row["key"])
        total_cost = row["total_cost"]
        avg_hourly_cost = row["avg_hourly_cost"]

        if total_cost > cost_threshold:
            alerts.append(
                AlertRow(
                    code="COST_EXCEEDS_THRESHOLD",
                    severity="warning",
                    scope="client",
                    ref=client_key,
                    message=f"Klient {client_key}: koszt {total_cost} przekracza prog {cost_threshold}.",
                )
            )
        if avg_hourly_cost > hourly_cost_threshold:
            alerts.append(
                AlertRow(
                    code="HIGH_AVG_HOURLY_COST",
                    severity="info",
                    scope="client",
                    ref=client_key,
                    message=f"Klient {client_key}: sredni koszt godzinowy {avg_hourly_cost} przekracza prog {hourly_cost_threshold}.",
                )
            )

    return AlertsResponse(alerts=alerts)
