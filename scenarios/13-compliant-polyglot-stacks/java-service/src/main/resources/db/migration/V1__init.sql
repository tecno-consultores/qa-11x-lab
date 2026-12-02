CREATE TABLE IF NOT EXISTS ledger_entries (
    id BIGINT PRIMARY KEY,
    checksum VARCHAR(64) NOT NULL
);
