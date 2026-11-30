ALTER TABLE health_check_list ADD COLUMN warning_return_threshold INTEGER NOT NULL DEFAULT 1 CHECK (warning_return_threshold BETWEEN 1 AND 100);
ALTER TABLE health_check_list ADD COLUMN warning_hold_count INTEGER NOT NULL DEFAULT 0 CHECK (warning_hold_count BETWEEN 0 AND 100);
ALTER TABLE health_check_list ADD COLUMN relapse_threshold INTEGER NOT NULL DEFAULT 1 CHECK (relapse_threshold BETWEEN 1 AND 100);
ALTER TABLE health_check_state ADD COLUMN warning_checks INTEGER NOT NULL DEFAULT 0;
ALTER TABLE health_check_state ADD COLUMN manually_recovered_at TEXT;
