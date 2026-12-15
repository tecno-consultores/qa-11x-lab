# SPDX-License-Identifier: MIT
"""Unit and contract tests for ecosystem-e2e-golden billing service."""

from __future__ import annotations

import pytest

from src.billing import build_receipt_digest, compute_invoice_total


def test_compute_invoice_total_req001() -> None:
    """REQ-001: computes deterministic integer invoice totals and rejects negative inputs."""
    assert compute_invoice_total(10_000, 1600) == 11_600
    assert compute_invoice_total(0, 0) == 0
    with pytest.raises(ValueError, match="non-negative"):
        compute_invoice_total(-1, 500)
    with pytest.raises(ValueError, match="non-negative"):
        compute_invoice_total(100, -10)


def test_build_receipt_digest_req002() -> None:
    """REQ-002: computes deterministic 64-hex SHA-256 receipt digests and rejects blanks."""
    digest_a = build_receipt_digest("tenant-alpha", "inv-001", 11_600)
    digest_b = build_receipt_digest("tenant-alpha", "inv-001", 11_600)
    assert digest_a == digest_b
    assert len(digest_a) == 64
    with pytest.raises(ValueError, match="non-empty"):
        build_receipt_digest("   ", "inv-001", 100)
    with pytest.raises(ValueError, match="non-empty"):
        build_receipt_digest("tenant-alpha", "", 100)
    with pytest.raises(ValueError, match="non-negative"):
        build_receipt_digest("tenant-alpha", "inv-001", -1)
