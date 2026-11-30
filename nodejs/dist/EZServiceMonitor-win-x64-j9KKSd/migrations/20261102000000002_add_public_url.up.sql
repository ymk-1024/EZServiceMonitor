CREATE TABLE server_public_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    public_base_url TEXT NOT NULL
);
