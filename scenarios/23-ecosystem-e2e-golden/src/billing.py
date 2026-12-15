# SPDX-License-Identifier: MIT
"""Deterministic billing calculations for ecosystem-e2e-golden."""

from __future__ import annotations

import hashlib


def compute_invoice_total(subtotal_cents: int, tax_bps: int) -> int:
    """Compute integer invoice total in cents from subtotal and tax basis points (REQ-001)."""
    if subtotal_cents < 0 or tax_bps < 0:
        raise ValueError("subtotal_cents and tax_bps must be non-negative")
    tax_cents = (subtotal_cents * tax_bps) // 10_000
    return subtotal_cents + tax_cents


def build_receipt_digest(tenant_id: str, invoice_id: str, total_cents: int) -> str:
    """Compute canonical SHA-256 receipt digest for tenant invoice auditability (REQ-002)."""
    tenant_clean = tenant_id.strip()
    invoice_clean = invoice_id.strip()
    if not tenant_clean or not invoice_clean:
        raise ValueError("tenant_id and invoice_id must be non-empty")
    if total_cents < 0:
        raise ValueError("total_cents must be non-negative")
    payload = f"{tenant_clean}:{invoice_clean}:{total_cents}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()
