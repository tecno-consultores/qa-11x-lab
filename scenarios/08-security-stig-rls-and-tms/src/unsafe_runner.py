import pickle
import subprocess


# Intentional SEC-03 defects: shell=True and pickle.loads
def run_legacy_diagnostic(cmd: str, blob: bytes) -> object:
    subprocess.run(cmd, shell=True, check=False)
    return pickle.loads(blob)
