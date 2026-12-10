SHELL := /usr/bin/env bash
PY_IMAGE := sinfallas/base-python-uv:3.15@sha256:74c174a5e7f7eaa76a37f76e299ef0262e072e2c892b15fd4b4273c6f7a6175d
.PHONY: qa-lint qa-unit

qa-lint:
	@docker run --rm --restart=no --network none --read-only --cap-drop=ALL --security-opt=no-new-privileges:true --tmpfs /tmp:rw,exec,mode=1777,size=256m -u $$(id -u):$$(id -g) -e HOME=/tmp -e PYTHONDONTWRITEBYTECODE=1 -e RUFF_CACHE_DIR=/tmp/ruff-cache -v "$$(pwd):/work:ro" -w /work $(PY_IMAGE) sh -c "ruff check src tests && ruff format --check src tests && mypy --strict --cache-dir=/tmp/mypy src/"

qa-unit:
	@docker run --rm --restart=no --network none --read-only --cap-drop=ALL --security-opt=no-new-privileges:true --tmpfs /tmp:rw,exec,mode=1777,size=256m -u $$(id -u):$$(id -g) -e HOME=/tmp -e COVERAGE_FILE=/tmp/.coverage -e PYTHONDONTWRITEBYTECODE=1 -v "$$(pwd):/work:ro" -w /work $(PY_IMAGE) pytest -p no:deepeval -o cache_dir=/tmp/pytest-cache --cov=src --cov-fail-under=95 tests
