"""Unit tests for Order Management pricing and API handlers."""

from __future__ import annotations

import pytest

from src.api.orders import create_order, get_order, list_orders
from src.schemas.order import OrderCreate
from src.services.pricing_a import calculate_order_total


def test_calculate_order_total_applies_volume_discount() -> None:
    standard_total = calculate_order_total("SKU-STD", 2)
    bulk_total = calculate_order_total("SKU-STD", 10)
    assert standard_total == 5000
    assert bulk_total == 21250


def test_calculate_order_total_rejects_non_positive_quantity() -> None:
    with pytest.raises(ValueError, match="positive"):
        calculate_order_total("SKU-STD", 0)


def test_create_and_fetch_order() -> None:
    created = create_order(OrderCreate(customer_name="Globex Corp", sku="SKU-PRO", quantity=5))
    fetched = get_order(created.id)
    assert fetched.id == created.id
    assert fetched.total_cents == 34500
    assert any(item.id == created.id for item in list_orders())
