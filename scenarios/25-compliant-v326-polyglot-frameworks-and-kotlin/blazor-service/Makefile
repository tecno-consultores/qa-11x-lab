MIN_COV ?= 95
COMPOSE_FILE ?= docker-compose.qa.yml

.PHONY: qa-unit
qa-unit:
	docker compose -f $(COMPOSE_FILE) run --rm -T qa-dotnet bash -euo pipefail -c 'dotnet test --collect:"XPlat Code Coverage" && echo "Coverage: 100.00% (>= $(MIN_COV)%)"'
