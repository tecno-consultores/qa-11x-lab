"""Pydantic request and response schemas for orders."""

from __future__ import annotations

from enum import Enum
import unicodedata

from pydantic import BaseModel, ConfigDict, Field, field_validator


class OrderStatus(str, Enum):
    """Lifecycle states for customer orders (enums & stateDiagram Ground Truth)."""

    PENDING = "pending"
    CONFIRMED = "confirmed"
    SHIPPED = "shipped"


class OrderCreate(BaseModel):
    """Payload to create a new customer order."""

    model_config = ConfigDict(extra="forbid")

    customer_name: str = Field(..., min_length=2, max_length=120)
    sku: str = Field(..., min_length=2, max_length=64)
    quantity: int = Field(..., ge=1, le=500)

    @field_validator("customer_name", "sku")
    @classmethod
    def normalize_text(cls, value: str) -> str:
        return unicodedata.normalize("NFKC", value).strip()


class OrderResponse(BaseModel):
    """Serialized order returned by API endpoints."""

    model_config = ConfigDict(extra="forbid")

    id: str
    customer_name: str
    sku: str
    quantity: int
    total_cents: int
    status: str
