CREATE TABLE vulnerability_projects (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, filename TEXT NOT NULL,
 inventory TEXT NOT NULL, findings TEXT NOT NULL DEFAULT '[]',
 scanned_at TEXT, attempted_at TEXT, error TEXT, created_at TEXT NOT NULL
);
CREATE TABLE vulnerability_notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 project_id TEXT NOT NULL REFERENCES vulnerability_projects(id) ON DELETE CASCADE,
 finding_key TEXT NOT NULL, content TEXT NOT NULL, sent_at TEXT,
 UNIQUE(project_id, finding_key)
);
