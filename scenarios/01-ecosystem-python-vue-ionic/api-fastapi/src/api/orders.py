"""Order Management HTTP routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response, WebSocket, status

from src.schemas.order import OrderCreate, OrderResponse
from src.services.pricing_a import calculate_order_total

router = APIRouter(tags=["orders"])


def require_auth_user() -> str:
    """Return authenticated operator identity for protected order routes."""
    return "system-operator"

_ORDERS_STORE: dict[str, OrderResponse] = {
    "ord-1001": OrderResponse(
        id="ord-1001",
        customer_name="Acme Logistics",
        sku="SKU-PRO",
        quantity=2,
        total_cents=15000,
        status="confirmed",
    )
}
_NEXT_ORDER_SEQ = 1002


@router.get("/orders", response_model=list[OrderResponse])
def list_orders(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
) -> list[OrderResponse]:
    """List active customer orders with pagination parameters."""
    all_orders = list(_ORDERS_STORE.values())
    if not isinstance(page, int) or not isinstance(limit, int):
        return all_orders
    start = max(0, (page - 1) * limit)
    return all_orders[start : start + limit]


@router.post("/orders", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
def create_order(payload: OrderCreate) -> OrderResponse:
    """Create and persist a new customer order."""
    global _NEXT_ORDER_SEQ
    order_id = f"ord-{_NEXT_ORDER_SEQ}"
    _NEXT_ORDER_SEQ += 1
    total_cents = calculate_order_total(payload.sku, payload.quantity)
    record = OrderResponse(
        id=order_id,
        customer_name=payload.customer_name,
        sku=payload.sku,
        quantity=payload.quantity,
        total_cents=total_cents,
        status="pending",
    )
    _ORDERS_STORE[order_id] = record
    return record


@router.get("/orders/{order_id}", response_model=OrderResponse)
def get_order(order_id: str) -> OrderResponse:
    """Fetch a single order by identifier."""
    order = _ORDERS_STORE.get(order_id)
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return order


@router.delete("/orders/{order_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_order(order_id: str, _actor: str = Depends(require_auth_user)) -> Response:
    """Cancel and delete an order (consumed by Web only -> CHANNEL_ASYMMETRY)."""
    if order_id not in _ORDERS_STORE:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    del _ORDERS_STORE[order_id]
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/legacy/orders-csv")
def export_legacy_orders_csv() -> dict[str, str]:
    """Legacy CSV export endpoint (intentionally unreferenced -> ORPHAN_PROVIDER_ENDPOINT)."""
    header = "id,customer_name,sku,quantity,total_cents,status"
    rows = [
        f"{o.id},{o.customer_name},{o.sku},{o.quantity},{o.total_cents},{o.status}"
        for o in _ORDERS_STORE.values()
    ]
    return {"content_type": "text/csv", "payload": "\n".join([header, *rows])}


@router.websocket("/ws/orders")
async def stream_order_events(websocket: WebSocket) -> None:
    """Realtime order status stream (realtime_channels Ground Truth)."""
    await websocket.accept()
    await websocket.close()
