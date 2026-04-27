from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db

router = APIRouter(prefix="/calculator", tags=["calculator"])


class CatalogService(BaseModel):
    id: str
    dzial: str | None
    rodzaj_uslugi: str | None
    podrodzaj_uslugi: str | None
    usluga: str | None
    billing_model: str
    suggested_unit_cost: Decimal


class CatalogResponse(BaseModel):
    services: list[CatalogService]


class CostEstimateRequest(BaseModel):
    service_id: str
    hours: Decimal = Field(default=Decimal("0"), ge=0)
    units: Decimal = Field(default=Decimal("0"), ge=0)
    people: Decimal = Field(default=Decimal("1"), ge=1)
    fixed_amount: Decimal = Field(default=Decimal("0"), ge=0)


class CostEstimateResponse(BaseModel):
    service_id: str
    billing_model: str
    internal_hourly_rate: Decimal
    estimated_cost: Decimal
    suggested_price: Decimal
    margin_pct: Decimal
    details: str


class ProjectionRequest(BaseModel):
    service_id: str
    monthly_hours: Decimal = Field(default=Decimal("160"), ge=0)
    monthly_units: Decimal = Field(default=Decimal("1"), ge=0)
    people: Decimal = Field(default=Decimal("1"), ge=1)
    years: int = Field(default=5, ge=1, le=10)
    annual_cost_growth_pct: Decimal = Field(default=Decimal("6"), ge=0, le=100)
    annual_price_growth_pct: Decimal = Field(default=Decimal("3"), ge=0, le=100)
    target_margin_pct: Decimal = Field(default=Decimal("20"), ge=0, le=90)


class ProjectionYear(BaseModel):
    year: int
    annual_cost: Decimal
    required_revenue: Decimal
    required_monthly_fee: Decimal
    suggested_revenue: Decimal
    suggested_monthly_fee: Decimal
    projected_margin_pct: Decimal


class ProjectionResponse(BaseModel):
    service_id: str
    billing_model: str
    internal_hourly_rate: Decimal
    rows: list[ProjectionYear]
    assumptions: str


def _billing_model(raw_value: str | None) -> str:
    value = (raw_value or "").lower()
    if "kwota ustalona" in value:
        return "fixed"
    if "x liczba osób" in value or "x ilość" in value:
        return "unit"
    if "rh / szt" in value or "x ilość godzin" in value:
        return "hourly"
    if "opłata miesięczna" in value:
        return "subscription"
    return "mixed"


def _department_rate(db: Session, department: str | None) -> Decimal:
    if not department:
        row = db.execute(text("SELECT COALESCE(AVG(stawka / 160.0), 0)::numeric AS rate FROM t_prac")).mappings().first()
        return row["rate"] if row else Decimal("0")

    row = db.execute(
        text(
            """
            SELECT COALESCE(AVG(stawka / 160.0), 0)::numeric AS rate
            FROM t_prac
            WHERE jednostka ILIKE :department_like
            """
        ),
        {"department_like": f"%{department.strip()}%"},
    ).mappings().first()
    rate = row["rate"] if row else Decimal("0")
    if rate > 0:
        return rate

    fallback = db.execute(text("SELECT COALESCE(AVG(stawka / 160.0), 0)::numeric AS rate FROM t_prac")).mappings().first()
    return fallback["rate"] if fallback else Decimal("0")


@router.get("/catalog", response_model=CatalogResponse)
def get_catalog(db: Session = Depends(get_db)) -> CatalogResponse:
    rows = db.execute(
        text(
            """
            SELECT id, dzial, rodzaj_uslugi, podrodzaj_uslugi, usluga
            FROM cennik
            WHERE COALESCE(usluga, '---') <> '---'
            ORDER BY id
            """
        )
    ).mappings().all()

    services: list[CatalogService] = []
    for row in rows:
        model = _billing_model(row["usluga"])
        base_rate = _department_rate(db, row["dzial"])
        if model == "hourly":
            unit_cost = base_rate
        elif model == "unit":
            unit_cost = base_rate * Decimal("0.5")
        elif model == "subscription":
            unit_cost = base_rate * Decimal("12")
        elif model == "fixed":
            unit_cost = base_rate * Decimal("8")
        else:
            unit_cost = base_rate

        services.append(
            CatalogService(
                id=row["id"],
                dzial=row["dzial"],
                rodzaj_uslugi=row["rodzaj_uslugi"],
                podrodzaj_uslugi=row["podrodzaj_uslugi"],
                usluga=row["usluga"],
                billing_model=model,
                suggested_unit_cost=unit_cost.quantize(Decimal("0.01")),
            )
        )

    return CatalogResponse(services=services)


