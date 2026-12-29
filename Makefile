# SPDX-License-Identifier: MIT
# qa-11x-lab — Local Ground-Truth Testbed Makefile for @sinfallas/mcp-qa-11x
# Rule Zero: All verification delegates to ./harness/run-lab.sh inside ephemeral non-root Docker.

SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

QA11X_UPSTREAM_DIR ?= ../qa-testing-blueprints
SANDBOX_DIR ?= /tmp/qa-11x-sandbox
QA_NODE_IMAGE ?= sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9
QA_PYTHON_IMAGE ?= sinfallas/base-python-uv:3.15@sha256:b7b2fe03853e3e26229d3f61bb0a92ccfae3251b450eb402cd5f9c57e0e530f7
QA_GRAPHIFY_IMAGE ?= sinfallas/remote-graphify:latest@sha256:25519c837d7a772de97928565ea9765ad3b87230a7c2d5160dc3f87e6065692c
QA_MAX_CONCURRENT_CONTAINERS ?= 1
SCENARIO ?=
ANALYSIS_DIR ?=
STRICT_PRESENT ?= 0
WITH_LIVE_HUB ?= 0

LAB_ENV := \
	QA11X_UPSTREAM_DIR="$(abspath $(QA11X_UPSTREAM_DIR))" \
	SANDBOX_DIR="$(abspath $(SANDBOX_DIR))" \
	QA_NODE_IMAGE="$(QA_NODE_IMAGE)" \
	QA_PYTHON_IMAGE="$(QA_PYTHON_IMAGE)" \
	QA_GRAPHIFY_IMAGE="$(QA_GRAPHIFY_IMAGE)" \
	QA_MAX_CONCURRENT_CONTAINERS="$(QA_MAX_CONCURRENT_CONTAINERS)"

SCENARIO_FLAG := $(if $(strip $(SCENARIO)),--scenario "$(strip $(SCENARIO))",)
STRICT_PRESENT_FLAG := $(if $(filter 1 true yes,$(STRICT_PRESENT)),--strict-present,)
LIVE_HUB_FLAG := $(if $(filter 1 true yes,$(WITH_LIVE_HUB)),--with-live-hub,)

.PHONY: help sandbox verify-local verify-scenario verify-local-graphs verify-mutations verify-mutations-only verify-resources verify-cli verify-images verify-reverse-specs-selftest grade-reverse-specs verify-dual-consumer verify-smoke-runtime verify-property-audit verify-frontend-e2e verify-runtime-stacks verify-endurance verify-ecosystem verify-all benchmark-selftest qa-lint qa-unit qa-bats qa-lab clean

help:
	@echo "qa-11x-lab — Ground-Truth Testbed for @sinfallas/mcp-qa-11x"
	@echo ""
	@echo "Targets (or invoke ./harness/run-lab.sh directly if make is unavailable):"
	@echo "  make sandbox                                 Copy scenarios into $(SANDBOX_DIR) with per-subproject .git repos"
	@echo "  make verify-local                            Spawn sandbox and run read-only MCP verification"
	@echo "  make verify-scenario SCENARIO=<dir-name>     Spawn & verify a single scenario"
	@echo "  make verify-local-graphs                     Run MCP verification with live Graphify AST builds (--with-graphs)"
	@echo "  make verify-mutations                        Run read-only + mutating/governance MCP suite (--with-mutations)"
	@echo "  make verify-mutations-only                   Run mutating/governance MCP suite only"
	@echo "  make verify-resources                        Run MCP resources (13/13) and --toolset checks"
	@echo "  make verify-cli                              Run @sinfallas/mcp-qa-11x CLI E2E suite"
	@echo "  make verify-images [STRICT_PRESENT=1]        Verify offline contracts of cached sinfallas/* Docker images"
	@echo "  make verify-reverse-specs-selftest           Run deterministic reverse-specs grader self-test (10/10)"
	@echo "  make grade-reverse-specs SCENARIO=<name> ANALYSIS_DIR=<dir>  Grade reverse-specs deliverables in Docker"
	@echo "  make verify-dual-consumer                    Python/TS dual-consumer parity (incl. convergence & curia)"
	@echo "  make verify-smoke-runtime                    Real pytest + BATS runtime checks on scenarios 01/04/07/23/27"
	@echo "  make verify-property-audit                   Opt-in Differential PBT (TS <-> Py) & metamorphic invariants"
	@echo "  make verify-frontend-e2e                     Opt-in real Chromium E2E (WCAG 2.2, Reflow 320px, VRT, RTL, DST, offline)"
	@echo "  make verify-runtime-stacks                   Opt-in sequential polyglot runtime checks on cached images"
	@echo "  make verify-endurance                        Opt-in Socketless Chaos Proxy loopback & bounded mini-soak"
	@echo "  make verify-ecosystem [WITH_LIVE_HUB=1]      Run 9-stage cross-repo E2E-01 + E2E-02 offline (<90s, :ro)"
	@echo "  make verify-all                              Run full lab verification sequentially (MCP + CLI + grader)"
	@echo "  make benchmark-selftest                      Run opt-in agentic benchmark offline self-tests"
	@echo "  make clean                                   Safely purge $(SANDBOX_DIR)"

