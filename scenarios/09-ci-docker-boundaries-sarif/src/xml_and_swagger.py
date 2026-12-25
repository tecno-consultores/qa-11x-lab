import subprocess
import xml.etree.ElementTree as ET


class FastAPI:
    def __init__(self, **kwargs: object) -> None:
        self.kwargs = kwargs


# Intentional SEC-04 (XXE) & SEC-07 (Swagger in prod) & SEC-10 (hardcoded secret)
API_KEY = "prod_sec10_synthetic_fixture_value_9999"
app = FastAPI()
suppressed_app = FastAPI()  # qa-11x-ignore SEC-07: intentional fixture validating audit suppression
expired_app = FastAPI()  # qa-11x-ignore SEC-07: expired waiver fixture (expires=2020-01-01)


def parse_xml_payload(raw: str) -> str:
    root = ET.fromstring(raw)
    return root.tag


def suppressed_cmd(cmd: str) -> None:
    subprocess.run(cmd, shell=True, check=False)  # qa-11x-ignore SEC-03: intentional fixture validating audit suppression


def active_short_ignore(expr: str) -> object:
    return eval(expr)  # qa-11x-ignore SEC-03: short


def expired_ignore_trap(cmd: str) -> None:
    subprocess.run(cmd, shell=True, check=False)  # qa-11x-ignore SEC-03: expired waiver fixture (expires=2020-01-01)


def bare_ignore_trap(expr: str) -> object:
    return eval(expr)  # qa-11x-ignore SEC-03
