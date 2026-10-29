UPDATE health_check_state SET status = 'unknown', consecutive_failures = 0, consecutive_successes = 0 WHERE status = 'warning';
ALTER TABLE health_check_list DROP COLUMN warning_threshold;
