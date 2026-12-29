from src.service import compute_discount


def test_discount_smoke() -> None:
    assert compute_discount(10) == 5
