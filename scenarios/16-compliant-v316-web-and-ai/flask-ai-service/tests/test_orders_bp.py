from src.orders_bp import order_detail


def test_order_detail() -> None:
    assert order_detail(7) == {"id": 7}
