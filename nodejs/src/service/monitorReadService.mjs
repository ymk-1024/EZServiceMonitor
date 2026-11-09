const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const pick = (row, fields) => Object.fromEntries(fields.map(field => [field, row[field] ?? null]));
const stateFields = ['status', 'last_checked_at', 'last_success_at', 'last_failure_at', 'response_time', 'response_code', 'consecutive_failures', 'consecutive_successes', 'manually_recovered_at'];
function monitorData(row) {
    return { ...pick(row, ['uuid', 'name', 'check_type', 'interval', 'enabled', 'created_at', 'edited_at']),
        status: row.enabled ? row.state?.status || 'unknown' : 'paused',
        state: row.state ? pick(row.state, stateFields) : null };
}
function queryValues(query, allowed) {
    if (Object.keys(query).some(key => !allowed.includes(key)) || Object.values(query).some(value => typeof value !== 'string')) fail('Invalid query parameters');
}
function pagination(query) {
    const integer = (value, fallback, min, max) => {
        if (value === undefined) return fallback;
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max) fail('Invalid limit or offset');
        return Number(value);
    };
    return { limit: integer(query.limit, 100, 1, 1000), offset: integer(query.offset, 0, 0, Number.MAX_SAFE_INTEGER) };
}
const pageResult = (data, total, limit, offset) => ({ data, pagination: { total, limit, offset, has_more: offset + data.length < total } });

export function createMonitorReadService(db, monitors) {
    return {
        list(query) {
            queryValues(query, ['limit', 'offset', 'status', 'type', 'q']);
            const { limit, offset } = pagination(query);
            if (query.status !== undefined && !['up', 'warning', 'down', 'unknown', 'paused'].includes(query.status)) fail('Invalid status');
            if (query.type !== undefined && !['pull', 'push'].includes(query.type)) fail('Invalid type');
            if (query.q !== undefined && query.q.length > 200) fail('q must be 200 characters or fewer');
            const rows = monitors.list().map(monitorData).filter(row => (!query.status || row.status === query.status)
                && (!query.type || row.check_type === query.type) && (!query.q || row.name.toLowerCase().includes(query.q.toLowerCase())));
            return pageResult(rows.slice(offset, offset + limit), rows.length, limit, offset);
        },
        get: id => monitorData(monitors.get(id)),
        summary(query) {
            queryValues(query, []);
            const rows = monitors.list().map(monitorData);
            return { total: rows.length, ...Object.fromEntries(['up', 'warning', 'down', 'unknown', 'paused'].map(status => [status, rows.filter(row => row.status === status).length])) };
        },
        history(id, kind, query) {
            queryValues(query, ['limit', 'offset']);
            const { limit, offset } = pagination(query);
            const rows = monitors.history(id, kind, limit, offset);
            const table = kind === 'results' ? 'health_check_results' : 'health_check_incidents';
            const total = db.prepare(`SELECT count(*) n FROM ${table} WHERE check_uuid = ?`).get(id).n;
            const data = rows.map(row => kind === 'incidents' ? pick(row, ['uuid', 'check_uuid', 'started_at', 'resolved_at', 'cause'])
                : { ...pick(row, ['uuid', 'check_uuid', 'status', 'response_time', 'response_code', 'error_message', 'created_at']),
                    metrics: row.response_body ? JSON.parse(row.response_body) : [] });
            return pageResult(data, total, limit, offset);
        },
    };
}
