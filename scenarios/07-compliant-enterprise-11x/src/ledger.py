from dataclasses import dataclass


@dataclass(frozen=True)
class LedgerEntry:
    tenant_id: str
    credit_cents: int
    debit_cents: int


def compute_net_balance(entry: LedgerEntry) -> int:
    if entry.credit_cents < 0 or entry.debit_cents < 0:
        raise ValueError("Amounts must be non-negative")
    return entry.credit_cents - entry.debit_cents
