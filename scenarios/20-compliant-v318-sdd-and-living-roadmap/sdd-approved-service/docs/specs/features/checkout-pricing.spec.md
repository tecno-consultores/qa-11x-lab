# Feature Spec: Checkout Pricing

- **Status:** `APPROVED`
- **Origin:** `FORWARD`
- **Scope:** `src/checkout`

## Requirements (EARS)

- **REQ-001** [MUST]: The system SHALL compute checkout totals in integer cents using a tax rate between 0% and 30%.
- **REQ-002** [MUST]: IF subtotal is negative or tax rate exceeds 30%, THEN the system SHALL reject the calculation with `INVALID_PRICING_INPUT`.

## Conformance Matrix

| Req ID | Priority | Status | Impl Ref | Test Ref | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `REQ-001` | MUST | PASS | `src/checkout/pricing.ts:L1` | `tests/pricing.unit.ts:L5` | Verified nominal pricing |
| `REQ-002` | MUST | PASS | `src/checkout/pricing.ts:L2` | `tests/pricing.unit.ts:L9` | Verified boundary rejection |
