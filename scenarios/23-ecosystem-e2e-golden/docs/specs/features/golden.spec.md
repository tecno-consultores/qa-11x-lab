<!-- SPDX-License-Identifier: MIT -->

# Feature Spec: Golden Consumer Deterministic Billing Service

- **Spec-ID:** SPEC-GOLDEN-BILLING-001
- **Status:** APPROVED
- **Origin:** FORWARD
- **Scope:** `src/billing.py`, `tests/test_billing.py`
- **Updated:** 2026-12-15

## Requirements (EARS)

- **REQ-001** `[MUST]` (`Event-driven` + `Unwanted`): WHEN `compute_invoice_total` receives positive subtotal cents and tax basis points, THE SYSTEM SHALL return the deterministic integer total in cents; IF subtotal or tax basis points are negative THEN the system SHALL raise `ValueError`.
- **REQ-002** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL compute a deterministic 64-character lowercase SHA-256 receipt digest via `build_receipt_digest` for any non-empty tenant and invoice identifier; IF tenant or invoice identifier is blank THEN the system SHALL raise `ValueError`.

## Out of Scope

- Network payment gateways, external currency APIs, or mutable persistence.

## Conformance Matrix

| REQ-ID | Priority | Status | Implementation | Verification Test | Notes |
| :--- | :---: | :---: | :--- | :--- | :--- |
| REQ-001 | MUST | PASS | `src/billing.py:L9` | `tests/test_billing.py:L11` | Deterministic integer billing verified |
| REQ-002 | MUST | PASS | `src/billing.py:L17` | `tests/test_billing.py:L20` | Deterministic SHA-256 receipt digest verified |
