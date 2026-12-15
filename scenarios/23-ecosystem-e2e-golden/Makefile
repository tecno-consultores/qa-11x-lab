# SPDX-License-Identifier: MIT
.PHONY: qa-all

QA_UID ?= $(shell id -u)
QA_GID ?= $(shell id -g)

qa-all:
	@QA_UID=$(QA_UID) QA_GID=$(QA_GID) docker compose -f docker-compose.qa.yml run --rm -T qa-python pytest -q
