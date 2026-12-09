# Feature Spec: Inventory Stock Reservation

- **Status:** `APPROVED`
- **Origin:** `FORWARD`
- **Scope:** `src/inventory`

## Requirements (EARS)

- **REQ-001** [MUST]: The system SHALL deduct requested positive integer units from available inventory stock.
- **REQ-002** [MUST]: IF requested units exceed available stock or are non-positive, THEN the system SHALL reject the request with `INSUFFICIENT_STOCK`.

## Conformance Matrix

| Req ID | Priority | Status | Impl Ref | Test Ref | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `REQ-001` | MUST | PASS | `src/inventory/stock.ts:L1` | `tests/stock.unit.ts:L5` | Nominal deduction |
| `REQ-002` | MUST | PASS | `src/inventory/stock.ts:L2` | `tests/stock.unit.ts:L9` | Oversell rejection |
