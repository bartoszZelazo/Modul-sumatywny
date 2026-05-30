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
    revenue_group_id_expr: str,
    start_date: date | None,
    end_date: date | None,
    limit: int,
    offset: int,
) -> tuple[list[ProfitabilityRow], int]:
    base_sql = f"""
        WITH normalized AS (
            SELECT
                e.customer_id,
                COALESCE(c.name, 'Klient ' || e.customer_id::text) AS customer_name,
                COALESCE(parent.id, s.id)::text AS rodzaj_czynnosci_id,
                COALESCE(parent.name, s.name) AS rodzaj_czynnosci_nazwa,
                s.id::text AS czynnosc_id,
                s.name AS czynnosc_nazwa,
                COALESCE(EXTRACT(EPOCH FROM e.duration) / 3600.0, 0)::numeric AS hours,
                COALESCE(tp.stawka, 0)::numeric AS monthly_rate
            FROM entry e
            LEFT JOIN service s ON s.id = e.service_id
            LEFT JOIN service parent ON parent.id = s.parent_id
            LEFT JOIN "user" u ON u.id = e.user_id
            LEFT JOIN t_prac tp ON tp.prac_id = u.id::int
            LEFT JOIN customer c ON c.id = e.customer_id
            WHERE (:start_date IS NULL OR e.day >= :start_date)
              AND (:end_date IS NULL OR e.day <= :end_date)
        ),
        cost_grouped AS (
            SELECT
                {group_id_expr} AS key,
                {group_label_expr} AS label,
                SUM(hours) AS total_hours,
                SUM(hours * (monthly_rate / 160.0)) AS total_cost,
                COUNT(*)::int AS entries_count
            FROM normalized
            GROUP BY 1, 2
        ),
        revenue_grouped AS (
            SELECT
                {revenue_group_id_expr} AS key,
                SUM(cr.revenue_gross * (1 - COALESCE(cr.discount_pct, 0) / 100.0)) AS revenue_net
            FROM crm_contracts cr
            WHERE (:start_date IS NULL OR cr.period_date >= :start_date)
              AND (:end_date IS NULL OR cr.period_date <= :end_date)
            GROUP BY 1
        )
        SELECT
            c.key,
            c.label,
            COALESCE(c.total_hours, 0)::numeric AS total_hours,
            COALESCE(c.total_cost, 0)::numeric AS total_cost,
            COALESCE(c.total_cost / NULLIF(c.total_hours, 0), 0)::numeric AS avg_hourly_cost,
            c.entries_count,
            COALESCE(r.revenue_net, 0)::numeric AS revenue_net,
            (COALESCE(r.revenue_net, 0) - COALESCE(c.total_cost, 0))::numeric AS margin_amount,
            COALESCE(
                ((COALESCE(r.revenue_net, 0) - COALESCE(c.total_cost, 0)) / NULLIF(COALESCE(r.revenue_net, 0), 0)) * 100,
                0
            )::numeric AS margin_pct
        FROM cost_grouped c
        LEFT JOIN revenue_grouped r ON r.key = c.key
        ORDER BY margin_amount DESC, c.key
        LIMIT :limit OFFSET :offset;
    """

    count_sql = f"""
        WITH normalized AS (
            SELECT
                e.customer_id,
                COALESCE(c.name, 'Klient ' || e.customer_id::text) AS customer_name,
                COALESCE(parent.id, s.id)::text AS rodzaj_czynnosci_id,
                COALESCE(parent.name, s.name) AS rodzaj_czynnosci_nazwa,
                s.id::text AS czynnosc_id,
                s.name AS czynnosc_nazwa
            FROM entry e
            LEFT JOIN service s ON s.id = e.service_id
            LEFT JOIN service parent ON parent.id = s.parent_id
            LEFT JOIN customer c ON c.id = e.customer_id
            WHERE (:start_date IS NULL OR e.day >= :start_date)
              AND (:end_date IS NULL OR e.day <= :end_date)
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
            revenue_net=row["revenue_net"],
            margin_amount=row["margin_amount"],
            margin_pct=row["margin_pct"],
            has_revenue_data=True,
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
        group_label_expr="customer_name",
        revenue_group_id_expr="cr.customer_id::text",
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )
    return ProfitabilityResponse(items=items, total_items=total_items, has_revenue_data=True)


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
        revenue_group_id_expr="cr.rodzaj_czynnosci_id",
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )
    return ProfitabilityResponse(items=items, total_items=total_items, has_revenue_data=True)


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
        revenue_group_id_expr="cr.czynnosc_id",
        start_date=start_date,
        end_date=end_date,
        limit=limit,
        offset=offset,
    )
    return ProfitabilityResponse(items=items, total_items=total_items, has_revenue_data=True)


@router.get("/alerts", response_model=AlertsResponse)
def profitability_alerts(
    start_date: date | None = None,
    end_date: date | None = None,
    cost_threshold: Decimal = Query(default=Decimal("1000"), ge=Decimal("0")),
    hourly_cost_threshold: Decimal = Query(default=Decimal("120"), ge=Decimal("0")),
    min_margin_pct: Decimal = Query(default=Decimal("20"), ge=Decimal("0")),
    discount_threshold: Decimal = Query(default=Decimal("10"), ge=Decimal("0")),
    db: Session = Depends(get_db),
) -> AlertsResponse:
    sql = """
        WITH normalized AS (
            SELECT
                e.customer_id,
                COALESCE(c.name, 'Klient ' || e.customer_id::text) AS customer_name,
                COALESCE(EXTRACT(EPOCH FROM e.duration) / 3600.0, 0)::numeric AS hours,
                COALESCE(tp.stawka, 0)::numeric AS monthly_rate
            FROM entry e
            LEFT JOIN customer c ON c.id = e.customer_id
            LEFT JOIN "user" u ON u.id = e.user_id
            LEFT JOIN t_prac tp ON tp.prac_id = u.id::int
            WHERE (:start_date IS NULL OR e.day >= :start_date)
              AND (:end_date IS NULL OR e.day <= :end_date)
        ),
        by_client AS (
            SELECT
                customer_id::text AS key,
                SUM(hours) AS total_hours,
                SUM(hours * (monthly_rate / 160.0)) AS total_cost
            FROM normalized
            GROUP BY customer_id
        ),
        revenue_by_client AS (
            SELECT
                cr.customer_id::text AS key,
                SUM(cr.revenue_gross * (1 - COALESCE(cr.discount_pct, 0) / 100.0)) AS revenue_net,
                MAX(COALESCE(cr.discount_pct, 0)) AS max_discount_pct
            FROM crm_contracts cr
            WHERE (:start_date IS NULL OR cr.period_date >= :start_date)
              AND (:end_date IS NULL OR cr.period_date <= :end_date)
            GROUP BY cr.customer_id
        )
        SELECT
            c.key,
            COALESCE(c.total_hours, 0)::numeric AS total_hours,
            COALESCE(c.total_cost, 0)::numeric AS total_cost,
            COALESCE(c.total_cost / NULLIF(c.total_hours, 0), 0)::numeric AS avg_hourly_cost,
            COALESCE(r.revenue_net, 0)::numeric AS revenue_net,
            COALESCE(
                ((COALESCE(r.revenue_net, 0) - COALESCE(c.total_cost, 0)) / NULLIF(COALESCE(r.revenue_net, 0), 0)) * 100,
                0
            )::numeric AS margin_pct,
            COALESCE(r.max_discount_pct, 0)::numeric AS max_discount_pct
        FROM by_client c
        LEFT JOIN revenue_by_client r ON r.key = c.key
        ORDER BY c.total_cost DESC;
    """

    rows = db.execute(text(sql), {"start_date": start_date, "end_date": end_date}).mappings().all()
    alerts: list[AlertRow] = []

    for row in rows:
        client_key = str(row["key"])
        total_cost = row["total_cost"]
        avg_hourly_cost = row["avg_hourly_cost"]
        margin_pct = row["margin_pct"]
        max_discount_pct = row["max_discount_pct"]
        revenue_net = row["revenue_net"]

        if total_cost > cost_threshold:
            alerts.append(
                AlertRow(
                    code="COST_EXCEEDS_THRESHOLD",
                    severity="warning",
                    scope="client",
                    ref=client_key,
                    message=f"Klient {client_key}: koszt {total_cost} przekracza próg {cost_threshold}.",
                )
            )
        if avg_hourly_cost > hourly_cost_threshold:
            alerts.append(
                AlertRow(
                    code="HIGH_AVG_HOURLY_COST",
                    severity="info",
                    scope="client",
                    ref=client_key,
                    message=f"Klient {client_key}: średni koszt godzinowy {avg_hourly_cost} przekracza próg {hourly_cost_threshold}.",
                )
            )
        if revenue_net <= 0:
            alerts.append(
                AlertRow(
                    code="MISSING_REVENUE_FOR_CLIENT",
                    severity="warning",
                    scope="client",
                    ref=client_key,
                    message=f"Klient {client_key}: brak przychodu do pełnego liczenia marży.",
                )
            )
        elif margin_pct < min_margin_pct:
            alerts.append(
                AlertRow(
                    code="LOW_MARGIN",
                    severity="warning",
                    scope="client",
                    ref=client_key,
                    message=f"Klient {client_key}: marża {margin_pct:.2f}% jest poniżej progu {min_margin_pct}%.",
                )
            )
        if max_discount_pct > discount_threshold:
            alerts.append(
                AlertRow(
                    code="HIGH_DISCOUNT",
                    severity="info",
                    scope="client",
                    ref=client_key,
                    message=f"Klient {client_key}: rabat maksymalny {max_discount_pct:.2f}% przekracza próg {discount_threshold}%.",
                )
            )

    return AlertsResponse(alerts=alerts)
