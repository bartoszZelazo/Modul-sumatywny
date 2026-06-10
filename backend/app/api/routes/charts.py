from datetime import date

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import JSONResponse
from plotly.subplots import make_subplots
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db

router = APIRouter(tags=["charts"])

BRAND_COLORS = {
    "nav": "#22004b",
    "nav_light": "#8a63d2",
    "accent": "#ff6a1a",
    "accent_soft": "#ffb287",
    "blue": "#6fa8dc",
    "blue_dark": "#2f7dca",
    "text": "#334155",
    "surface": "#f7f6fb",
}


def _resolve_customer_ids(
    customer_id: int | None = None, customer_ids: str | None = None
) -> list[int] | None:
    if customer_id is not None:
        return [customer_id]
    if not customer_ids:
        return None
    try:
        ids = [int(x.strip()) for x in customer_ids.split(",") if x.strip()]
    except ValueError:
        raise HTTPException(
            status_code=422,
            detail="Nieprawidłowy format customer_ids — oczekiwano listy liczb po przecinku.",
        )
    return ids or None


def _labor_dataframe(
    db: Session,
    start_date: date | None = None,
    end_date: date | None = None,
    customer_ids: list[int] | None = None,
    branch: str | None = None,
) -> pd.DataFrame:
    labor_sql = text(
        """
        WITH service_tree AS (
            SELECT
                s.id AS czynnosc_id,
                s.name AS czynnosc_nazwa,
                COALESCE(parent.id, s.id) AS rodzaj_czynnosci_id,
                COALESCE(parent.name, s.name) AS rodzaj_czynnosci_nazwa
            FROM service s
            LEFT JOIN service parent ON parent.id = s.parent_id
        )
        SELECT
            e.day AS data,
            e.customer_id,
            st.rodzaj_czynnosci_id::text,
            st.rodzaj_czynnosci_nazwa,
            st.czynnosc_id::text,
            st.czynnosc_nazwa,
            e.user_id::int AS prac_id,
            COALESCE(tp.jednostka, 'Nieznany dział') AS dzial,
            COALESCE(u.name, COALESCE(tp.imie, '') || ' ' || COALESCE(tp.nazwisko, '')) AS pracownik,
            COALESCE(EXTRACT(EPOCH FROM e.duration) / 3600.0, 0)::numeric AS hours,
            COALESCE(tp.stawka, 0)::numeric AS monthly_rate
        FROM entry e
        LEFT JOIN service_tree st ON st.czynnosc_id = e.service_id
        LEFT JOIN "user" u ON u.id = e.user_id
        LEFT JOIN t_prac tp ON tp.prac_id = u.id::int
        WHERE (:start_date IS NULL OR e.day >= :start_date)
          AND (:end_date IS NULL OR e.day <= :end_date)
        """
    )
    labor_df = pd.read_sql(
        labor_sql, db.bind, params={"start_date": start_date, "end_date": end_date}
    )
    if labor_df.empty:
        return labor_df
    if customer_ids:
        labor_df = labor_df[labor_df["customer_id"].isin(customer_ids)]
    if labor_df.empty:
        return labor_df
    if branch:
        labor_df = labor_df[labor_df["dzial"] == branch]
    if labor_df.empty:
        return labor_df

    labor_df["hours"] = labor_df["hours"].astype(float)
    labor_df["monthly_rate"] = labor_df["monthly_rate"].astype(float)
    labor_df["labor_cost"] = labor_df["hours"] * (labor_df["monthly_rate"] / 160.0)
    labor_df["klient"] = (
        labor_df["customer_id"]
        .astype(str)
        .map(lambda customer_id: f"Klient {customer_id}")
    )
    return labor_df


def _revenue_dataframe(
    db: Session,
    start_date: date | None = None,
    end_date: date | None = None,
    customer_ids: list[int] | None = None,
) -> pd.DataFrame:
    revenue_sql = text(
        """
        SELECT
            cr.customer_id,
            COALESCE(c.name, 'Klient ' || cr.customer_id::text) AS customer_name,
            cr.rodzaj_czynnosci_id,
            cr.czynnosc_id,
            cr.period_date,
            cr.revenue_gross,
            COALESCE(cr.discount_pct, 0) AS discount_pct,
            (cr.revenue_gross * (1 - COALESCE(cr.discount_pct, 0) / 100.0)) AS revenue_net
        FROM crm_contracts cr
        LEFT JOIN customer c ON c.id = cr.customer_id
        WHERE (:start_date IS NULL OR cr.period_date >= :start_date)
          AND (:end_date IS NULL OR cr.period_date <= :end_date)
        """
    )
    revenue_df = pd.read_sql(
        revenue_sql, db.bind, params={"start_date": start_date, "end_date": end_date}
    )
    if revenue_df.empty:
        return revenue_df
    if customer_ids:
        revenue_df = revenue_df[revenue_df["customer_id"].isin(customer_ids)]
    if revenue_df.empty:
        return revenue_df
    revenue_df["revenue_net"] = revenue_df["revenue_net"].astype(float)
    revenue_df["customer_name"] = revenue_df["customer_name"].fillna(
        revenue_df["customer_id"].astype(str).map(lambda cid: f"Klient {cid}")
    )
    return revenue_df


