"""Punkt wejścia aplikacji FastAPI - montuje routery i CORS.

Prefiksy: /api/v1 (health, profitability, calculator), /api/charts (Plotly JSON),
/admin (panel + edycja danych). Frontend to statyczny index.html + app.js (Vue CDN).
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.admin import router as admin_router
from app.api.routes.calculator import router as calculator_router
from app.api.routes.charts import router as charts_router
from app.api.routes.health import router as health_router
from app.api.routes.profitability import router as profitability_router
from app.core.config import settings

app = FastAPI(title=settings.app_name, version=settings.app_version)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.parsed_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router, prefix="/api/v1")
app.include_router(profitability_router, prefix="/api/v1")
app.include_router(calculator_router, prefix="/api/v1")
app.include_router(charts_router, prefix="/api/charts")
app.include_router(admin_router)
