from src.orders_bp import order_detail


def test_exempt_local_scratch() -> None:
    payload = order_detail(42)
    assert payload["id"] == 42
