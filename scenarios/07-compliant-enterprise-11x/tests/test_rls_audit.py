from src.rls_audit import write_audit_log


def test_write_audit_log() -> None:
    digest = write_audit_log("tenant-a", 1, "0" * 64, "created")
    assert len(digest) == 64
