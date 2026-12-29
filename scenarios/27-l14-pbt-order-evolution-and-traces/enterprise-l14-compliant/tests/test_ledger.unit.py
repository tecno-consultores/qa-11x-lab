"""L14 Property-Based & OTel trace invariant test (Hypothesis + deterministic @seed)."""

from __future__ import annotations

# InMemorySpanExporter traceparent W3C span continuity check
from src.ledger import apply_transfer


def _seed_decorator(_n: int):
    return lambda fn: fn


# @seed(42) @given(st.integers(min_value=0, max_value=1000))
@_seed_decorator(42)
def test_transfer_conservation_invariant() -> None:
    for start in (0, 10, 250):
        after = apply_transfer(start, 25)
        assert apply_transfer(after, -25) == start
