CREATE TABLE users (
    uuid TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE health_check_list (
    uuid TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    check_type TEXT NOT NULL,
    url TEXT,
    interval INTEGER NOT NULL,
    check_items TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    timeout_ms INTEGER NOT NULL DEFAULT 5000,
    failure_threshold INTEGER NOT NULL DEFAULT 3,
    recovery_threshold INTEGER NOT NULL DEFAULT 2,
    retention_days INTEGER NOT NULL DEFAULT 30
    CHECK (retention_days >= 0),
        request_method TEXT NOT NULL DEFAULT 'GET',
    request_headers TEXT NOT NULL DEFAULT '{}'
        CHECK (json_valid(request_headers)),
    request_body TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    edited_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE health_check_results (
    uuid TEXT PRIMARY KEY,
    check_uuid TEXT NOT NULL,
    status TEXT NOT NULL,
    response_time INTEGER,
    response_code INTEGER,
    response_body TEXT,
    error_message TEXT,
    created_at TEXT NOT NULL DEFAULT
        (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (check_uuid)
        REFERENCES health_check_list(uuid)
        ON DELETE CASCADE
);

CREATE TABLE health_check_state (
    check_uuid TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'unknown',
    last_checked_at TEXT,
    last_success_at TEXT,
    last_failure_at TEXT,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    response_time INTEGER,
    response_code INTEGER,
    consecutive_successes INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (check_uuid)
        REFERENCES health_check_list(uuid)
        ON DELETE CASCADE
);

CREATE TABLE health_check_incidents (
    uuid TEXT PRIMARY KEY,
    check_uuid TEXT NOT NULL,
    started_at TEXT NOT NULL,
    resolved_at TEXT,
    cause TEXT,
    FOREIGN KEY (check_uuid)
        REFERENCES health_check_list(uuid)
        ON DELETE CASCADE
);

CREATE TABLE notification_channels (
    uuid TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    config TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE health_check_notifications (
    check_uuid TEXT NOT NULL,
    channel_uuid TEXT NOT NULL,
    PRIMARY KEY (check_uuid, channel_uuid),
    FOREIGN KEY (check_uuid)
        REFERENCES health_check_list(uuid)
        ON DELETE CASCADE,
    FOREIGN KEY (channel_uuid)
        REFERENCES notification_channels(uuid)
        ON DELETE CASCADE
);

CREATE TABLE api_tokens (
    uuid TEXT PRIMARY KEY,
    check_uuid TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT
        (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    expires_at TEXT,
    revoked_at TEXT,
    FOREIGN KEY (check_uuid)
        REFERENCES health_check_list(uuid)
        ON DELETE CASCADE
);

CREATE INDEX idx_health_results_check_time
ON health_check_results(check_uuid, created_at DESC);

CREATE INDEX idx_health_incidents_check_time
ON health_check_incidents(check_uuid, started_at DESC);

CREATE INDEX idx_health_incidents_open
ON health_check_incidents(check_uuid)
WHERE resolved_at IS NULL;