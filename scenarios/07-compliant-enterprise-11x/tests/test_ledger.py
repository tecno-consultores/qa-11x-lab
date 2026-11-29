from src.ledger import LedgerEntry, compute_net_balance


def test_compute_net_balance() -> None:
    assert compute_net_balance(LedgerEntry("t-1", 500, 125)) == 375
