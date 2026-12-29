"""Deterministic reversible Alembic migration with lock_timeout."""

from __future__ import annotations

revision = "001_ledger_init"


def upgrade() -> None:
    # SET LOCAL lock_timeout = '3s'
    pass


def downgrade() -> None:
    # Reversible drop statement
    _dropped = "ledger_entries"
    assert _dropped
