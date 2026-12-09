# Feature Spec: Billing Ledger

- **Status:** `DRAFT`
- **Origin:** `BACKFILL_AS_BUILT`
- **Scope:** `src/billing`

## Requirements (EARS)

- **REQ-001** [MUST]: The system SHALL record strictly positive integer amounts in cents.
- **REQ-002** [MUST]: IF the amount is less than or equal to 0, THEN the system SHALL reject the entry with `INVALID_AMOUNT`.

## Conformance Matrix

| Req ID | Priority | Status | Impl Ref | Test Ref | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `REQ-001` | MUST | PASS | `src/billing/ledger.ts:L1` | `tests/ledger.unit.ts:L5` | Pending human approval |
| `REQ-002` | MUST | PASS | `src/billing/ledger.ts:L2` | `tests/ledger.unit.ts:L9` | Pending human approval |
