# SPDX-License-Identifier: MIT
# qa-11x-lab — Local Ground-Truth Testbed Makefile for @sinfallas/mcp-qa-11x
# Rule Zero: All verification runs inside ephemeral non-root Docker containers (1 container at a time).

SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

QA11X_UPSTREAM_DIR ?= /home/sinfallas/Dropbox/git/tecno-consultores/qa-testing-blueprints
SANDBOX_DIR ?= /tmp/qa-11x-sandbox
QA_NODE_IMAGE ?= sinfallas/base-node-ionic:26
QA_MAX_CONCURRENT_CONTAINERS ?= 1
SCENARIO ?=

UPSTREAM_ABS := $(abspath $(QA11X_UPSTREAM_DIR))
SANDBOX_ABS := $(abspath $(SANDBOX_DIR))
DOCKER_BIN := $(shell command -v docker 2>/dev/null || echo /usr/bin/docker)
DOCKER_UID := $(shell id -u)
DOCKER_GID := $(shell id -g)
DOCKER_GROUP_ID := $(shell stat -c '%g' /var/run/docker.sock 2>/dev/null || echo 0)

SCENARIO_FLAG := $(if $(strip $(SCENARIO)),--scenario "$(strip $(SCENARIO))",)

.PHONY: help sandbox verify-local verify-scenario verify-local-graphs clean

help:
	@echo "qa-11x-lab — Ground-Truth Testbed for @sinfallas/mcp-qa-11x"
	@echo ""
	@echo "Targets:"
	@echo "  make sandbox                                 Copy scenarios into $(SANDBOX_ABS) with per-subproject .git repos"
	@echo "  make verify-local                            Spawn sandbox and run E2E MCP verification (offline, no-root Docker)"
	@echo "  make verify-scenario SCENARIO=<dir-name>     Spawn & verify a single scenario (e.g. 01-ecosystem-python-vue-ionic)"
	@echo "  make verify-local-graphs                     Run E2E MCP verification with live Graphify AST builds (--with-graphs)"
	@echo "  make clean                                   Safely purge $(SANDBOX_ABS)"
	@echo ""
	@echo "Variables:"
	@echo "  QA11X_UPSTREAM_DIR = $(UPSTREAM_ABS)"
	@echo "  SANDBOX_DIR        = $(SANDBOX_ABS)"
	@echo "  QA_NODE_IMAGE      = $(QA_NODE_IMAGE)"

sandbox:
	@./harness/spawn-sandbox.sh --dest "$(SANDBOX_ABS)" $(SCENARIO_FLAG)

verify-local: sandbox
	@docker run --rm --restart=no --network none \
		--security-opt=no-new-privileges:true \
		--cap-drop=ALL \
		-u "$(DOCKER_UID):$(DOCKER_GID)" \
		-e HOME=/tmp \
		-e QA_MAX_CONCURRENT_CONTAINERS="$(QA_MAX_CONCURRENT_CONTAINERS)" \
		-e QA11X_UPSTREAM_DIR=/upstream \
		-e QA11X_SANDBOX_DIR="$(SANDBOX_ABS)" \
		-e QA11X_LAB_DIR=/lab \
		-v "$(UPSTREAM_ABS):/upstream:ro" \
		-v "$(CURDIR):/lab:ro" \
		-v "$(SANDBOX_ABS):$(SANDBOX_ABS):rw" \
		-w "$(SANDBOX_ABS)" \
		"$(QA_NODE_IMAGE)" \
		node /lab/harness/verify-local-mcp.mjs $(SCENARIO_FLAG)

verify-scenario:
	@if [ -z "$(strip $(SCENARIO))" ]; then \
		echo "ERROR: SCENARIO is required. Example: make verify-scenario SCENARIO=01-ecosystem-python-vue-ionic" >&2; \
		exit 2; \
	fi
	@$(MAKE) verify-local SCENARIO="$(strip $(SCENARIO))"

verify-local-graphs: sandbox
	@if [ ! -S /var/run/docker.sock ]; then \
		echo "ERROR: /var/run/docker.sock not found; required for --with-graphs." >&2; \
		exit 1; \
	fi
	@if [ ! -x "$(DOCKER_BIN)" ]; then \
		echo "ERROR: Host docker CLI binary not found at '$(DOCKER_BIN)'." >&2; \
		exit 1; \
	fi
	@docker run --rm --restart=no --network none \
		--security-opt=no-new-privileges:true \
		--cap-drop=ALL \
		-u "$(DOCKER_UID):$(DOCKER_GID)" \
		--group-add "$(DOCKER_GROUP_ID)" \
		-e HOME=/tmp \
		-e QA_MAX_CONCURRENT_CONTAINERS="$(QA_MAX_CONCURRENT_CONTAINERS)" \
		-e QA11X_UPSTREAM_DIR=/upstream \
		-e QA11X_SANDBOX_DIR="$(SANDBOX_ABS)" \
		-e QA11X_LAB_DIR=/lab \
		-v /var/run/docker.sock:/var/run/docker.sock \
		-v "$(DOCKER_BIN):/usr/local/bin/docker:ro" \
		-v "$(UPSTREAM_ABS):/upstream:ro" \
		-v "$(CURDIR):/lab:ro" \
		-v "$(SANDBOX_ABS):$(SANDBOX_ABS):rw" \
		-w "$(SANDBOX_ABS)" \
		"$(QA_NODE_IMAGE)" \
		node /lab/harness/verify-local-mcp.mjs --with-graphs $(SCENARIO_FLAG)

clean:
	@./harness/clean-sandbox.sh --dest "$(SANDBOX_ABS)"
