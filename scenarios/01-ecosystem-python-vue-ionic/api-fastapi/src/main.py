"""FastAPI application entrypoint for Order Management service."""

from __future__ import annotations

import os

from fastapi import APIRouter, FastAPI

from src.api import orders

APP_PORT = int(os.getenv("APP_PORT", "8000"))
API_BASE_PATH = os.getenv("API_BASE_PATH", "/api/v1")
DATABASE_URL = os.getenv("DATABASE_URL", "")

IS_DEV = os.getenv("MODE", "production") == "development"

app = FastAPI(
    title="Orders API",
    version="0.1.0",
    docs_url="/docs" if IS_DEV else None,
    openapi_url="/openapi.json" if IS_DEV else None,
)

api_v1_router = APIRouter(prefix="/api/v1")


@app.get("/health")
def health_check() -> dict[str, str | int | bool]:
    """Liveness probe (exempt from orphan endpoint checks)."""
    return {
        "status": "ok",
        "port": APP_PORT,
        "base_path": API_BASE_PATH,
        "db_configured": bool(DATABASE_URL),
    }


app.include_router(orders.router, prefix="/api/v1")
app.include_router(api_v1_router)
