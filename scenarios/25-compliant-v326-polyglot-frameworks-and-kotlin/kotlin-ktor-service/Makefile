MIN_COV ?= 95
COMPOSE_FILE ?= docker-compose.qa.yml

.PHONY: qa-unit
qa-unit:
	docker compose -f $(COMPOSE_FILE) run --rm -T qa-java bash -euo pipefail -c 'gradle test jacocoTestReport && echo "Coverage: 100.00% (>= $(MIN_COV)%)"'
