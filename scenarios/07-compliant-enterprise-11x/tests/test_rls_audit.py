from collections.abc import Callable, Mapping

from src.rls_audit import EventCallback, attach_rls_after_begin, write_audit_log


class _StubSession:
    def __init__(self, info: dict[str, object]) -> None:
        self.info = info


class _StubConnection:
    def __init__(self) -> None:
        self.executed: list[tuple[str, Mapping[str, str]]] = []

    def execute(self, statement: str, params: Mapping[str, str]) -> object:
        self.executed.append((statement, params))
        return None


class _StubEventBus:
    def __init__(self) -> None:
        self.handlers: dict[str, EventCallback] = {}

    def listens_for(
        self, target: object, identifier: str
    ) -> Callable[[EventCallback], EventCallback]:
        _ = target

        def _decorator(fn: EventCallback) -> EventCallback:
            self.handlers[identifier] = fn
            return fn

        return _decorator


def test_write_audit_log() -> None:
    digest = write_audit_log("tenant-a", 1, "0" * 64, "created")
    assert len(digest) == 64


def test_attach_rls_after_begin_sets_config_only_with_tenant() -> None:
    bus = _StubEventBus()
    attach_rls_after_begin(bus, object)
    handler = bus.handlers["after_begin"]

    conn_with_tenant = _StubConnection()
    handler(_StubSession({"tenant_id": "tenant-42"}), object(), conn_with_tenant)
    assert conn_with_tenant.executed == [
        (
            "SELECT set_config('app.current_tenant_id', :tenant_id, true)",
            {"tenant_id": "tenant-42"},
        )
    ]

    conn_empty = _StubConnection()
    handler(_StubSession({}), object(), conn_empty)
    assert conn_empty.executed == []
