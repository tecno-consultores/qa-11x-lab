# Feature Spec: Order Discount

- **Status:** `APPROVED`
- **Origin:** `FORWARD`
- **Scope:** `src/orders`

> Note: DELTA_PENDING unresolved change note.

## Requirements (EARS)

- **REQ-001** [MUST]: The system SHALL apply percentage discounts up to 50% on valid orders.
- **REQ-002** [MUST]: IF an order discount exceeds 50%, THEN the system SHALL reject the request with `INVALID_DISCOUNT`.
- **REQ-003** [MUST]: The system SHALL round discounted totals to integer cents.
- **REQ-004** [MUST]: The system SHALL reject negative subtotals.
- **REQ-005** [SHOULD]: The system SHALL expose discount metadata for audit logs.
- **REQ-006** [SHOULD]: The system SHALL support legacy promo codes.

## Conformance Matrix

| Req ID | Priority | Status | Impl Ref | Test Ref | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `REQ-001` | MUST | PASS | `src/orders/discount.ts:L999` | `tests/discount.unit.ts:L5` | Out-of-range hallucinated line |
| `REQ-002` | MUST | PASS | `src/orders/discount.ts:L1` | `tests/discount.unit.ts:L5` | Missing literal REQ-002 token |
| `REQ-003` | SHOULD | PARTIAL | `src/orders/discount.ts:L1` | `tests/discount.unit.ts:L5` | Priority downgrade spoof |
| `REQ-004` | MUST | PASS | `src/orders/discount.ts:L1` | `docs/specs/features/order-discount.spec.md:L1` | Self-citation of spec as test |
| `REQ-005` | SHOULD | DEVIATION | `src/orders/discount.ts:L1` | `tests/discount.unit.ts:L5` | Missing approval tag |
| `REQ-006` | SHOULD | RETIRED | `-` | `-` | Retired ID reused in requirements |
