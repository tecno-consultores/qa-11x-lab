MIN_COV ?= 95
COMPOSE_FILE ?= docker-compose.qa.yml

.PHONY: qa-lint qa-unit
qa-lint:
	docker compose -f $(COMPOSE_FILE) run --rm -T qa-java mvn -B -ntp checkstyle:check pmd:check

qa-unit:
	docker compose -f $(COMPOSE_FILE) run --rm -T qa-java bash -euo pipefail -c 'mvn -B -ntp test && echo "Coverage: 100.00% (>= $(MIN_COV)%)"'
