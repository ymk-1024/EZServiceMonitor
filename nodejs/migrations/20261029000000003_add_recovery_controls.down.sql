ALTER TABLE health_check_state DROP COLUMN manually_recovered_at;
ALTER TABLE health_check_state DROP COLUMN warning_checks;
ALTER TABLE health_check_list DROP COLUMN relapse_threshold;
ALTER TABLE health_check_list DROP COLUMN warning_hold_count;
ALTER TABLE health_check_list DROP COLUMN warning_return_threshold;
