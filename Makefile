# SPDX-License-Identifier: MIT
# qa-11x-lab — Local Ground-Truth Testbed Makefile for @sinfallas/mcp-qa-11x
# Rule Zero: All verification delegates to ./harness/run-lab.sh inside ephemeral non-root Docker.

SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

QA11X_UPSTREAM_DIR ?= ../qa-testing-blueprints
SANDBOX_DIR ?= /tmp/qa-11x-sandbox
QA_NODE_IMAGE ?= sinfallas/base-node-ionic:26
QA_MAX_CONCURRENT_CONTAINERS ?= 1
SCENARIO ?=

LAB_ENV := \
	QA11X_UPSTREAM_DIR="$(abspath $(QA11X_UPSTREAM_DIR))" \
	SANDBOX_DIR="$(abspath $(SANDBOX_DIR))" \
	QA_NODE_IMAGE="$(QA_NODE_IMAGE)" \
	QA_MAX_CONCURRENT_CONTAINERS="$(QA_MAX_CONCURRENT_CONTAINERS)"

SCENARIO_FLAG := $(if $(strip $(SCENARIO)),--scenario "$(strip $(SCENARIO))",)

.PHONY: help sandbox verify-local verify-scenario verify-local-graphs verify-mutations verify-resources verify-cli verify-images verify-all benchmark-selftest clean

help:
	@echo "qa-11x-lab — Ground-Truth Testbed for @sinfallas/mcp-qa-11x"
	@echo ""
	@echo "Targets (or invoke ./harness/run-lab.sh directly if make is unavailable):"
	@echo "  make sandbox                                 Copy scenarios into $(SANDBOX_DIR) with per-subproject .git repos"
	@echo "  make verify-local                            Spawn sandbox and run read-only MCP verification"
	@echo "  make verify-scenario SCENARIO=<dir-name>     Spawn & verify a single scenario"
	@echo "  make verify-local-graphs                     Run MCP verification with live Graphify AST builds (--with-graphs)"
	@echo "  make verify-mutations                        Run read-only + mutating/governance MCP suite (--with-mutations)"
	@echo "  make verify-resources                        Run MCP resources (13/13) and --toolset checks"
	@echo "  make verify-cli                              Run @sinfallas/mcp-qa-11x CLI E2E suite"
	@echo "  make verify-images                           Verify offline contracts of cached sinfallas/* Docker images"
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

verify-resources:
	@$(LAB_ENV) ./harness/run-lab.sh resources

verify-cli:
	@$(LAB_ENV) ./harness/run-lab.sh cli

verify-images:
	@$(LAB_ENV) ./harness/run-lab.sh images

verify-all:
	@$(LAB_ENV) ./harness/run-lab.sh all

benchmark-selftest:
	@$(LAB_ENV) ./harness/run-lab.sh benchmark-selftest

clean:
	@$(LAB_ENV) ./harness/run-lab.sh clean