@router.get("/waterfall-profitability")
def waterfall_profitability(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
    scope_customer_ids = _resolve_customer_ids(customer_id, customer_ids)
    labor_df = _labor_dataframe(db, start_date, end_date, scope_customer_ids)
    if labor_df.empty:
        raise HTTPException(
            status_code=404,
            detail="Brak danych ewidencji czasu do wygenerowania wykresu.",
        )

    revenue_df = _revenue_dataframe(db, start_date, end_date, scope_customer_ids)
    if revenue_df.empty:
        raise HTTPException(
            status_code=404,
            detail="Brak danych przychodowych crm_contracts do wygenerowania wykresu.",
        )

    customer_labor = labor_df
    customer_revenue = float(revenue_df["revenue_net"].sum())
    if customer_revenue == 0:
        raise HTTPException(
            status_code=404,
            detail="Brak danych przychodowych do wygenerowania wykresu.",
        )
    if scope_customer_ids is None:
        waterfall_name = "Wszyscy użytkownicy"
    elif len(scope_customer_ids) == 1:
        waterfall_name = f"Klient {scope_customer_ids[0]}"
    else:
        waterfall_name = f"{len(scope_customer_ids)} klientów"

    cost_by_department = (
        customer_labor.groupby("dzial", as_index=False)["labor_cost"]
        .sum()
        .sort_values("labor_cost", ascending=False)
    )
    max_departments = 8
    if len(cost_by_department) > max_departments:
        top_departments = cost_by_department.head(max_departments).copy()
        remaining_cost = float(
            cost_by_department.iloc[max_departments:]["labor_cost"].sum()
        )
        if remaining_cost > 0:
            top_departments = pd.concat(
                [
                    top_departments,
                    pd.DataFrame(
                        [{"dzial": "Pozostałe działy", "labor_cost": remaining_cost}]
                    ),
                ],
                ignore_index=True,
            )
        cost_by_department = top_departments

    max_label_len = 18
    cost_by_department["dzial_short"] = cost_by_department["dzial"].apply(
        lambda value: (
            value
            if len(str(value)) <= max_label_len
            else f"{str(value)[: max_label_len - 1]}…"
        )
    )

    total_cost = float(cost_by_department["labor_cost"].sum())
    margin = float(customer_revenue - total_cost)

    x_labels = (
        ["Przychód netto"]
        + cost_by_department["dzial_short"].tolist()
        + ["Marża brutto"]
    )
    y_values = (
        [float(customer_revenue)] + (-cost_by_department["labor_cost"]).tolist() + [0]
    )
    measures = ["absolute"] + ["relative"] * len(cost_by_department) + ["total"]
    full_labels = (
        ["Przychód netto"] + cost_by_department["dzial"].tolist() + ["Marża brutto"]
    )

    income_color = "#15803d"
    cost_color = "#b42318"
    margin_color = income_color if margin >= 0 else cost_color

    fig = go.Figure(
        go.Waterfall(
            name=waterfall_name,
            orientation="v",
            measure=measures,
            x=x_labels,
            y=y_values,
            customdata=full_labels,
            decreasing={"marker": {"color": cost_color}},
            increasing={"marker": {"color": income_color}},
            totals={"marker": {"color": margin_color}},
            connector={"line": {"color": "#7a7a7a", "width": 1}},
            hovertemplate="%{customdata}<br>%{y:,.2f} PLN<extra></extra>",
        )
    )
    fig.update_layout(
        template="plotly_white",
        yaxis_title="Kwota (PLN)",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        showlegend=False,
        margin=dict(l=30, r=20, t=80, b=90),
        xaxis=dict(tickangle=-25, automargin=True),
        yaxis=dict(automargin=True),
        annotations=[
            dict(
                x=1,
                y=1.07,
                xref="paper",
                yref="paper",
                showarrow=False,
                text=f"Przychód: {customer_revenue:,.2f} PLN | Koszt: {total_cost:,.2f} PLN | Marża: {margin:,.2f} PLN",
                font=dict(size=12, color=BRAND_COLORS["text"]),
            )
        ],
    )
    return Response(content=fig.to_json(), media_type="application/json")


def _stacked_utilization_figure(
    labor_df: pd.DataFrame,
    drill_user_id: int | None = None,
    sort_by: str = "hours_desc",
    utilization_page: int = 1,
) -> go.Figure:
    palette = px.colors.qualitative.Plotly

    if drill_user_id is None:
        utilization_df = labor_df.groupby(
            ["prac_id", "pracownik", "customer_id", "klient"], as_index=False
        )["hours"].sum()
        if utilization_df.empty:
            raise HTTPException(
                status_code=404,
                detail="Brak danych ewidencji czasu do wykresu wykorzystania.",
            )

        # --- budowanie metryk per pracownik ---
        worker_stats = utilization_df.groupby(
            ["prac_id", "pracownik"], as_index=False
        ).agg(
            hours=("hours", "sum"),
            client_count=("customer_id", "nunique"),
        )
        top_client_hours = (
            utilization_df.groupby(
                ["prac_id", "customer_id", "klient"], as_index=False
            )["hours"]
            .sum()
            .sort_values("hours", ascending=False)
            .drop_duplicates("prac_id")[["prac_id", "klient", "hours"]]
            .rename(columns={"klient": "top_client_label", "hours": "top_client_hours"})
        )
        worker_stats = worker_stats.merge(top_client_hours, on="prac_id", how="left")
        worker_stats["top_client_share"] = (
            worker_stats["top_client_hours"] / worker_stats["hours"]
        ).fillna(0.0)
        cost_per_worker = (
            labor_df.groupby("prac_id", as_index=False)["labor_cost"]
            .sum()
            .rename(columns={"labor_cost": "cost"})
        )
        worker_stats = worker_stats.merge(cost_per_worker, on="prac_id", how="left")
        dzial_per_worker = labor_df.sort_values(
            "hours", ascending=False
        ).drop_duplicates("prac_id")[["prac_id", "dzial"]]
        worker_stats = worker_stats.merge(dzial_per_worker, on="prac_id", how="left")
        worker_stats = worker_stats.fillna(
            {
                "cost": 0.0,
                "dzial": "",
                "top_client_hours": 0.0,
                "top_client_label": "Brak danych",
            }
        )

        _pl = str.maketrans("ąćęłńóśźżĄĆĘŁŃÓŚŹŻ", "acelnoszzACELNOSZZ")
        worker_stats["pracownik_sort"] = (
            worker_stats["pracownik"].str.translate(_pl).str.lower()
        )
        worker_stats["dzial_sort"] = (
            worker_stats["dzial"].str.translate(_pl).str.lower()
        )

        # --- sortowanie ---
        sort_map = {
            "hours_desc": (["hours"], [False]),
            "hours_asc": (["hours"], [True]),
            "name_asc": (["pracownik_sort"], [True]),
            "name_desc": (["pracownik_sort"], [False]),
            "clients_desc": (["client_count", "hours"], [False, False]),
            "clients_asc": (["client_count", "hours"], [True, True]),
            "cost_desc": (["cost"], [False]),
            "cost_asc": (["cost"], [True]),
            "dzial_name": (["dzial_sort", "pracownik_sort"], [True, True]),
        }
        cols, asc = sort_map.get(sort_by, sort_map["hours_desc"])
        sorted_workers = worker_stats.sort_values(cols, ascending=asc).reset_index(
            drop=True
        )

        page_size = 10
        total_workers = len(sorted_workers)
        total_pages = max(1, (total_workers + page_size - 1) // page_size)
        current_page = min(utilization_page, total_pages)
        page_start = (current_page - 1) * page_size
        page_workers = sorted_workers.iloc[page_start : page_start + page_size].copy()
        page_workers["worker_display"] = page_workers.apply(
            lambda r: f"{r['pracownik']} ({int(r['prac_id'])})", axis=1
        )

        worker_colors = [
            "#ff6a1a" if index % 2 == 0 else "#ff8a4c"
            for index in range(len(page_workers))
        ]
        page_workers["bar_color"] = worker_colors
        page_workers["top_client_label"] = page_workers["top_client_label"].fillna(
            "Brak danych"
        )
        page_workers["top_client_hours"] = page_workers["top_client_hours"].fillna(0.0)
        page_workers["top_client_share_pct"] = (
            page_workers["top_client_share"] * 100.0
        ).fillna(0.0)
        page_workers["hours_per_client"] = page_workers.apply(
            lambda row: (
                row["hours"] / row["client_count"] if row["client_count"] else 0.0
            ),
            axis=1,
        )

        fig = go.Figure()
        fig.add_trace(
            go.Bar(
                orientation="h",
                x=page_workers["hours"].tolist(),
                y=page_workers["worker_display"].tolist(),
                text=page_workers["hours"],
                texttemplate="%{text:.2f} h",
                textposition="outside",
                cliponaxis=False,
                marker_color=page_workers["bar_color"].tolist(),
                customdata=page_workers[
                    [
                        "prac_id",
                        "pracownik",
                        "hours",
                        "client_count",
                        "top_client_label",
                        "top_client_hours",
                        "top_client_share_pct",
                        "cost",
                        "dzial",
                    ]
                ].values.tolist(),
                hovertemplate=(
                    "<b>%{customdata[1]}</b><br>"
                    "ID pracownika: %{customdata[0]}<br>"
                    "Suma godzin: %{customdata[2]:.2f} h<br>"
                    "Liczba klientów: %{customdata[3]}<br>"
                    "Największy klient: %{customdata[4]} (%{customdata[5]:.2f} h, %{customdata[6]:.1f}%)<br>"
                    "Koszt pracy: %{customdata[7]:,.2f} PLN<br>"
                    "Dział: %{customdata[8]}<extra></extra>"
                ),
                name="Pracownik",
                showlegend=False,
            )
        )

        y_labels = page_workers["worker_display"].tolist()
        y_axis_order = list(reversed(y_labels))
        id_field = "prac_id"
        page_end = min(page_start + page_size, total_workers)
        subtitle = f""
        x_axis_title = "Godziny"
        y_axis_title = "Pracownik"
    else:
        detail_df = labor_df[labor_df["prac_id"] == drill_user_id].copy()
        if detail_df.empty:
            raise HTTPException(
                status_code=404,
                detail="Nie znaleziono danych dla wybranego pracownika.",
            )

        detail_df["service_label"] = detail_df["czynnosc_nazwa"].fillna(
            detail_df["rodzaj_czynnosci_nazwa"]
        )
        detail_df["service_label"] = detail_df["service_label"].fillna(
            detail_df["czynnosc_id"].astype(str)
        )

        top_services = (
            detail_df.groupby(["czynnosc_id", "service_label"], as_index=False)["hours"]
            .sum()
            .sort_values("hours", ascending=False)
            .head(12)
        )
        top_service_ids = top_services["czynnosc_id"].tolist()
        detail_df = detail_df[detail_df["czynnosc_id"].isin(top_service_ids)].copy()

        detail_df["segment_label"] = detail_df["klient"]

        detail_df["service_display"] = detail_df["service_label"].astype(str)

        stacked_df = detail_df.groupby(
            ["czynnosc_id", "service_display", "segment_label"], as_index=False
        )["hours"].sum()
        y_labels = top_services["service_label"].tolist()
        id_field = "czynnosc_id"
        subtitle = "Szczegół usług dla wybranego pracownika, bez podziału na oddziały."
        x_axis_title = "Godziny"
        y_axis_title = "Usługa"

        display_field = "service_display"
        segment_labels = list(dict.fromkeys(stacked_df["segment_label"].tolist()))
        fig = go.Figure()
        for index, segment_label in enumerate(segment_labels):
            segment_df = stacked_df[stacked_df["segment_label"] == segment_label].copy()
            x_lookup = segment_df.set_index(display_field)["hours"].to_dict()
            id_lookup = (
                segment_df.drop_duplicates(subset=[display_field])
                .set_index(display_field)[id_field]
                .to_dict()
            )
            customdata = [
                [id_lookup.get(label), label, segment_label] for label in y_labels
            ]
            fig.add_trace(
                go.Bar(
                    orientation="h",
                    x=[float(x_lookup.get(label, 0.0)) for label in y_labels],
                    y=y_labels,
                    name=str(segment_label),
                    marker_color=palette[index % len(palette)],
                    customdata=customdata,
                    hovertemplate="<b>%{y}</b><br>Klient: %{customdata[2]}<br>Godziny: %{x:.2f} h<extra></extra>",
                )
            )

    height = max(420, 32 * len(y_labels) + 140)

    fig.update_layout(
        template="plotly_white",
        barmode="stack",
        legend_title_text="Klient",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        height=height,
        margin=dict(l=50, r=30, t=30, b=80),
        xaxis=dict(
            title=dict(text=x_axis_title, standoff=20),
            automargin=True,
            ticklabelstandoff=8,
        ),
        yaxis=dict(
            title=dict(text=y_axis_title, standoff=20),
            automargin=True,
            ticklabelstandoff=8,
            categoryorder="array",
            categoryarray=y_axis_order
            if drill_user_id is None
            else list(reversed(y_labels)),
        ),
        bargap=0.18,
        annotations=[
            dict(
                x=0,
                y=1.08,
                xref="paper",
                yref="paper",
                showarrow=False,
                align="left",
                text=subtitle,
                font=dict(size=12, color=BRAND_COLORS["text"]),
            )
        ],
    )
    if drill_user_id is None:
        max_hours = (
            float(page_workers["hours"].max()) if not page_workers.empty else 0.0
        )
        fig.update_layout(
            margin=dict(l=50, r=50, t=30, b=80),
            xaxis_range=[0, max_hours * 1.10],
            meta={
                "page_size": page_size,
                "current_page": current_page,
                "total_pages": total_pages,
                "total_workers": total_workers,
            },
        )
    return fig


@router.get("/stacked-utilization")
def stacked_utilization(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    branch: str | None = Query(default=None),
    drill_user_id: int | None = Query(default=None),
    sort_by: str = Query(default="hours_desc"),
    utilization_page: int = Query(default=1, ge=1),
    db: Session = Depends(get_db),
) -> Response:
    labor_df = _labor_dataframe(
        db,
        start_date,
        end_date,
        _resolve_customer_ids(customer_id, customer_ids),
        branch,
    )
    if labor_df.empty:
        raise HTTPException(
            status_code=404,
            detail="Brak danych ewidencji czasu do wykresu wykorzystania.",
        )

    fig = _stacked_utilization_figure(
        labor_df, drill_user_id, sort_by, utilization_page
    )
    return Response(content=fig.to_json(), media_type="application/json")


@router.get("/stacked-utilization-branches")
def stacked_utilization_branches(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> JSONResponse:
    labor_df = _labor_dataframe(
        db, start_date, end_date, _resolve_customer_ids(customer_id, customer_ids)
    )
    branches = []
    if not labor_df.empty:
        branches = [
            branch
            for branch in sorted(
                labor_df["dzial"].dropna().astype(str).unique().tolist()
            )
            if branch.strip()
        ]
    return JSONResponse({"branches": branches})


@router.get("/inflation-simulation")
def inflation_simulation(
    inflation_rate: float = Query(default=0.005, ge=0, le=0.2),
    months: int = Query(default=12, ge=3, le=36),
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
    scope_customer_ids = _resolve_customer_ids(customer_id, customer_ids)
    labor_df = _labor_dataframe(db, start_date, end_date, scope_customer_ids)
    revenue_df = _revenue_dataframe(db, start_date, end_date, scope_customer_ids)
    if labor_df.empty or revenue_df.empty:
        raise HTTPException(
            status_code=404, detail="Brak danych do symulacji inflacyjnej."
        )

    monthly_cost = float(labor_df["labor_cost"].sum())
    monthly_revenue = float(revenue_df["revenue_net"].sum())
    if monthly_revenue == 0:
        raise HTTPException(
            status_code=404, detail="Brak przychodu netto do symulacji inflacyjnej."
        )

    timeline = pd.date_range(
        start=pd.Timestamp.today().to_period("M").to_timestamp(),
        periods=months,
        freq="MS",
    )
    revenue_line = [monthly_revenue for _ in range(months)]
    cost_line = [monthly_cost * ((1 + inflation_rate) ** idx) for idx in range(months)]
    margin_line = [revenue_line[idx] - cost_line[idx] for idx in range(months)]

    fig = make_subplots(specs=[[{"secondary_y": True}]])
    fig.add_trace(
        go.Scatter(
            x=timeline,
            y=revenue_line,
            mode="lines+markers",
            name="Przychód (stała cena)",
            line=dict(color=BRAND_COLORS["accent"], width=3),
            hovertemplate="Miesiąc: %{x|%Y-%m}<br>Przychód: %{y:,.2f} PLN<extra></extra>",
        ),
        secondary_y=False,
    )
    fig.add_trace(
        go.Scatter(
            x=timeline,
            y=cost_line,
            mode="lines+markers",
            name="Koszt (inflacja m/m)",
            line=dict(color=BRAND_COLORS["blue_dark"], width=3),
            hovertemplate="Miesiąc: %{x|%Y-%m}<br>Koszt: %{y:,.2f} PLN<extra></extra>",
        ),
        secondary_y=True,
    )
    fig.add_trace(
        go.Scatter(
            x=timeline,
            y=margin_line,
            mode="lines",
            name="Marża",
            line=dict(color=BRAND_COLORS["nav_light"], dash="dot", width=2),
            hovertemplate="Miesiąc: %{x|%Y-%m}<br>Marża: %{y:,.2f} PLN<extra></extra>",
        ),
        secondary_y=False,
    )

    fig.update_layout(
        template="plotly_white",
        title=f"Stała cena vs rosnący koszt ({inflation_rate * 100:.2f}% m/m)",
        xaxis=dict(
            title="Miesiąc",
            rangeslider=dict(visible=True),
            type="date",
        ),
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
        margin=dict(l=40, r=20, t=80, b=40),
    )
    fig.update_yaxes(title_text="Przychód / Marża (PLN)", secondary_y=False)
    fig.update_yaxes(title_text="Koszt (PLN)", secondary_y=True)
    return Response(content=fig.to_json(), media_type="application/json")


def _client_financials(
    db: Session,
    start_date: date | None = None,
    end_date: date | None = None,
    customer_ids: list[int] | None = None,
) -> pd.DataFrame:
    labor_df = _labor_dataframe(db, start_date, end_date, customer_ids)
    revenue_df = _revenue_dataframe(db, start_date, end_date, customer_ids)
    if labor_df.empty or revenue_df.empty:
        return pd.DataFrame()

    costs = (
        labor_df.groupby("customer_id", as_index=False)["labor_cost"]
        .sum()
        .rename(columns={"labor_cost": "total_cost"})
    )
    revenue = (
        revenue_df.groupby("customer_id", as_index=False)
        .agg(revenue_net=("revenue_net", "sum"), revenue_gross=("revenue_gross", "sum"))
        .fillna(0.0)
    )
    merged = costs.merge(revenue, on="customer_id", how="outer").fillna(0.0)
    merged["margin_amount"] = merged["revenue_net"] - merged["total_cost"]
    merged["margin_pct"] = merged.apply(
        lambda row: (
            (row["margin_amount"] / row["revenue_net"] * 100.0)
            if row["revenue_net"] > 0
            else 0.0
        ),
        axis=1,
    )
    merged["planned_margin_pct"] = merged.apply(
        lambda row: (
            ((row["revenue_gross"] - row["total_cost"]) / row["revenue_gross"] * 100.0)
            if row["revenue_gross"] > 0
            else 0.0
        ),
        axis=1,
    )
    merged["customer_id"] = merged["customer_id"].astype(int)
    name_rows = pd.read_sql(text("SELECT id, name FROM customer"), db.bind)
    name_rows = name_rows.rename(columns={"id": "customer_id"})
    name_rows["customer_id"] = name_rows["customer_id"].astype(int)
    merged = merged.merge(name_rows, on="customer_id", how="left")
    merged["customer_name"] = merged["name"].fillna(
        "Klient " + merged["customer_id"].astype(str)
    )
    merged = merged.drop(columns=["name"])
    merged["client_label"] = merged["customer_name"]
    return merged


@router.get("/stacked-revenue-cost-top10")
def stacked_revenue_cost_top10(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    top_n: int = Query(default=10, ge=3, le=100),
    sort_by: str = Query(default="profit_desc"),
    db: Session = Depends(get_db),
) -> Response:
    merged = _client_financials(
        db, start_date, end_date, _resolve_customer_ids(customer_id, customer_ids)
    )
    if merged.empty:
        raise HTTPException(
            status_code=404, detail="Brak danych do wykresu przychodów i kosztów."
        )

    merged = merged.copy()
    merged["profit"] = merged["revenue_net"] - merged["total_cost"]
    sort_map = {
        "profit_desc": ("profit", False),
        "profit_asc": ("profit", True),
    }
    sort_col, sort_asc = sort_map.get(sort_by, ("profit", False))
    top10 = merged.sort_values(sort_col, ascending=sort_asc).head(top_n)

    x_labels = top10["customer_id"].astype(int).astype(str)
    full_names = [
        f"{n} (ID {int(c)})"
        for n, c in zip(top10["customer_name"], top10["customer_id"])
    ]
    profits = top10["profit"].tolist()
    profit_y = [v if v >= 0 else None for v in profits]
    loss_y = [v if v < 0 else None for v in profits]
    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            x=x_labels,
            y=profit_y,
            name="Zysk",
            marker_color=BRAND_COLORS["blue_dark"],
            customdata=full_names,
            hovertemplate="<b>%{customdata}</b><br>Różnica: %{y:,.2f} PLN<extra></extra>",
        )
    )
    fig.add_trace(
        go.Bar(
            x=x_labels,
            y=loss_y,
            name="Strata",
            marker_color=BRAND_COLORS["accent"],
            customdata=full_names,
            hovertemplate="<b>%{customdata}</b><br>Różnica: %{y:,.2f} PLN<extra></extra>",
        )
    )
    fig.update_layout(
        template="plotly_white",
        barmode="relative",
        showlegend=True,
        xaxis=dict(
            title=dict(text="ID klienta", standoff=20),
            automargin=True,
            ticklabelstandoff=8,
        ),
        yaxis=dict(
            title=dict(text="Różnica przychód − koszt (PLN)", standoff=20),
            automargin=True,
            ticklabelstandoff=8,
        ),
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        legend=dict(orientation="h", yanchor="bottom", y=1.12, xanchor="left", x=0),
        margin=dict(l=60, r=20, t=0, b=40),
        height=420,
    )
    return Response(content=fig.to_json(), media_type="application/json")


@router.get("/margin-variance")
def margin_variance(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    top_n: int = Query(default=12, ge=3, le=100),
    sort_by: str = Query(default="revenue_desc"),
    db: Session = Depends(get_db),
) -> Response:
    merged = _client_financials(
        db, start_date, end_date, _resolve_customer_ids(customer_id, customer_ids)
    )
    if merged.empty:
        raise HTTPException(
            status_code=404, detail="Brak danych do analizy odchyleń marży."
        )

    merged = merged.copy()
    merged["margin_variance"] = merged["planned_margin_pct"] - merged["margin_pct"]
    sort_map = {
        "revenue_desc": ("revenue_net", False),
        "margin_desc": ("margin_pct", False),
        "margin_asc": ("margin_pct", True),
        "variance_desc": ("margin_variance", False),
    }
    sort_col, sort_asc = sort_map.get(sort_by, ("revenue_net", False))
    top = merged.sort_values(sort_col, ascending=sort_asc).head(top_n)

    x_labels = [str(int(c)) for c in top["customer_id"]]
    customdata = [
        [f"{n} (ID {int(c)})", float(r)]
        for n, c, r in zip(top["customer_name"], top["customer_id"], top["revenue_net"])
    ]
    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            x=x_labels,
            y=top["planned_margin_pct"],
            name="Marża planowana (brutto)",
            marker_color=BRAND_COLORS["nav_light"],
            customdata=customdata,
            hovertemplate="<b>%{customdata[0]}</b><br>Plan: %{y:.2f}%<br>Przychód netto: %{customdata[1]:,.0f} PLN<extra></extra>",
        )
    )
    fig.add_trace(
        go.Bar(
            x=x_labels,
            y=top["margin_pct"],
            name="Marża rzeczywista (po rabatach)",
            marker_color=BRAND_COLORS["accent"],
            customdata=customdata,
            hovertemplate="<b>%{customdata[0]}</b><br>Rzeczywista: %{y:.2f}%<br>Przychód netto: %{customdata[1]:,.0f} PLN<extra></extra>",
        )
    )
    fig.update_layout(
        template="plotly_white",
        barmode="group",
        xaxis=dict(
            title=dict(text="ID klienta", standoff=20),
            automargin=True,
            ticklabelstandoff=8,
        ),
        yaxis=dict(
            title=dict(text="Marża (%)", standoff=20),
            automargin=True,
            ticklabelstandoff=8,
        ),
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        legend=dict(orientation="h", yanchor="bottom", y=1.12, xanchor="left", x=0),
        margin=dict(l=60, r=20, t=0, b=40),
        height=420,
    )
    return Response(content=fig.to_json(), media_type="application/json")


