from flask import Flask

app = Flask(__name__)


def start_conditional_bad() -> None:
    app.run(host="127.0.0.1", debug=True if True else False)


if __name__ == "__main__":
    app.run(host="0.0.0.0", debug=True)
