.PHONY: qa-lint qa-unit

qa-lint:
	@tflint --recursive && conftest test --policy policy .

qa-unit:
	@tofu test
