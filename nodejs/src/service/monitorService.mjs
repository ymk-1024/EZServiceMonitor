import { createHash, randomBytes, randomUUID } from 'node:crypto';

const hash = value => createHash('sha256').update(value).digest('hex');
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);

function extractValues(json, fields) {
    return JSON.stringify(fields.map(field => {
        let value = json;
        for (const key of field.path) value = value !== null && typeof value === 'object' && Object.hasOwn(value, key) ? value[key] : undefined;
        return { path: field.path, type: field.type, value: typeof value === field.type && (field.type !== 'number' || Number.isFinite(value)) ? value : null };
    }));
}

export function createMonitorService(db, { now = () => Date.now(), fetcher = fetch } = {}) {
    const active = new Map();
    const controllers = new Set();
    let timer;
    let stopping = false;
    let lastCleanup = 0;
    const timestamp = () => new Date(now()).toISOString();
    const raw = id => db.prepare('SELECT * FROM health_check_list WHERE uuid = ?').get(id)
        || fail('Monitor not found', 404);
    const state = id => db.prepare('SELECT * FROM health_check_state WHERE check_uuid = ?').get(id);
    const view = row => ({ ...row, enabled: Boolean(row.enabled),
        check_items: JSON.parse(row.check_items), request_headers: JSON.parse(row.request_headers), state: state(row.uuid) });

    function validate(input, previous) {
        if (!object(input)) fail('JSON object required');
        const allowed = ['name', 'check_type', 'url', 'interval', 'enabled', 'timeout_ms', 'response_time_warning_ms', 'warning_threshold', 'failure_threshold',
            'recovery_threshold', 'warning_return_threshold', 'warning_hold_count', 'relapse_threshold', 'retention_days', 'request_method', 'request_headers', 'request_body', 'check_items'];
        if (Object.keys(input).some(key => !allowed.includes(key))) fail('Unknown monitor field');
        const row = { name: '', check_type: 'pull', url: null, interval: 60, enabled: true, timeout_ms: 5000, response_time_warning_ms: 0,
            warning_return_threshold: 1, warning_hold_count: 0, relapse_threshold: 1, warning_threshold: 0, failure_threshold: 3, recovery_threshold: 2, retention_days: 30, request_method: 'GET',
            request_headers: {}, request_body: null, check_items: {}, ...previous, ...input };
        if (typeof row.name !== 'string' || !row.name.trim() || row.name.length > 200) fail('name is required (max 200 characters)');
        if (!['pull', 'push'].includes(row.check_type)) fail('check_type must be pull or push');
        if (previous && row.check_type !== previous.check_type) fail('check_type cannot be changed');
        for (const [key, min, max] of [['response_time_warning_ms', 0, 300000], ['interval', 1, 86400], ['timeout_ms', 1, 300000],
            ['warning_return_threshold', 1, 100], ['warning_hold_count', 0, 100], ['relapse_threshold', 1, 100], ['warning_threshold', 0, 100], ['failure_threshold', 1, 100], ['recovery_threshold', 1, 100], ['retention_days', 0, 36500]]) {
            if (!Number.isInteger(row[key]) || row[key] < min || row[key] > max) fail(`${key} must be an integer between ${min} and ${max}`);
        }
        if (row.check_type === 'push' && row.response_time_warning_ms !== 0) fail('応答時間の警告しきい値は Pull 監視専用です。');
        if (row.warning_threshold > row.failure_threshold) fail('警告しきい値は障害しきい値以下で指定してください。');
        if (typeof row.enabled !== 'boolean') fail('enabled must be boolean');
        if (row.check_type === 'pull') {
            let url;
            try { url = new URL(row.url); } catch { fail('pull requires an HTTP(S) url'); }
            if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) fail('Use an HTTP(S) url without credentials');
        } else if (row.url !== null) fail('push monitors do not accept url');
        if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(row.request_method)) fail('Unsupported request_method');
        if (!object(row.request_headers) || Object.values(row.request_headers).some(value => typeof value !== 'string')) fail('request_headers must contain string values');
        try { new Headers(row.request_headers); } catch { fail('Invalid request_headers'); }
        if (row.request_body !== null && typeof row.request_body !== 'string') fail('request_body must be a string or null');
        if (['GET', 'HEAD'].includes(row.request_method) && row.request_body !== null) fail('GET/HEAD cannot have request_body');
        if (!object(row.check_items) || Object.keys(row.check_items).some(key => !['expected_status', 'body_includes', 'json_fields'].includes(key))) fail('Unsupported check_items');
        const { expected_status, body_includes } = row.check_items;
        if (expected_status !== undefined && (!Number.isInteger(expected_status) || expected_status < 100 || expected_status > 599)) fail('expected_status must be 100..599');
        if (body_includes !== undefined && (typeof body_includes !== 'string' || body_includes.length > 65536)) fail('body_includes must be a string (max 65536 characters)');
        const fields = row.check_items.json_fields;
        if (fields !== undefined && (!Array.isArray(fields) || fields.length > 30 || fields.some(field =>
            !object(field) || !Array.isArray(field.path) || field.path.length > 32 || field.path.some(key => typeof key !== 'string' || key.length > 500)
            || (field.title !== undefined && (typeof field.title !== 'string' || field.title.length > 200))
            || !['number', 'string', 'boolean'].includes(field.type)))) fail('Invalid json_fields');
        if (fields && new Set(fields.map(field => JSON.stringify(field.path))).size !== fields.length) fail('Duplicate JSON paths');
        return Object.fromEntries(allowed.map(key => [key, row[key]]));
    }

    function issueToken(id, baseUrl) {
        const token = randomBytes(32).toString('hex');
        db.prepare('UPDATE api_tokens SET revoked_at = ? WHERE check_uuid = ? AND revoked_at IS NULL').run(timestamp(), id);
        db.prepare('INSERT INTO api_tokens (uuid, check_uuid, token_hash) VALUES (?, ?, ?)').run(randomUUID(), id, hash(token));
        return new URL(`/api/push/${token}`, baseUrl).href;
    }

    const create = db.transaction((input, baseUrl) => {
        const row = validate(input);
        const id = randomUUID();
        const values = { ...row, uuid: id, enabled: Number(row.enabled), check_items: JSON.stringify(row.check_items),
            request_headers: JSON.stringify(row.request_headers), created_at: timestamp(), edited_at: timestamp() };
        const keys = Object.keys(values);
        db.prepare(`INSERT INTO health_check_list (${keys.map(key => `"${key}"`).join(',')}) VALUES (${keys.map(key => `@${key}`).join(',')})`).run(values);
        db.prepare('INSERT INTO health_check_state (check_uuid) VALUES (?)').run(id);
        return { ...view(raw(id)), ...(row.check_type === 'push' ? { push_url: issueToken(id, baseUrl) } : {}) };
    });

    function update(id, input) {
        if (active.has(id)) fail('Monitor is currently running; retry shortly', 409);
        return db.transaction(() => {
            const previous = raw(id);
            const row = validate(input, { ...previous, enabled: Boolean(previous.enabled),
                check_items: JSON.parse(previous.check_items), request_headers: JSON.parse(previous.request_headers) });
            const values = { ...row, uuid: id, enabled: Number(row.enabled), check_items: JSON.stringify(row.check_items),
                request_headers: JSON.stringify(row.request_headers), edited_at: timestamp() };
            db.prepare(`UPDATE health_check_list SET ${Object.keys(values).filter(key => key !== 'uuid').map(key => `"${key}" = @${key}`).join(',')} WHERE uuid = @uuid`).run(values);
            // On resume, give push clients a full interval to send a heartbeat.
            if (!previous.enabled && row.enabled) {
                db.prepare('UPDATE health_check_state SET last_checked_at = ?, consecutive_failures = 0, consecutive_successes = 0, warning_checks = 0 WHERE check_uuid = ?').run(timestamp(), id);
            }
            return view(raw(id));
        })();
    }

    const record = db.transaction((id, result, allowDisabled = false) => {
        const monitor = raw(id);
        if (!monitor.enabled && !allowDisabled) fail('Monitor is disabled', 409);
        const previous = state(id) || { status: 'unknown', consecutive_failures: 0, consecutive_successes: 0 };
        const success = result.status === 'up';
        const slow = success && monitor.check_type === 'pull' && monitor.response_time_warning_ms > 0
            && typeof result.response_time === 'number' && result.response_time > monitor.response_time_warning_ms;
        const failures = success ? 0 : previous.consecutive_failures + 1;
        const successes = success && !slow ? previous.consecutive_successes + 1 : 0;
        const openIncident = db.prepare('SELECT uuid FROM health_check_incidents WHERE check_uuid = ? AND resolved_at IS NULL LIMIT 1').get(id);
        let status = previous.status;
        let warningChecks = previous.status === 'warning' ? (previous.warning_checks || 0) + 1 : 0;
        if (!success) {
            if (openIncident ? failures >= monitor.relapse_threshold : failures >= monitor.failure_threshold) status = 'down';
            else if (previous.status !== 'down' && monitor.warning_threshold > 0 && failures >= monitor.warning_threshold) status = 'warning';
        } else if (slow) {
            status = previous.status === 'down' ? 'down' : 'warning';
        } else if (previous.status === 'down') {
            if (successes >= monitor.warning_return_threshold) {
                status = monitor.warning_hold_count === 0 && successes >= monitor.recovery_threshold ? 'up' : 'warning';
            }
        } else if (previous.status === 'warning') {
            if (successes >= monitor.recovery_threshold && warningChecks >= monitor.warning_hold_count) status = 'up';
        } else status = 'up';
        if (status !== 'warning') warningChecks = 0;
        const at = timestamp();
        db.prepare(`INSERT INTO health_check_results
            (uuid, check_uuid, status, response_time, response_code, response_body, error_message, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), id, result.status, result.response_time ?? null,
            result.response_code ?? null, result.response_body ?? null, result.error_message ?? null, at);
        db.prepare(`INSERT INTO health_check_state (check_uuid, status, last_checked_at, last_success_at, last_failure_at,
            consecutive_failures, consecutive_successes, response_time, response_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(check_uuid) DO UPDATE SET status=excluded.status, last_checked_at=excluded.last_checked_at,
            last_success_at=excluded.last_success_at, last_failure_at=excluded.last_failure_at,
            consecutive_failures=excluded.consecutive_failures, consecutive_successes=excluded.consecutive_successes,
            response_time=excluded.response_time, response_code=excluded.response_code`).run(id, status, at,
            success ? at : previous.last_success_at ?? null, success ? previous.last_failure_at ?? null : at,
            failures, successes, result.response_time ?? null, result.response_code ?? null);
        db.prepare('UPDATE health_check_state SET warning_checks = ? WHERE check_uuid = ?').run(warningChecks, id);
        if (status === 'down' && !openIncident) {
            db.prepare('INSERT INTO health_check_incidents (uuid, check_uuid, started_at, cause) VALUES (?, ?, ?, ?)')
                .run(randomUUID(), id, at, result.error_message || 'Reported down');
        } else if (status === 'up' && openIncident) {
            db.prepare('UPDATE health_check_incidents SET resolved_at = ? WHERE check_uuid = ? AND resolved_at IS NULL').run(at, id);
        }
        return state(id);
    });

    async function performPull(id, previewMonitor) {
        const monitor = previewMonitor || raw(id);
        if (monitor.check_type !== 'pull') fail('Pull monitor required', 409);
        const controller = new AbortController();
        controllers.add(controller);
        const timeout = setTimeout(() => controller.abort(), monitor.timeout_ms);
        const started = now();
        let result;
        try {
            const response = await fetcher(monitor.url, { method: monitor.request_method,
                headers: JSON.parse(monitor.request_headers), body: monitor.request_body ?? undefined,
                signal: controller.signal, redirect: 'error' });
            const chunks = [];
            let size = 0;
            if (response.body) {
                for await (const chunk of response.body) {
                    size += chunk.length;
                    if (size > 65536) { controller.abort(); throw new Error('Response body exceeds 64 KiB'); }
                    chunks.push(chunk);
                }
            }
            const body = Buffer.concat(chunks).toString('utf8');
            const items = JSON.parse(monitor.check_items);
            const ok = (items.expected_status === undefined ? response.ok : response.status === items.expected_status)
                && (items.body_includes === undefined || body.includes(items.body_includes));
            result = { status: ok ? 'up' : 'down', response_code: response.status,
                error_message: ok ? null : 'HTTP status or response body did not match', response_time: Math.max(0, now() - started) };
            if (previewMonitor) {
                try { return { json: JSON.parse(body), response_code: response.status }; }
                catch { fail('レスポンスは有効な JSON ではありません。'); }
            }
            const fields = items.json_fields || [];
            if (fields.length) {
                let json;
                try { json = JSON.parse(body); } catch { /* Missing values are recorded explicitly. */ }
                result.response_body = extractValues(json, fields);
            }
        } catch (error) {
            if (previewMonitor) throw error;
            result = { status: 'down', response_time: Math.max(0, now() - started),
                error_message: controller.signal.aborted ? 'Request timed out or response exceeded limit' : error.message.slice(0, 1000) };
        } finally { clearTimeout(timeout); controllers.delete(controller); }
        if (stopping) return null;
        return record(id, result, true);
    }

    function run(id) {
        if (stopping) fail('Monitor service is stopping', 503);
        if (active.has(id)) fail('Monitor is already running', 409);
        if (active.size >= 8) fail('Concurrent check limit reached; retry shortly', 409);
        const task = performPull(id).finally(() => active.delete(id));
        active.set(id, task);
        return task;
    }

    const push = db.transaction((token, input = {}) => {
        if (!object(input)) fail('JSON object required');
        if (Buffer.byteLength(JSON.stringify(input)) > 65536) fail('Push payload exceeds 64 KiB', 413);
        const status = input.status ?? 'up';
        if (!['up', 'down'].includes(status)) fail('status must be up or down');
        if (input.message !== undefined && (typeof input.message !== 'string' || input.message.length > 1000)) fail('message must be a string (max 1000 characters)');
        const entry = db.prepare(`SELECT * FROM api_tokens WHERE token_hash = ? AND revoked_at IS NULL
            AND (expires_at IS NULL OR julianday(expires_at) > julianday(?))`).get(hash(token), timestamp());
        if (!entry) fail('Invalid or expired push token', 401);
        const monitor = raw(entry.check_uuid);
        if (monitor.check_type !== 'push') fail('Push monitor required', 409);
        const fields = JSON.parse(monitor.check_items).json_fields || [];
        return record(monitor.uuid, { status, error_message: status === 'down' ? input.message || 'Reported down' : null,
            response_body: fields.length && Object.keys(input).length ? extractValues(input, fields) : null });
    });

    function tick() {
        if (stopping) return;
        const monitors = db.prepare(`SELECT m.* FROM health_check_list m
            LEFT JOIN health_check_state s ON s.check_uuid = m.uuid
            WHERE m.enabled = 1 ORDER BY COALESCE(s.last_checked_at, ''), m.uuid`).all();
        for (const monitor of monitors) {
            const current = state(monitor.uuid);
            const last = Date.parse(current?.last_checked_at || monitor.created_at);
            if (monitor.check_type === 'pull') {
                if (active.size < 8 && !active.has(monitor.uuid) && (!current?.last_checked_at || now() - last >= monitor.interval * 1000)) {
                    run(monitor.uuid).catch(error => console.error('Pull check failed:', error.message));
                }
            } else if (monitor.check_type === 'push' && now() - last >= monitor.interval * 1000) {
                record(monitor.uuid, { status: 'down', error_message: 'Push heartbeat missed' });
            }
        }
        if (now() - lastCleanup >= 3600000) {
            db.transaction(() => {
                for (const monitor of db.prepare('SELECT * FROM health_check_list WHERE retention_days > 0').all()) {
                    const cutoff = new Date(now() - monitor.retention_days * 86400000).toISOString();
                    db.prepare('DELETE FROM health_check_results WHERE check_uuid = ? AND created_at < ?').run(monitor.uuid, cutoff);
                    db.prepare('DELETE FROM health_check_incidents WHERE check_uuid = ? AND resolved_at IS NOT NULL AND resolved_at < ?').run(monitor.uuid, cutoff);
                }
            })();
            lastCleanup = now();
        }
    }

    return {
        create, update, push, run, tick,
        recover(id) {
            if (active.has(id)) fail('Monitor is currently running; retry shortly', 409);
            return db.transaction(() => {
                raw(id);
                const at = timestamp();
                db.prepare("UPDATE health_check_state SET status = 'up', consecutive_failures = 0, consecutive_successes = 0, warning_checks = 0, manually_recovered_at = ? WHERE check_uuid = ?").run(at, id);
                db.prepare('UPDATE health_check_incidents SET resolved_at = ? WHERE check_uuid = ? AND resolved_at IS NULL').run(at, id);
                return state(id);
            })();
        },
        async preview(input) {
            const row = validate(input);
            if (row.check_type !== 'pull') fail('Pull monitor required', 409);
            return performPull(null, { ...row, request_headers: JSON.stringify(row.request_headers), check_items: JSON.stringify(row.check_items) });
        },
        list: () => db.prepare('SELECT * FROM health_check_list ORDER BY created_at, uuid').all().map(view),
        get: id => view(raw(id)),
        remove(id) {
            if (active.has(id)) fail('Monitor is currently running; retry shortly', 409);
            raw(id);
            db.prepare('DELETE FROM health_check_list WHERE uuid = ?').run(id);
        },
        rotateToken(id, baseUrl) {
            if (raw(id).check_type !== 'push') fail('Push monitor required', 409);
            return db.transaction(() => ({ push_url: issueToken(id, baseUrl) }))();
        },
        history(id, kind, limit = 100, offset = 0) {
            raw(id);
            if (!Number.isInteger(limit) || limit < 1 || limit > 1000 || !Number.isInteger(offset) || offset < 0) fail('Invalid limit or offset');
            const table = kind === 'incidents' ? 'health_check_incidents' : 'health_check_results';
            const column = kind === 'incidents' ? 'started_at' : 'created_at';
            return db.prepare(`SELECT * FROM ${table} WHERE check_uuid = ? ORDER BY ${column} DESC, uuid DESC LIMIT ? OFFSET ?`).all(id, limit, offset);
        },
        start() {
            if (timer) return;
            const safeTick = () => { try { tick(); } catch (error) { console.error('Monitor scheduler failed:', error.message); } };
            safeTick();
            timer = setInterval(safeTick, 1000);
        },
        async stop() {
            stopping = true;
            clearInterval(timer);
            for (const controller of controllers) controller.abort();
            await Promise.allSettled([...active.values()]);
        },
    };
}
