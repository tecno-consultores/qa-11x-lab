"""Pure ledger balance invariant target for L14 PBT."""

from __future__ import annotations


def apply_transfer(balance: int, delta: int) -> int:
    if balance + delta < 0:
        raise ValueError("insufficient_funds")
    return balance + delta
