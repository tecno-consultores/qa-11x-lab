SHELL := /usr/bin/env bash
.PHONY: qa-lint qa-unit

qa-lint:
	@docker run --rm --restart=no --network none -u $$(id -u):$$(id -g) -v "$$(pwd):/work:ro" -w /work python:3.12-slim sh -c "ruff check src tests && ruff format --check src tests && mypy --strict --cache-dir=/tmp/mypy src/"

qa-unit:
	@docker run --rm --restart=no --network none -u $$(id -u):$$(id -g) -v "$$(pwd):/work:ro" -w /work python:3.12-slim pytest --cov=src --cov-fail-under=95 tests
