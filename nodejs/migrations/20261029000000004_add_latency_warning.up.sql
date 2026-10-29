ALTER TABLE health_check_list ADD COLUMN response_time_warning_ms INTEGER NOT NULL DEFAULT 0 CHECK (response_time_warning_ms BETWEEN 0 AND 300000);
