# Testing

Run tests inside pinned non-root ephemeral Docker (`make qa-all`):
- `pytest --cov=src --cov-fail-under=95`
- `ruff`, `mypy --strict`, `bandit`
