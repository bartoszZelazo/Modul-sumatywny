from datetime import date

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db

router = APIRouter(tags=["charts"])


def _labor_dataframe(db: Session, start_date: date | None = None, end_date: date | None = None) -> pd.DataFrame:
    labor_sql = text(
        """
        SELECT
            ts.data,
            ts.customer_id,
            ts.rodzaj_czynnosci_id,
            ts.czynnosc_id,
            ts.prac_id,
            COALESCE(tp.jednostka, 'Nieznany dzial') AS dzial,
            COALESCE(tp.imie, '') || ' ' || COALESCE(tp.nazwisko, '') AS pracownik,
            COALESCE(NULLIF(REPLACE(TRIM(ts.czas_zadania_h), ',', '.'), ''), '0')::numeric AS hours,
            COALESCE(tp.stawka, 0)::numeric AS monthly_rate
        FROM timesheety ts
        LEFT JOIN t_prac tp ON tp.prac_id = ts.prac_id
        WHERE (:start_date IS NULL OR ts.data >= :start_date)
          AND (:end_date IS NULL OR ts.data <= :end_date)
        """
    )
    labor_df = pd.read_sql(labor_sql, db.bind, params={"start_date": start_date, "end_date": end_date})
    if labor_df.empty:
        return labor_df

    labor_df["hours"] = labor_df["hours"].astype(float)
    labor_df["monthly_rate"] = labor_df["monthly_rate"].astype(float)
    labor_df["labor_cost"] = labor_df["hours"] * (labor_df["monthly_rate"] / 160.0)
    labor_df["klient"] = labor_df["customer_id"].astype(str).map(lambda customer_id: f"Klient {customer_id}")
    return labor_df


def _revenue_dataframe(db: Session, start_date: date | None = None, end_date: date | None = None) -> pd.DataFrame:
    revenue_sql = text(
        """
        SELECT
            cr.customer_id,
            cr.rodzaj_czynnosci_id,
            cr.czynnosc_id,
            cr.period_date,
            cr.revenue_gross,
            COALESCE(cr.discount_pct, 0) AS discount_pct,
            (cr.revenue_gross * (1 - COALESCE(cr.discount_pct, 0) / 100.0)) AS revenue_net
        FROM crm_contracts cr
        WHERE (:start_date IS NULL OR cr.period_date >= :start_date)
          AND (:end_date IS NULL OR cr.period_date <= :end_date)
        """
    )
    revenue_df = pd.read_sql(revenue_sql, db.bind, params={"start_date": start_date, "end_date": end_date})
    if revenue_df.empty:
        return revenue_df
    revenue_df["revenue_net"] = revenue_df["revenue_net"].astype(float)
    return revenue_df


