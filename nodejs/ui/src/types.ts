export interface JsonField { title?: string; path: string[]; type: 'number' | 'string' | 'boolean' }
export interface JsonValue extends JsonField { value: number | string | boolean | null }
export type Status = 'up' | 'warning' | 'down' | 'unknown';
export interface MonitorState {
  check_uuid: string;
  status: Status;
  last_checked_at: string | null;
  last_success_at: string | null;
  last_failure_at: string | null;
  warning_checks: number;
  manually_recovered_at: string | null;
  consecutive_failures: number;
  consecutive_successes: number;
  response_time: number | null;
  response_code: number | null;
}
export interface MonitorInput {
  name: string;
  check_type: 'pull' | 'push';
  url: string | null;
  interval: number;
  enabled: boolean;
  timeout_ms: number;
  response_time_warning_ms: number;
  warning_return_threshold: number;
  warning_hold_count: number;
  relapse_threshold: number;
  warning_threshold: number;
  failure_threshold: number;
  recovery_threshold: number;
  retention_days: number;
  request_method: string;
  request_headers: Record<string, string>;
  request_body: string | null;
  check_items: { expected_status?: number; body_includes?: string; json_fields?: JsonField[] };
}
export interface Monitor extends MonitorInput {
  uuid: string;
  created_at: string;
  edited_at: string;
  state: MonitorState | null;
  push_url?: string;
}
export interface CheckResult {
  uuid: string;
  check_uuid: string;
  status: 'up' | 'down';
  response_time: number | null;
  response_code: number | null;
  response_body: string | null;
  error_message: string | null;
  created_at: string;
}
export interface Incident {
  uuid: string;
  check_uuid: string;
  started_at: string;
  resolved_at: string | null;
  cause: string | null;
}
