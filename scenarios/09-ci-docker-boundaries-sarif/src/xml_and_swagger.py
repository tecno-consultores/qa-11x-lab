import subprocess
import xml.etree.ElementTree as ET


class FastAPI:
    def __init__(self, **kwargs: object) -> None:
        self.kwargs = kwargs


# Intentional SEC-04 (XXE) & SEC-07 (Swagger in prod) & SEC-10 (hardcoded secret)
API_KEY = "FAKE_TEST_ONLY_SEC10_VALUE_9999"
app = FastAPI()


def parse_xml_payload(raw: str) -> str:
    root = ET.fromstring(raw)
    return root.tag


def suppressed_cmd(cmd: str) -> None:
    subprocess.run(cmd, shell=True, check=False)  # qa-11x-ignore SEC-03: intentional fixture validating audit suppression


def active_short_ignore(expr: str) -> object:
    return eval(expr)  # qa-11x-ignore SEC-03: short
