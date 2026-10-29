-- Table for checking database initialization and migration execution.
CREATE TABLE migration_test (
    id INTEGER PRIMARY KEY,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO migration_test (message) VALUES ('SQLite migration is working');
