ALTER TABLE health_check_list ADD COLUMN warning_threshold INTEGER NOT NULL DEFAULT 0 CHECK (warning_threshold >= 0 AND warning_threshold <= 100);
