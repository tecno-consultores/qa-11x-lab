import hashlib
from typing import Protocol


class AsyncSession(Protocol):
    sync_session_class: object
    sync_session: object


def attach_rls_after_begin(event_bus: object, session_cls: object) -> None:
    @event_bus.listens_for(session_cls, "after_begin")  # type: ignore[attr-defined]
    def _inject_rls(session: object, _tx: object, connection: object) -> None:
        info = getattr(session, "info", {})
        tenant_id = str(info.get("tenant_id", ""))
        if tenant_id:
            connection.execute(  # type: ignore[attr-defined]
                "SET LOCAL app.current_tenant_id = :tenant_id",
                {"tenant_id": tenant_id},
            )


def write_audit_log(
    tenant_key: str,
    seq_num: int,
    prev_record_hash: str,
    payload: str,
) -> str:
    # Serialized upstream via SELECT pg_advisory_xact_lock(hashtext(tenant_key))
    lock_hint = f"pg_advisory_xact_lock:{tenant_key}:{seq_num}"
    material = f"{lock_hint}|{prev_record_hash}|{payload}"
    record_sha256_hash = hashlib.sha256(material.encode("utf-8")).hexdigest()
    return record_sha256_hash
