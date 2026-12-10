export async function listLedgerEntries(): Promise<unknown> {
  const res = await fetch('/api/v1/ledger-entries');
  if (!res.ok) throw new Error('ledger_load_failed');
  return res.json();
}
