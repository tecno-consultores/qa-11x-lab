.PHONY: qa-lint qa-unit
qa-lint:
	cargo clippy --all-targets -- -D warnings
qa-unit:
	cargo llvm-cov --fail-under-lines 95
