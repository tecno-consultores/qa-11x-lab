MIN_COV ?= 95
COMPOSE_FILE ?= docker-compose.qa.yml

.PHONY: qa-lint qa-unit
qa-lint:
	docker compose -f $(COMPOSE_FILE) run --rm -T qa-go golangci-lint run ./...

qa-unit:
	docker compose -f $(COMPOSE_FILE) run --rm -T qa-go bash -euo pipefail -c 'go test -race -coverprofile=coverage.out ./... && go tool cover -func=coverage.out | tail -n 1'
