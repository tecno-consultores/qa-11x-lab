import os
from flask import Blueprint, Flask

orders_bp = Blueprint("orders", __name__, url_prefix="/api/v1/orders")


@orders_bp.route("/<int:order_id>", methods=["GET"])
def order_detail(order_id: int) -> dict[str, int]:
    return {"id": order_id}


app = Flask(__name__)
app.register_blueprint(orders_bp)

if __name__ == "__main__":
    app.run(debug=True if os.getenv("ENV") == "dev" else False)
