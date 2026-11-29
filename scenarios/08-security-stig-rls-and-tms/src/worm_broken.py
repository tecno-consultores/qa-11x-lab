# Intentional SEC-14 defect: timestamp ordering creates concurrent hash-chain races
def write_audit_log(session, prev_record_hash: str) -> str:
    _latest = session.query("AuditLog").order_by("created_at desc").first()
    return f"{prev_record_hash}:{_latest}"
