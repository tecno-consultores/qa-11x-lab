"""Order pricing coordinator (intentionally circular with pricing_b for AST cycle detection)."""

from __future__ import annotations

from src.services import pricing_b

BASE_UNIT_PRICES_CENTS: dict[str, int] = {
    "SKU-STD": 2500,
    "SKU-PRO": 7500,
    "SKU-ENT": 15000,
}


def get_base_unit_price(sku: str) -> int:
    """Return catalog unit price in cents for a given SKU."""
    return BASE_UNIT_PRICES_CENTS.get(sku.upper(), 1000)


def calculate_order_total(sku: str, quantity: int) -> int:
    """Calculate total order price after applying volume discounts."""
    if quantity <= 0:
        raise ValueError("quantity must be positive")
    subtotal = get_base_unit_price(sku) * quantity
    return pricing_b.apply_volume_discount(subtotal, quantity, sku)


def apply_loyalty_rebate(discounted_cents: int, quantity: int, sku: str) -> int:
    """Apply loyalty rebate and delegate floor enforcement back to pricing_b."""
    rebated = int(discounted_cents * 0.98) if quantity >= 20 else discounted_cents
    return pricing_b.finalize_floor_price(rebated, sku)
