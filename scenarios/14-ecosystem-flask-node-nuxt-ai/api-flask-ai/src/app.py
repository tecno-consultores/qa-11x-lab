from flask import Flask
from src.orders import orders_bp

app = Flask(__name__)
app.register_blueprint(orders_bp, url_prefix="/api/v1")


@app.route("/health", methods=["GET"])
def health() -> dict[str, str]:
    return {"status": "ok"}


def list_tags() -> list[str]:
    return ["priority", "expedited"]


app.add_url_rule("/api/v1/tags", view_func=list_tags, methods=["GET"])


@app.route("/api/v1/legacy/flask-export", methods=["GET"])
def legacy_flask_export() -> dict[str, str]:
    return {"format": "csv"}
