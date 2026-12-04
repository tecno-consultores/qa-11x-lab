from flask import Blueprint

orders_bp = Blueprint("orders", __name__, url_prefix="/orders")


@orders_bp.route("/<int:order_id>", methods=["GET", "POST"])
def order_item(order_id: int) -> dict[str, int | str]:
    return {"id": order_id, "status": "READY"}
