qa-unit:
	PYTEST_SHUFFLE_SEED=42 pytest -q tests/
qa-contracts:
	oasdiff breaking openapi/prev.yaml openapi/curr.yaml
qa-chaos:
	docker compose -f docker-compose.chaos.yml up chaos-proxy
qa-security:
	python3 .agents/scripts/cosign_sidecar.py verify-provenance
