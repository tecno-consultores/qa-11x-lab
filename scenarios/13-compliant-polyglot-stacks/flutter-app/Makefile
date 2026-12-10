MIN_COV ?= 95
COMPOSE_FILE ?= docker-compose.qa.yml

.PHONY: qa-unit
qa-unit:
	docker compose -f $(COMPOSE_FILE) run --rm -T qa-flutter bash -euo pipefail -c 'flutter test --coverage && lcov --summary coverage/lcov.info'
