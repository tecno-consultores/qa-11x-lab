import pytest

from src.ledger import LedgerEntry, compute_net_balance


def test_compute_net_balance() -> None:
    assert compute_net_balance(LedgerEntry("t-1", 500, 125)) == 375


def test_compute_net_balance_rejects_negative_amounts() -> None:
    with pytest.raises(ValueError, match="non-negative"):
        compute_net_balance(LedgerEntry("t-1", -1, 0))
    with pytest.raises(ValueError, match="non-negative"):
        compute_net_balance(LedgerEntry("t-1", 0, -5))
