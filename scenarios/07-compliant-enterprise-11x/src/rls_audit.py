import hashlib
from collections.abc import Callable, Mapping
from typing import Protocol


class AsyncSession(Protocol):
    sync_session_class: object
    sync_session: object


class SessionWithInfo(Protocol):
    info: Mapping[str, object]


class DbConnection(Protocol):
    def execute(self, statement: str, params: Mapping[str, str]) -> object: ...


EventCallback = Callable[[SessionWithInfo, object, DbConnection], None]


class EventBus(Protocol):
    def listens_for(
        self, target: object, identifier: str
    ) -> Callable[[EventCallback], EventCallback]: ...


def attach_rls_after_begin(event_bus: EventBus, session_cls: object) -> None:
    @event_bus.listens_for(session_cls, "after_begin")
    def _inject_rls(session: SessionWithInfo, _tx: object, connection: DbConnection) -> None:
        tenant_id = str(session.info.get("tenant_id", ""))
        if tenant_id:
            connection.execute(
                "SELECT set_config('app.current_tenant_id', :tenant_id, true)",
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