@router.get("/dashboard-operational")
def dashboard_operational(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    margin_threshold: float = Query(default=20.0, ge=0, le=100),
    db: Session = Depends(get_db),
) -> Response:
    scope_ids = _resolve_customer_ids(customer_id, customer_ids)
    labor_df = _labor_dataframe(db, start_date, end_date, scope_ids)
    if labor_df.empty:
        raise HTTPException(
            status_code=404, detail="Brak danych do dashboardu operacyjnego."
        )

    service_name = labor_df["rodzaj_czynnosci_nazwa"].fillna("")
    activity_name = labor_df["czynnosc_nazwa"].fillna("")
    activity_id = labor_df["czynnosc_id"].astype(str).fillna("")
    non_billable_mask = (
        service_name.str.contains(r"admin|administrac", case=False, regex=True)
        | activity_name.str.contains(r"admin|administrac", case=False, regex=True)
        | activity_id.eq("2")
    )
    billable_mask = ~non_billable_mask
    billable_hours = float(labor_df.loc[billable_mask, "hours"].sum())
    non_billable_hours = float(labor_df.loc[non_billable_mask, "hours"].sum())
    total_hours = max(float(labor_df["hours"].sum()), 1.0)
    backlog_hours = max(0.0, (non_billable_hours * 0.35))

    # KPI finansowe (przychód vs koszt) per klient
    financials = _client_financials(db, start_date, end_date, scope_ids)
    if financials.empty:
        cost_to_revenue_pct = 0.0
        clients_meeting_pct = 0.0
    else:
        total_revenue = float(financials["revenue_net"].sum())
        total_cost_fin = float(financials["total_cost"].sum())
        cost_to_revenue_pct = (
            (total_cost_fin / total_revenue * 100.0) if total_revenue > 0 else 0.0
        )
        clients_total = len(financials)
        clients_meeting = int((financials["margin_pct"] >= margin_threshold).sum())
        clients_meeting_pct = (
            (clients_meeting / clients_total * 100.0) if clients_total > 0 else 0.0
        )

    discount_df = _revenue_dataframe(db, start_date, end_date, scope_ids)
    avg_discount_pct = (
        float(discount_df["discount_pct"].astype(float).mean())
        if not discount_df.empty
        else 0.0
    )

    # Featured KPI (klienci z marżą) na górze pełną szerokością, pod nim 2 mniejsze gauge obok siebie
    left_fig = make_subplots(
        rows=2,
        cols=2,
        specs=[
            [{"type": "indicator", "colspan": 2}, None],
            [{"type": "indicator"}, {"type": "indicator"}],
        ],
        row_heights=[0.54, 0.46],
        vertical_spacing=0.22,
        horizontal_spacing=0.10,
    )
    left_fig.add_trace(
        go.Indicator(
            mode="gauge+number",
            value=clients_meeting_pct,
            number={"suffix": "%", "font": {"size": 30}},
            title={
                "text": f"Klienci z marżą ≥ {margin_threshold:.0f}%",
                "font": {"size": 14},
            },
            gauge={
                "axis": {"range": [0, 100]},
                "bar": {"color": BRAND_COLORS["blue_dark"]},
            },
        ),
        row=1,
        col=1,
    )
    left_fig.add_trace(
        go.Indicator(
            mode="gauge+number",
            value=cost_to_revenue_pct,
            number={"suffix": "%", "font": {"size": 30}},
            title={"text": "Koszt / Przychód (%)", "font": {"size": 14}},
            gauge={
                "axis": {"range": [0, 100]},
                "bar": {"color": BRAND_COLORS["accent"]},
            },
        ),
        row=2,
        col=1,
    )
    left_fig.add_trace(
        go.Indicator(
            mode="gauge+number",
            value=avg_discount_pct,
            number={"suffix": "%", "font": {"size": 30}},
            title={"text": "Średni rabat (%)", "font": {"size": 14}},
            gauge={
                "axis": {"range": [0, 100]},
                "bar": {"color": BRAND_COLORS["nav_light"]},
            },
        ),
        row=2,
        col=2,
    )
    left_fig.update_layout(
        template="plotly_white",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        margin=dict(l=20, r=20, t=55, b=15),
        height=460,
    )

    right_fig = go.Figure(
        go.Pie(
            labels=["Billable", "Non-billable", "Backlog"],
            values=[billable_hours, non_billable_hours, backlog_hours],
            hole=0.55,
            sort=False,
            showlegend=True,
            marker={
                "colors": [
                    BRAND_COLORS["accent"],
                    BRAND_COLORS["blue"],
                    BRAND_COLORS["nav_light"],
                ]
            },
            textinfo="label+percent",
            textposition="outside",
            insidetextorientation="radial",
            automargin=True,
        )
    )
    right_fig.update_layout(
        template="plotly_white",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        legend=dict(orientation="h", yanchor="bottom", y=1.04, xanchor="center", x=0.5),
        margin=dict(l=20, r=20, t=55, b=20),
        height=420,
    )
    return JSONResponse(
        content={"left": left_fig.to_plotly_json(), "right": right_fig.to_plotly_json()}
    )


