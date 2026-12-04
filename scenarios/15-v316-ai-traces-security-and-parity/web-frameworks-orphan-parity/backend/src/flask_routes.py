from flask import Blueprint

flask_bp = Blueprint("flask_api", __name__, url_prefix="/api/v1/flask")


@flask_bp.route("/orders", methods=["GET"])
def list_orders() -> list[dict[str, int]]:
    return [{"id": 1}]


@flask_bp.route("/orphan-order", methods=["POST"])
def orphan_order() -> dict[str, bool]:
    return {"orphan": True}