sandbox:
	@$(LAB_ENV) ./harness/run-lab.sh sandbox $(SCENARIO_FLAG)

verify-local:
	@$(LAB_ENV) ./harness/run-lab.sh local $(SCENARIO_FLAG)

verify-scenario:
	@if [ -z "$(strip $(SCENARIO))" ]; then \
		echo "ERROR: SCENARIO is required. Example: make verify-scenario SCENARIO=01-ecosystem-python-vue-ionic" >&2; \
		exit 2; \
	fi
	@$(LAB_ENV) ./harness/run-lab.sh scenario "$(strip $(SCENARIO))"

verify-local-graphs:
	@$(LAB_ENV) ./harness/run-lab.sh graphs $(SCENARIO_FLAG)

verify-mutations:
	@$(LAB_ENV) ./harness/run-lab.sh mutations

verify-mutations-only:
	@$(LAB_ENV) ./harness/run-lab.sh mutations-only

verify-resources:
	@$(LAB_ENV) ./harness/run-lab.sh resources

verify-cli:
	@$(LAB_ENV) ./harness/run-lab.sh cli

verify-images:
	@$(LAB_ENV) ./harness/run-lab.sh images $(STRICT_PRESENT_FLAG)

verify-reverse-specs-selftest:
	@$(LAB_ENV) ./harness/run-lab.sh reverse-specs-selftest

grade-reverse-specs:
	@if [ -z "$(strip $(SCENARIO))" ] || [ -z "$(strip $(ANALYSIS_DIR))" ]; then \
		echo "ERROR: SCENARIO and ANALYSIS_DIR are required." >&2; \
		exit 2; \
	fi
	@$(LAB_ENV) ./harness/run-lab.sh grade-reverse-specs --scenario "$(strip $(SCENARIO))" --analysis-dir "$(strip $(ANALYSIS_DIR))"

verify-dual-consumer:
	@$(LAB_ENV) ./harness/run-lab.sh dual-consumer

verify-smoke-runtime:
	@$(LAB_ENV) ./harness/run-lab.sh smoke-runtime

verify-property-audit:
	@$(LAB_ENV) ./harness/run-lab.sh property-audit

verify-frontend-e2e:
	@$(LAB_ENV) ./harness/run-lab.sh frontend-e2e

verify-runtime-stacks:
	@$(LAB_ENV) ./harness/run-lab.sh runtime-stacks

verify-endurance:
	@$(LAB_ENV) ./harness/run-lab.sh endurance

verify-ecosystem:
	@$(LAB_ENV) ./harness/run-lab.sh ecosystem $(LIVE_HUB_FLAG)

verify-all:
	@$(LAB_ENV) ./harness/run-lab.sh all

benchmark-selftest:
	@$(LAB_ENV) ./harness/run-lab.sh benchmark-selftest

qa-lint:
	@QA_UID=$$(id -u) QA_GID=$$(id -g) docker compose -f docker-compose.qa.yml run --rm -T qa-bash bash -euo pipefail -c 'shellcheck -s bash -x -S warning harness/*.sh harness/ecosystem/*.sh && shfmt -i 2 -ci -d harness/*.sh harness/ecosystem/*.sh'
	@QA_UID=$$(id -u) QA_GID=$$(id -g) docker compose -f docker-compose.qa.yml run --rm -T qa-python bash -euo pipefail -c 'ruff check harness/ tests/unit/'

qa-unit:
	@QA_UID=$$(id -u) QA_GID=$$(id -g) docker compose -f docker-compose.qa.yml run --rm -T qa-node node --test tests/unit/*.test.mjs
	@QA_UID=$$(id -u) QA_GID=$$(id -g) docker compose -f docker-compose.qa.yml run --rm -T qa-python pytest -q --import-mode=importlib -o cache_dir=/tmp/pytest-cache tests/unit/

qa-bats:
	@QA_UID=$$(id -u) QA_GID=$$(id -g) docker compose -f docker-compose.qa.yml run --rm -T qa-bash bats tests/bats/

qa-lab:
	@QA_UID=$$(id -u) QA_GID=$$(id -g) docker compose -f docker-compose.qa.yml run --rm -T qa-lab node tests/lab/run-lab.mjs --json

clean:
	@$(LAB_ENV) ./harness/run-lab.sh clean
