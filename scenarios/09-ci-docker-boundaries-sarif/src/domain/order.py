from src.infra.db import fetch_row


def load_order(order_id: str) -> dict[str, str]:
    return fetch_row(order_id)