@router.get("/waterfall-profitability")
def waterfall_profitability(
    customer_id: int | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
    labor_df = _labor_dataframe(db, start_date, end_date)
    if labor_df.empty:
        raise HTTPException(status_code=404, detail="Brak danych timesheet do wygenerowania wykresu.")

    revenue_df = _revenue_dataframe(db, start_date, end_date)
    if revenue_df.empty:
        raise HTTPException(status_code=404, detail="Brak danych przychodowych crm_contracts do wygenerowania wykresu.")

    selected_customer = customer_id if customer_id is not None else int(labor_df["customer_id"].iloc[0])
    customer_labor = labor_df[labor_df["customer_id"] == selected_customer]
    if customer_labor.empty:
        raise HTTPException(status_code=404, detail=f"Brak danych dla klienta {selected_customer}.")

    customer_revenue = revenue_df[revenue_df["customer_id"] == selected_customer]["revenue_net"].sum()
    if customer_revenue == 0:
        raise HTTPException(status_code=404, detail=f"Brak przychodu dla klienta {selected_customer}.")

    cost_by_department = (
        customer_labor.groupby("dzial", as_index=False)["labor_cost"].sum().sort_values("labor_cost", ascending=False)
    )
    total_cost = float(cost_by_department["labor_cost"].sum())
    margin = float(customer_revenue - total_cost)

    x_labels = ["Przychod netto"] + cost_by_department["dzial"].tolist() + ["Marza brutto"]
    y_values = [float(customer_revenue)] + (-cost_by_department["labor_cost"]).tolist() + [0]
    measures = ["absolute"] + ["relative"] * len(cost_by_department) + ["total"]

    fig = go.Figure(
        go.Waterfall(
            name=f"Klient {selected_customer}",
            orientation="v",
            measure=measures,
            x=x_labels,
            y=y_values,
            decreasing={"marker": {"color": "#d64545"}},
            increasing={"marker": {"color": "#2e7d32"}},
            totals={"marker": {"color": "#1f4e79"}},
            connector={"line": {"color": "#7a7a7a", "width": 1}},
            hovertemplate="%{x}<br>%{y:,.2f} PLN<extra></extra>",
        )
    )
    fig.update_layout(
        template="plotly_white",
        title=f"Rentownosc klienta {selected_customer}: przychod -> koszty dzialow -> marza",
        yaxis_title="Kwota (PLN)",
        showlegend=False,
        margin=dict(l=40, r=20, t=80, b=40),
        annotations=[
            dict(
                x=1,
                y=1.07,
                xref="paper",
                yref="paper",
                showarrow=False,
                text=f"Przychod: {customer_revenue:,.2f} PLN | Koszt: {total_cost:,.2f} PLN | Marza: {margin:,.2f} PLN",
                font=dict(size=12, color="#334155"),
            )
        ],
    )
    return Response(content=fig.to_json(), media_type="application/json")


@router.get("/sunburst-utilization")
def sunburst_utilization(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
    labor_df = _labor_dataframe(db, start_date, end_date)
    if labor_df.empty:
        raise HTTPException(status_code=404, detail="Brak danych timesheet do wykresu utilization.")

    utilization_df = (
        labor_df.groupby(["dzial", "pracownik", "klient"], as_index=False)["hours"].sum().rename(columns={"hours": "godziny"})
    )

    fig = px.sunburst(
        utilization_df,
        path=["dzial", "pracownik", "klient"],
        values="godziny",
        color="godziny",
        color_continuous_scale="Blues",
        template="plotly_white",
        title="Wykorzystanie czasu i struktura kosztow: Dzial -> Pracownik -> Klient",
    )
    fig.update_traces(
        hovertemplate="<b>%{label}</b><br>Godziny: %{value:.2f} h<br>Udzial: %{percentParent}<extra></extra>",
    )
    fig.update_layout(margin=dict(l=10, r=10, t=80, b=10))
    return Response(content=fig.to_json(), media_type="application/json")


@router.get("/inflation-simulation")
def inflation_simulation(
    inflation_rate: float = Query(default=0.005, ge=0, le=0.2),
    months: int = Query(default=12, ge=3, le=36),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
    labor_df = _labor_dataframe(db, start_date, end_date)
    revenue_df = _revenue_dataframe(db, start_date, end_date)
    if labor_df.empty or revenue_df.empty:
        raise HTTPException(status_code=404, detail="Brak danych do symulacji inflacyjnej.")

    monthly_cost = float(labor_df["labor_cost"].sum())
    monthly_revenue = float(revenue_df["revenue_net"].sum())
    if monthly_revenue == 0:
        raise HTTPException(status_code=404, detail="Brak przychodu netto do symulacji inflacyjnej.")

    timeline = pd.date_range(start=pd.Timestamp.today().to_period("M").to_timestamp(), periods=months, freq="MS")
    revenue_line = [monthly_revenue for _ in range(months)]
    cost_line = [monthly_cost * ((1 + inflation_rate) ** idx) for idx in range(months)]
    margin_line = [revenue_line[idx] - cost_line[idx] for idx in range(months)]

    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=timeline,
            y=revenue_line,
            mode="lines+markers",
            name="Przychod (stala cena)",
            line=dict(color="#1f4e79", width=3),
            hovertemplate="Miesiac: %{x|%Y-%m}<br>Przychod: %{y:,.2f} PLN<extra></extra>",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=timeline,
            y=cost_line,
            mode="lines+markers",
            name="Koszt (inflacja m/m)",
            line=dict(color="#d64545", width=3),
            hovertemplate="Miesiac: %{x|%Y-%m}<br>Koszt: %{y:,.2f} PLN<extra></extra>",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=timeline,
            y=margin_line,
            mode="lines",
            name="Marza",
            line=dict(color="#2e7d32", dash="dot", width=2),
            hovertemplate="Miesiac: %{x|%Y-%m}<br>Marza: %{y:,.2f} PLN<extra></extra>",
        )
    )

    fig.update_layout(
        template="plotly_white",
        title=f"Symulacja inflacyjna: stala cena vs rosnacy koszt ({inflation_rate * 100:.2f}% m/m)",
        xaxis=dict(
            title="Miesiac",
            rangeslider=dict(visible=True),
            type="date",
        ),
        yaxis_title="Kwota (PLN)",
        legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
        margin=dict(l=40, r=20, t=80, b=40),
    )
    return Response(content=fig.to_json(), media_type="application/json")
