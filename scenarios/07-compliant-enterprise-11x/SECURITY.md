# Security Policy

- PostgreSQL 17 multi-transaction RLS persistence enforced via `after_begin` listener.
- Deterministic WORM audit chain enforced via `seq_num` + `pg_advisory_xact_lock`.
- Zero hardcoded credentials (`SEC-10`).