@router.get("/dashboard-manager")
def dashboard_manager(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
    scope_customer_ids = _resolve_customer_ids(customer_id, customer_ids)
    labor_df = _labor_dataframe(db, start_date, end_date, scope_customer_ids)
    revenue_df = _revenue_dataframe(db, start_date, end_date, scope_customer_ids)
    if labor_df.empty or revenue_df.empty:
        raise HTTPException(
            status_code=404, detail="Brak danych do dashboardu managerskiego."
        )

    labor_df["month"] = (
        pd.to_datetime(labor_df["data"]).dt.to_period("M").dt.to_timestamp()
    )
    revenue_df["month"] = (
        pd.to_datetime(revenue_df["period_date"]).dt.to_period("M").dt.to_timestamp()
    )
    monthly_cost = (
        labor_df.groupby("month", as_index=False)["labor_cost"]
        .sum()
        .rename(columns={"labor_cost": "cost"})
    )
    monthly_revenue = revenue_df.groupby("month", as_index=False)["revenue_net"].sum()
    merged_month = (
        monthly_revenue.merge(monthly_cost, on="month", how="outer")
        .fillna(0.0)
        .sort_values("month")
    )
    merged_month["margin_amount"] = merged_month["revenue_net"] - merged_month["cost"]
    merged_month["margin_pct"] = merged_month.apply(
        lambda row: (
            ((row["revenue_net"] - row["cost"]) / row["revenue_net"] * 100.0)
            if row["revenue_net"] > 0
            else 0.0
        ),
        axis=1,
    )

    top_customer_per_month = (
        revenue_df.groupby(["month", "customer_name"], as_index=False)["revenue_net"]
        .sum()
        .sort_values(["month", "revenue_net"], ascending=[True, False])
        .drop_duplicates("month", keep="first")
        .rename(
            columns={
                "customer_name": "top_customer",
                "revenue_net": "top_customer_revenue",
            }
        )
    )
    top_dzial_per_month = (
        labor_df.groupby(["month", "dzial"], as_index=False)["labor_cost"]
        .sum()
        .sort_values(["month", "labor_cost"], ascending=[True, False])
        .drop_duplicates("month", keep="first")
        .rename(columns={"dzial": "top_dzial", "labor_cost": "top_dzial_cost"})
    )
    merged_month = merged_month.merge(top_customer_per_month, on="month", how="left")
    merged_month = merged_month.merge(top_dzial_per_month, on="month", how="left")
    merged_month["top_customer"] = merged_month["top_customer"].fillna("—")
    merged_month["top_dzial"] = merged_month["top_dzial"].fillna("—")
    merged_month["top_customer_revenue"] = merged_month["top_customer_revenue"].fillna(
        0.0
    )
    merged_month["top_dzial_cost"] = merged_month["top_dzial_cost"].fillna(0.0)

    pl_months = [
        "Styczeń",
        "Luty",
        "Marzec",
        "Kwiecień",
        "Maj",
        "Czerwiec",
        "Lipiec",
        "Sierpień",
        "Wrzesień",
        "Październik",
        "Listopad",
        "Grudzień",
    ]
    pl_months_short = [
        "Sty",
        "Lut",
        "Mar",
        "Kwi",
        "Maj",
        "Cze",
        "Lip",
        "Sie",
        "Wrz",
        "Paź",
        "Lis",
        "Gru",
    ]
    merged_month["month_label"] = merged_month["month"].apply(
        lambda d: f"{pl_months[d.month - 1]} {d.year}"
    )
    merged_month["month_label_short"] = merged_month["month"].apply(
        lambda d: f"{pl_months_short[d.month - 1]} {str(d.year)[-2:]}"
    )

    total_months = len(merged_month)
    last_idx = total_months - 1
    # Liniowe rozłożenie ticków z zakotwiczeniem na obu końcach.
    # Adaptacyjna liczba ticków — minimum 2 miesiące odstępu, max ~8 etykiet.
    target_ticks = max(2, min(8, (total_months + 1) // 2))
    if total_months <= target_ticks:
        tick_indices = list(range(total_months))
    else:
        tick_indices = sorted(
            {round(i * last_idx / (target_ticks - 1)) for i in range(target_ticks)}
        )
    tick_subset = merged_month.iloc[tick_indices]

    team_stats = (
        labor_df.groupby("dzial", as_index=False)
        .agg(
            team_size=("prac_id", "nunique"),
            total_cost=("labor_cost", "sum"),
            hours=("hours", "sum"),
        )
        .fillna(0.0)
    )
    revenue_per_customer = revenue_df.groupby("customer_id", as_index=False)[
        "revenue_net"
    ].sum()
    revenue_by_dzial = (
        labor_df[["dzial", "customer_id"]]
        .drop_duplicates()
        .merge(
            revenue_per_customer,
            on="customer_id",
            how="left",
        )
    )
    revenue_team = (
        revenue_by_dzial.groupby("dzial", as_index=False)["revenue_net"]
        .sum()
        .fillna(0.0)
    )
    team_stats = team_stats.merge(revenue_team, on="dzial", how="left").fillna(0.0)
    team_stats["margin_pct"] = team_stats.apply(
        lambda row: (
            ((row["revenue_net"] - row["total_cost"]) / row["revenue_net"] * 100.0)
            if row["revenue_net"] > 0
            else 0.0
        ),
        axis=1,
    )

    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=merged_month["month"],
            y=merged_month["margin_pct"],
            mode="lines+markers",
            name="Trend marży (%)",
            line=dict(color=BRAND_COLORS["accent"], width=3),
            xaxis="x1",
            yaxis="y1",
            customdata=merged_month[
                [
                    "revenue_net",
                    "cost",
                    "margin_amount",
                    "top_customer",
                    "top_customer_revenue",
                    "top_dzial",
                    "top_dzial_cost",
                    "month_label",
                ]
            ].values,
            hovertemplate=(
                "<b>%{customdata[7]}</b><br>"
                "<b>Marża:</b> %{y:.2f}%<br>"
                " <br>"
                "Przychód netto: %{customdata[0]:,.2f} PLN<br>"
                "Koszt: %{customdata[1]:,.2f} PLN<br>"
                "Kwota marży: %{customdata[2]:,.2f} PLN<br>"
                " <br>"
                "Top klient: %{customdata[3]} (%{customdata[4]:,.0f} PLN)<br>"
                "Top dział kosztowy: %{customdata[5]} (%{customdata[6]:,.0f} PLN)"
                "<extra></extra>"
            ),
        )
    )
    fig.add_trace(
        go.Scatter(
            x=team_stats["team_size"],
            y=team_stats["margin_pct"],
            mode="markers",
            name="Zespół vs marża",
            marker=dict(
                size=14,
                color="rgba(47, 125, 202, 0.22)",
                line=dict(color=BRAND_COLORS["blue_dark"], width=2.2),
            ),
            customdata=team_stats[
                ["dzial", "team_size", "total_cost", "revenue_net", "margin_pct"]
            ].values,
            xaxis="x2",
            yaxis="y2",
            hovertemplate=(
                "Dział: %{customdata[0]}<br>"
                "Liczebność zespołu: %{customdata[1]}<br>"
                "Koszt: %{customdata[2]:,.2f} PLN<br>"
                "Przychód: %{customdata[3]:,.2f} PLN<br>"
                "Marża: %{customdata[4]:.2f}%<extra></extra>"
            ),
        )
    )
    fig.update_layout(
        template="plotly_white",
        title="Dashboard managerski: trend marży i zależność z wielkością zespołu",
        grid={"rows": 1, "columns": 2, "pattern": "independent"},
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        margin=dict(l=60, r=20, t=80, b=55),
        xaxis=dict(
            title=dict(text="Miesiąc", standoff=20),
            ticklabelstandoff=8,
            automargin=True,
            tickmode="array",
            tickvals=tick_subset["month"].tolist(),
            ticktext=tick_subset["month_label_short"].tolist(),
            tickangle=0,
        ),
        yaxis=dict(
            title=dict(text="Marża (%)", standoff=20),
            ticklabelstandoff=8,
            automargin=True,
        ),
        xaxis2=dict(
            title=dict(text="Wielkość zespołu", standoff=20),
            ticklabelstandoff=8,
            automargin=True,
        ),
        yaxis2=dict(
            title=dict(text="Marża (%)", standoff=20),
            ticklabelstandoff=8,
            automargin=True,
        ),
    )
    return Response(content=fig.to_json(), media_type="application/json")


@router.get("/dashboard-executive")
def dashboard_executive(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    heatmap_mode: str = Query(default="departments"),
    heatmap_page: int = Query(default=1, ge=1),
    db: Session = Depends(get_db),
) -> Response:
    scope_customer_ids = _resolve_customer_ids(customer_id, customer_ids)
    labor_df = _labor_dataframe(db, start_date, end_date, scope_customer_ids)
    revenue_df = _revenue_dataframe(db, start_date, end_date, scope_customer_ids)
    if labor_df.empty or revenue_df.empty:
        raise HTTPException(
            status_code=404, detail="Brak danych do dashboardu zarządczego."
        )

    labor_df = labor_df.copy()
    revenue_df = revenue_df.copy()
    labor_df["service_label"] = (
        labor_df["rodzaj_czynnosci_nazwa"]
        .fillna(labor_df["rodzaj_czynnosci_id"])
        .astype(str)
    )

    labor_df["month"] = (
        pd.to_datetime(labor_df["data"]).dt.to_period("M").dt.to_timestamp()
    )
    revenue_df["month"] = (
        pd.to_datetime(revenue_df["period_date"]).dt.to_period("M").dt.to_timestamp()
    )

    page_size = 25
    current_page = 1
    total_pages = 1
    total_items = 0

    if heatmap_mode == "departments":
        labor_monthly = labor_df.groupby(["dzial", "month"], as_index=False)[
            "labor_cost"
        ].sum()
        revenue_monthly = revenue_df.groupby("month", as_index=False)[
            "revenue_net"
        ].sum()
        total_cost_monthly = (
            labor_monthly.groupby("month", as_index=False)["labor_cost"]
            .sum()
            .rename(columns={"labor_cost": "total_cost"})
        )
        labor_monthly = labor_monthly.merge(total_cost_monthly, on="month", how="left")
        labor_monthly = labor_monthly.merge(
            revenue_monthly, on="month", how="left"
        ).fillna(0.0)
        labor_monthly["revenue_net"] = (
            labor_monthly["revenue_net"]
            * labor_monthly["labor_cost"]
            / labor_monthly["total_cost"].replace(0, pd.NA)
        ).fillna(0.0)
        labor_monthly["profit"] = (
            labor_monthly["revenue_net"] - labor_monthly["labor_cost"]
        )

        all_months = sorted(labor_monthly["month"].unique())
        all_rows = sorted(labor_monthly["dzial"].unique())
        total_items = len(all_rows)
        page_size = 10
        total_pages = max(1, (total_items + page_size - 1) // page_size)
        current_page = min(heatmap_page, total_pages)
        page_start = (current_page - 1) * page_size
        page_rows = all_rows[page_start : page_start + page_size]
        full_index = pd.MultiIndex.from_product(
            [page_rows, all_months], names=["dzial", "month"]
        )
        labor_monthly = (
            labor_monthly.set_index(["dzial", "month"])
            .reindex(full_index)
            .reset_index()
        )

        # has_data: NaN po reindex = brak danych (PRZED fillna)
        has_data_pivot = labor_monthly.pivot(
            index="dzial", columns="month", values="profit"
        ).notna()
        labor_monthly["profit"] = labor_monthly["profit"].fillna(0.0)
        pivot = labor_monthly.pivot(index="dzial", columns="month", values="profit")
        y_labels = [str(r) for r in pivot.index]
        y_title = "Dział"
    else:
        labor_monthly = labor_df.groupby(["customer_id", "month"], as_index=False)[
            "labor_cost"
        ].sum()
        revenue_monthly = revenue_df.groupby(["customer_id", "month"], as_index=False)[
            "revenue_net"
        ].sum()

        all_months = sorted(
            set(labor_monthly["month"].tolist() + revenue_monthly["month"].tolist())
        )
        all_customers = sorted(
            set(
                labor_monthly["customer_id"].tolist()
                + revenue_monthly["customer_id"].tolist()
            )
        )
        total_items = len(all_customers)
        page_size = 25
        total_pages = max(1, (total_items + page_size - 1) // page_size)
        current_page = min(heatmap_page, total_pages)
        page_start = (current_page - 1) * page_size
        page_customers = all_customers[page_start : page_start + page_size]

        full_index = pd.MultiIndex.from_product(
            [page_customers, all_months], names=["customer_id", "month"]
        )
        heatmap_df = (
            labor_monthly.set_index(["customer_id", "month"])
            .join(revenue_monthly.set_index(["customer_id", "month"]), how="outer")
            .reindex(full_index)
        )
        # has_data: True gdzie przynajmniej jedna kolumna nie jest NaN (PRZED fillna)
        has_data_pivot = (
            heatmap_df.notna().any(axis=1).unstack(level="month").fillna(False)
        )
        heatmap_df = heatmap_df.fillna(0.0).reset_index()
        heatmap_df["profit"] = heatmap_df["revenue_net"] - heatmap_df["labor_cost"]
        pivot = heatmap_df.pivot(index="customer_id", columns="month", values="profit")
        y_labels = [f"Klient {idx}" for idx in pivot.index]
        y_title = "Klient"

    # Wyrównaj has_data_pivot do pivot (gwarantuje ten sam porządek wierszy i kolumn)
    has_data_arr = (
        has_data_pivot.reindex(index=pivot.index, columns=pivot.columns)
        .fillna(False)
        .values
    )
    profit_values_raw = pivot.values.astype(float)

    real_values = profit_values_raw[has_data_arr]
    max_abs_profit = max(
        float(abs(real_values).max()) if real_values.size > 0 else 1.0, 1.0
    )

    # Sentinel poniżej zmin — komórki bez danych dostaną tę wartość.
    # Colorscale rezerwuje dolne 20% skali (0.0–0.2) dla koloru szarego.
    # Reszta skali (0.2–1.0) pokrywa zakres [-max_abs_profit, +max_abs_profit].
    # Obliczenia: zmin_sentinel = -max_abs_profit * 1.5,
    #   grey_end_frac = 0.5/2.5 = 0.2, zero_frac = 1.5/2.5 = 0.6
    _SENTINEL = -max_abs_profit * 1.5
    _GREY_FRAC = 0.2
    _ZERO_FRAC = 0.6

    pl_months_short = [
        "Sty",
        "Lut",
        "Mar",
        "Kwi",
        "Maj",
        "Cze",
        "Lip",
        "Sie",
        "Wrz",
        "Paź",
        "Lis",
        "Gru",
    ]
    x_labels = [
        f"{pl_months_short[col.month - 1]} {str(col.year)[-2:]}"
        for col in pivot.columns
    ]

    _MAX_LABEL = 18  # skrócona etykieta osi Y; pełna nazwa jest w hoverze
    y_labels_full = y_labels

    def _truncate_unique(labels: list[str], max_len: int) -> list[str]:
        def _trunc(s: str, n: int) -> str:
            return s if len(s) <= n else s[: n - 1] + "…"

        result = [_trunc(lbl, max_len) for lbl in labels]
        # Grupy duplikatów — wydłużaj prefiks aż każdy będzie unikalny
        from collections import defaultdict

        groups: dict = defaultdict(list)
        for i, s in enumerate(result):
            groups[s].append(i)
        for indices in groups.values():
            if len(indices) == 1:
                continue
            full_group = [labels[i] for i in indices]
            cur_len = max_len
            while cur_len <= max(len(f) for f in full_group):
                cur_len += 1
                candidates = [_trunc(f, cur_len) for f in full_group]
                if len(set(candidates)) == len(full_group):
                    for idx, candidate in zip(indices, candidates):
                        result[idx] = candidate
                    break
        return result

    y_labels_short = _truncate_unique(y_labels_full, _MAX_LABEL)

    # z_values: realna wartość dla obecnych, brak koloru dla brakujących
    n_rows, n_cols = profit_values_raw.shape
    z_values = []
    z_missing = []
    hovertext_arr = []
    hovertext_missing = []
    for r in range(n_rows):
        z_row, zm_row, ht_row, ht_m_row = [], [], [], []
        for c in range(n_cols):
            full_name = y_labels_full[r]
            if has_data_arr[r, c]:
                val = float(profit_values_raw[r, c])
                z_row.append(val)
                zm_row.append(None)
                ht_row.append(
                    f"<b>{full_name}</b><br>Miesiąc: {x_labels[c]}<br>Wynik: {val:,.0f} PLN"
                )
                ht_m_row.append("")
            else:
                z_row.append(None)
                zm_row.append(1)
                ht_row.append("")
                ht_m_row.append(
                    f"<b>{full_name}</b><br>Miesiąc: {x_labels[c]}<br>Wynik: Brak danych"
                )
        z_values.append(z_row)
        z_missing.append(zm_row)
        hovertext_arr.append(ht_row)
        hovertext_missing.append(ht_m_row)

    heatmap = go.Heatmap(
        z=z_values,
        x=x_labels,
        y=y_labels_short,
        text=hovertext_arr,
        colorscale=[
            [0.0, "#b42318"],
            [0.5, "#fef3c7"],
            [1.0, "#15803d"],
        ],
        zmin=-max_abs_profit,
        zmax=max_abs_profit,
        zauto=False,
        showlegend=False,
        colorbar={
            "title": {
                "text": "Wynik (PLN)<br><span style='font-size:10px'>Szary = brak danych</span>"
            }
        },
        xgap=2,
        ygap=1,
        xaxis="x",
        yaxis="y",
        hovertemplate="%{text}<extra></extra>",
    )

    missing_heatmap = go.Heatmap(
        z=z_missing,
        x=x_labels,
        y=y_labels_short,
        text=hovertext_missing,
        colorscale=[[0.0, "#d1d5db"], [1.0, "#d1d5db"]],
        zmin=0,
        zmax=1,
        showscale=False,
        showlegend=False,
        xgap=2,
        ygap=1,
        xaxis="x",
        yaxis="y",
        hovertemplate="%{text}<extra></extra>",
    )

    service_costs = labor_df.groupby(
        ["customer_id", "dzial", "service_label"], as_index=False
    )["labor_cost"].sum()
    customer_revenue = revenue_df.groupby("customer_id", as_index=False)[
        "revenue_net"
    ].sum()
    service_costs = service_costs.merge(
        customer_revenue, on="customer_id", how="left"
    ).fillna({"revenue_net": 0.0})
    customer_labor_cost = service_costs.groupby("customer_id")["labor_cost"].transform(
        "sum"
    )
    service_costs["allocated_revenue"] = (
        service_costs["revenue_net"]
        * service_costs["labor_cost"]
        / customer_labor_cost.replace(0, pd.NA)
    )
    service_costs["allocated_revenue"] = service_costs["allocated_revenue"].fillna(0.0)
    service_costs["profit"] = (
        service_costs["allocated_revenue"] - service_costs["labor_cost"]
    )
    scatter_df = (
        service_costs.groupby(["dzial", "service_label"], as_index=False)
        .agg(
            revenue_net=("allocated_revenue", "sum"),
            labor_cost=("labor_cost", "sum"),
            profit=("profit", "sum"),
            customers=("customer_id", pd.Series.nunique),
        )
        .sort_values("profit", key=lambda col: col.abs(), ascending=False)
        .head(50)
        .copy()
    )
    scatter_df["bubble_size"] = scatter_df["profit"].abs().clip(lower=1.0)
    bubble_scale = max(float(scatter_df["bubble_size"].max()), 1.0)
    scatter = go.Scatter(
        x=scatter_df["labor_cost"].tolist(),
        y=scatter_df["revenue_net"].tolist(),
        mode="markers",
        customdata=scatter_df[
            ["dzial", "service_label", "profit", "customers"]
        ].values.tolist(),
        marker=dict(
            size=(scatter_df["bubble_size"] / bubble_scale * 42 + 10).tolist(),
            color=scatter_df["profit"].tolist(),
            colorscale=[
                [0.0, "#b42318"],
                [0.5, "#fef3c7"],
                [1.0, "#15803d"],
            ],
            cmin=float(scatter_df["profit"].min()) if not scatter_df.empty else -1.0,
            cmax=float(scatter_df["profit"].max()) if not scatter_df.empty else 1.0,
            showscale=True,
            colorbar=dict(title=dict(text="Zysk (PLN)"), outlinewidth=0),
            line=dict(color="rgba(34, 0, 75, 0.25)", width=1),
            opacity=0.82,
        ),
        hovertemplate=(
            "<b>%{customdata[1]}</b><br>"
            "Dział: %{customdata[0]}<br>"
            "Przychód: %{y:,.2f} PLN<br>"
            "Zysk: %{customdata[2]:,.2f} PLN<br>"
            "Koszty: %{x:,.2f} PLN<br>"
            "Liczba klientów: %{customdata[3]}<extra></extra>"
        ),
    )

    fig = go.Figure()
    fig.add_trace(heatmap)
    fig.add_trace(missing_heatmap)
    fig.add_trace(scatter)
    fig.update_layout(
        template="plotly_white",
        title="Dashboard zarządczy: heatmapa rentowności i scatter zysku wg usług",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        margin=dict(l=40, r=20, t=80, b=40),
        xaxis=dict(domain=[0.0, 0.48], title="Miesiąc"),
        yaxis=dict(
            domain=[0.0, 1.0],
            title=y_title,
            categoryorder="array",
            categoryarray=y_labels_short,
            ticklabelstandoff=14,
        ),
        meta={
            "heatmapMode": heatmap_mode,
            "currentPage": current_page,
            "totalPages": total_pages,
            "totalItems": total_items,
            "pageSize": page_size,
        },
    )
    return Response(content=fig.to_json(), media_type="application/json")


@router.get("/bullet-progress")
def bullet_progress(
    customer_id: int | None = Query(default=None),
    customer_ids: str | None = Query(default=None),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    top_n: int = Query(default=8, ge=3, le=50),
    db: Session = Depends(get_db),
) -> Response:
    labor_df = _labor_dataframe(
        db, start_date, end_date, _resolve_customer_ids(customer_id, customer_ids)
    )
    if labor_df.empty:
        raise HTTPException(status_code=404, detail="Brak danych do wykresu bullet.")

    contract_hours = (
        labor_df.groupby("customer_id", as_index=False)["hours"]
        .sum()
        .sort_values("hours", ascending=False)
        .head(top_n)
    )
    contract_hours["limit_hours"] = contract_hours["hours"] * 1.15

    fig = go.Figure()
    total = len(contract_hours)
    for idx, (_, row) in enumerate(contract_hours.iterrows()):
        band = 1.0 / total
        y0 = max(0.0, 1.0 - (idx + 1) * band + 0.01)
        y1 = min(1.0, 1.0 - idx * band - 0.01)
        fig.add_trace(
            go.Indicator(
                mode="number+gauge",
                value=float(row["hours"]),
                number={"suffix": "h"},
                title={"text": f"Klient {int(row['customer_id'])}"},
                gauge={
                    "shape": "bullet",
                    "axis": {"range": [0, float(row["limit_hours"])]},
                    "threshold": {
                        "line": {"color": BRAND_COLORS["accent"], "width": 2},
                        "value": float(row["limit_hours"]),
                    },
                    "bar": {"color": BRAND_COLORS["blue_dark"]},
                },
                domain={"x": [0.08, 0.95], "y": [y0, y1]},
            )
        )

    fig.update_layout(
        template="plotly_white",
        title="Bullet Chart: wykorzystanie godzin względem limitu kontraktowego",
        height=max(360, 130 * len(contract_hours)),
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor=BRAND_COLORS["surface"],
        font=dict(color=BRAND_COLORS["text"]),
        margin=dict(l=20, r=20, t=80, b=20),
    )
    return Response(content=fig.to_json(), media_type="application/json")