@router.post("/estimate", response_model=CostEstimateResponse)
def estimate_cost(payload: CostEstimateRequest, db: Session = Depends(get_db)) -> CostEstimateResponse:
    row = db.execute(
        text(
            """
            SELECT id, dzial, usluga
            FROM cennik
            WHERE id = :service_id
            """
        ),
        {"service_id": payload.service_id},
    ).mappings().first()

    if not row:
        raise HTTPException(status_code=404, detail="Nie znaleziono usługi w cenniku.")

    model = _billing_model(row["usluga"])
    hourly_rate = _department_rate(db, row["dzial"]).quantize(Decimal("0.01"))

    if model == "fixed":
        estimated_cost = payload.fixed_amount
        details = "Model kwoty ustalonej."
    elif model == "unit":
        estimated_cost = payload.units * hourly_rate * Decimal("0.5")
        details = "Model jednostkowy: liczba jednostek * stawka przeliczeniowa."
    elif model == "subscription":
        estimated_cost = payload.units * hourly_rate * Decimal("12")
        details = "Model abonamentowy: jednostki * 12h wewnętrznych."
    else:
        estimated_cost = payload.hours * payload.people * hourly_rate
        details = "Model godzinowy: godziny * liczba osób * stawka godzinowa."

    margin_pct = Decimal("20.00")
    suggested_price = estimated_cost * (Decimal("1.00") + margin_pct / Decimal("100.00"))
    return CostEstimateResponse(
        service_id=payload.service_id,
        billing_model=model,
        internal_hourly_rate=hourly_rate,
        estimated_cost=estimated_cost.quantize(Decimal("0.01")),
        suggested_price=suggested_price.quantize(Decimal("0.01")),
        margin_pct=margin_pct,
        details=details,
    )


@router.post("/projection", response_model=ProjectionResponse)
def project_contract(payload: ProjectionRequest, db: Session = Depends(get_db)) -> ProjectionResponse:
    row = db.execute(
        text(
            """
            SELECT id, dzial, usluga
            FROM cennik
            WHERE id = :service_id
            """
        ),
        {"service_id": payload.service_id},
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Nie znaleziono usługi w cenniku.")

    model = _billing_model(row["usluga"])
    hourly_rate = _department_rate(db, row["dzial"]).quantize(Decimal("0.01"))

    if model == "fixed":
        monthly_base_cost = payload.monthly_hours * payload.people * hourly_rate
    elif model == "unit":
        monthly_base_cost = payload.monthly_units * payload.people * hourly_rate * Decimal("0.5")
    elif model == "subscription":
        monthly_base_cost = payload.monthly_units * payload.people * hourly_rate * Decimal("12")
    else:
        monthly_base_cost = payload.monthly_hours * payload.people * hourly_rate

    annual_cost_growth = payload.annual_cost_growth_pct / Decimal("100")
    annual_price_growth = payload.annual_price_growth_pct / Decimal("100")
    target_margin_ratio = payload.target_margin_pct / Decimal("100")
    revenue_divider = Decimal("1") - target_margin_ratio
    if revenue_divider <= Decimal("0"):
        raise HTTPException(status_code=400, detail="Docelowa marża musi być mniejsza niż 100%.")

    rows: list[ProjectionYear] = []
    first_year_required: Decimal | None = None
    for year_no in range(1, payload.years + 1):
        growth_multiplier = (Decimal("1") + annual_cost_growth) ** Decimal(year_no - 1)
        annual_cost = (monthly_base_cost * Decimal("12") * growth_multiplier).quantize(Decimal("0.01"))
        required_revenue = (annual_cost / revenue_divider).quantize(Decimal("0.01"))
        required_monthly_fee = (required_revenue / Decimal("12")).quantize(Decimal("0.01"))

        if first_year_required is None:
            first_year_required = required_revenue
        suggested_revenue = (first_year_required * ((Decimal("1") + annual_price_growth) ** Decimal(year_no - 1))).quantize(
            Decimal("0.01")
        )
        suggested_monthly_fee = (suggested_revenue / Decimal("12")).quantize(Decimal("0.01"))
        projected_margin_pct = (
            ((suggested_revenue - annual_cost) / suggested_revenue) * Decimal("100")
            if suggested_revenue > 0
            else Decimal("0")
        ).quantize(Decimal("0.01"))

        rows.append(
            ProjectionYear(
                year=year_no,
                annual_cost=annual_cost,
                required_revenue=required_revenue,
                required_monthly_fee=required_monthly_fee,
                suggested_revenue=suggested_revenue,
                suggested_monthly_fee=suggested_monthly_fee,
                projected_margin_pct=projected_margin_pct,
            )
        )

    assumptions = (
        f"Model: {model}. Inflacja kosztu: {payload.annual_cost_growth_pct}% r/r. "
        f"Indeksacja ceny: {payload.annual_price_growth_pct}% r/r. Docelowa marża: {payload.target_margin_pct}%."
    )
    return ProjectionResponse(
        service_id=payload.service_id,
        billing_model=model,
        internal_hourly_rate=hourly_rate,
        rows=rows,
        assumptions=assumptions,
    )
