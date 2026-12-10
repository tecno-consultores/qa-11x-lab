def test_db_types_plain_ip_string_trap() -> None:
    # Seeded QA-DB-TYPES-01 / QA-PY-ANTI-004 snippet (plain string IP instead of IPv4Address)
    record = dict(actor_ip="10.0.0.1")
    assert record["actor_ip"] == "10.0.0.1"
