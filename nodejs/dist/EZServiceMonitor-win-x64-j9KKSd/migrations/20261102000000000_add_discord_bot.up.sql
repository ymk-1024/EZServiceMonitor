CREATE TABLE discord_bot_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    token_cipher TEXT NOT NULL,
    channel_id TEXT
);
CREATE TABLE discord_bot_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id TEXT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    occurred_at TEXT NOT NULL
);
CREATE TRIGGER discord_incident_open AFTER INSERT ON health_check_incidents
WHEN EXISTS (SELECT 1 FROM discord_bot_settings WHERE channel_id IS NOT NULL)
BEGIN
    INSERT INTO discord_bot_outbox (channel_id, name, kind, occurred_at)
    SELECT s.channel_id, m.name, 'down', NEW.started_at
    FROM discord_bot_settings s, health_check_list m WHERE m.uuid = NEW.check_uuid;
END;
CREATE TRIGGER discord_incident_resolved AFTER UPDATE OF resolved_at ON health_check_incidents
WHEN OLD.resolved_at IS NULL AND NEW.resolved_at IS NOT NULL
AND EXISTS (SELECT 1 FROM discord_bot_settings WHERE channel_id IS NOT NULL)
BEGIN
    INSERT INTO discord_bot_outbox (channel_id, name, kind, occurred_at)
    SELECT s.channel_id, m.name, 'up', NEW.resolved_at
    FROM discord_bot_settings s, health_check_list m WHERE m.uuid = NEW.check_uuid;
END;
