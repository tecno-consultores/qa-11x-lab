"""Volume discount calculator (intentionally circular with pricing_a for AST cycle detection)."""

from __future__ import annotations

from src.services import pricing_a


def apply_volume_discount(subtotal_cents: int, quantity: int, sku: str) -> int:
    """Apply tiered discount and hand off to pricing_a loyalty rebate."""
    if quantity >= 10:
        discounted = int(subtotal_cents * 0.85)
    elif quantity >= 5:
        discounted = int(subtotal_cents * 0.92)
    else:
        discounted = subtotal_cents
    return pricing_a.apply_loyalty_rebate(discounted, quantity, sku)


def finalize_floor_price(candidate_cents: int, sku: str) -> int:
    """Enforce single-unit minimum floor, falling back to pricing_a recalculation on invalid negative totals."""
    if candidate_cents < 0:
        return pricing_a.calculate_order_total(sku, 1)
    floor_price = pricing_a.get_base_unit_price(sku)
    return max(floor_price, candidate_cents)
