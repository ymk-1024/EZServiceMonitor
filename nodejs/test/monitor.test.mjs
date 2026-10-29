import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { migrate } from '../src/db/migrations.mjs';
import { createMonitorService } from '../src/service/monitorService.mjs';

function setup(options = {}) {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    migrate(db, fileURLToPath(new URL('../migrations/', import.meta.url)), 'up');
    return { db, service: createMonitorService(db, options) };
}
const tokenFrom = url => new URL(url).pathname.split('/').at(-1);

test('pull checks HTTP, thresholds, incidents, recovery, and timeout', async () => {
    let code = 200;
    const target = createServer((req, res) => {
        if (req.url === '/timeout') return;
        res.writeHead(code);
        res.end('healthy');
    });
    target.listen(0, '127.0.0.1');
    await once(target, 'listening');
    const { db, service } = setup();
    try {
        const url = `http://127.0.0.1:${target.address().port}`;
        const monitor = service.create({ name: 'HTTP', url, failure_threshold: 2, recovery_threshold: 2,
            check_items: { expected_status: 200, body_includes: 'healthy' } });
        assert.equal((await service.run(monitor.uuid)).status, 'up');
        code = 500;
        assert.equal((await service.run(monitor.uuid)).status, 'up');
        assert.equal((await service.run(monitor.uuid)).status, 'down');
        await service.run(monitor.uuid);
        assert.equal(service.history(monitor.uuid, 'incidents').length, 1);
        code = 200;
        assert.equal((await service.run(monitor.uuid)).status, 'warning');
        assert.equal((await service.run(monitor.uuid)).status, 'up');
        assert.ok(service.history(monitor.uuid, 'incidents')[0].resolved_at);
        service.update(monitor.uuid, { check_items: { body_includes: 'missing' } });
        await service.run(monitor.uuid);
        assert.equal(service.history(monitor.uuid, 'results')[0].status, 'down');
        service.update(monitor.uuid, { url: url + '/timeout', timeout_ms: 20 });
        const running = service.run(monitor.uuid);
        assert.throws(() => service.run(monitor.uuid), /already running/);
        await running;
        assert.match(service.history(monitor.uuid, 'results')[0].error_message, /timed out/);
        service.update(monitor.uuid, { enabled: false });
        service.update(monitor.uuid, { url, check_items: {}, failure_threshold: 1, recovery_threshold: 1, timeout_ms: 5000 });
        const count = service.history(monitor.uuid, 'results').length;
        service.tick();
        assert.equal(service.history(monitor.uuid, 'results').length, count);
        assert.equal((await service.run(monitor.uuid)).status, 'up');
        assert.equal(service.get(monitor.uuid).enabled, false);
        assert.equal(service.history(monitor.uuid, 'results').length, count + 1);
        service.tick();
        assert.equal(service.history(monitor.uuid, 'results').length, count + 1);
        const pushMonitor = service.create({ name: 'Push', check_type: 'push' }, 'http://localhost');
        await assert.rejects(service.run(pushMonitor.uuid), /Pull monitor required/);
        service.remove(monitor.uuid);
        assert.equal(db.prepare('SELECT count(*) AS n FROM health_check_results').get().n, 0);
        assert.equal(db.prepare('SELECT count(*) AS n FROM health_check_incidents').get().n, 0);
    } finally {
        await service.stop();
        db.close();
        target.closeAllConnections();
        await new Promise(resolve => target.close(resolve));
    }
});

test('push missed heartbeats, restart, token rotation/expiry, pause, and retention', async () => {
    let time = Date.parse('2026-10-29T00:00:00Z');
    const { db, service } = setup({ now: () => time });
    let restarted;
    try {
        const monitor = service.create({ name: 'Agent', check_type: 'push', interval: 10,
            failure_threshold: 2, recovery_threshold: 2, retention_days: 1 }, 'https://monitor.example');
        let token = tokenFrom(monitor.push_url);
        assert.ok(!JSON.stringify(service.list()).includes(token));
        assert.notEqual(db.prepare('SELECT token_hash FROM api_tokens').get().token_hash, token);
        assert.equal(service.push(token).status, 'up');
        time += 10000;
        service.tick();
        service.tick();
        assert.equal(service.get(monitor.uuid).state.consecutive_failures, 1);
        await service.stop();
        restarted = createMonitorService(db, { now: () => time });
        time += 10000;
        restarted.tick();
        assert.equal(restarted.get(monitor.uuid).state.status, 'down');
        assert.equal(restarted.history(monitor.uuid, 'incidents').length, 1);
        assert.equal(restarted.push(token).status, 'warning');
        assert.equal(restarted.push(token).status, 'up');
        assert.ok(restarted.history(monitor.uuid, 'incidents')[0].resolved_at);
        const newToken = tokenFrom(restarted.rotateToken(monitor.uuid, 'https://monitor.example').push_url);
        assert.throws(() => restarted.push(token), /Invalid or expired/);
        token = newToken;
        restarted.update(monitor.uuid, { enabled: false });
        assert.throws(() => restarted.push(token), /disabled/);
        const count = restarted.history(monitor.uuid, 'results').length;
        time += 100000;
        restarted.tick();
        assert.equal(restarted.history(monitor.uuid, 'results').length, count);
        restarted.update(monitor.uuid, { enabled: true });
        restarted.tick();
        assert.equal(restarted.get(monitor.uuid).state.consecutive_failures, 0);
        assert.equal(restarted.push(token, { status: 'down', message: 'disk full' }).consecutive_failures, 1);
        db.prepare('UPDATE api_tokens SET expires_at = ? WHERE revoked_at IS NULL').run(new Date(time).toISOString());
        assert.throws(() => restarted.push(token), /Invalid or expired/);
        time += 2 * 86400000;
        restarted.tick();
        assert.ok(restarted.history(monitor.uuid, 'results').every(row => Date.parse(row.created_at) >= time - 86400000));
        assert.deepEqual(db.pragma('foreign_key_check'), []);
    } finally {
        await service.stop();
        await restarted?.stop();
        db.close();
    }
});

test('reject invalid monitor definitions without modifying the DB', () => {
    const { db, service } = setup();
    try {
        for (const input of [null, {}, { name: 'x', url: 'file:///test' }, { name: 'x', url: 'http://localhost', interval: 0 },
            { name: 'x', check_type: 'push', enabled: 'true' }, { name: 'x', check_type: 'push', check_items: { other: true } }]) {
            assert.throws(() => service.create(input, 'http://localhost'));
        }
        assert.deepEqual(service.list(), []);
        assert.throws(() => service.push('invalid'), /Invalid or expired/);
    } finally { db.close(); }
});




test('JSON preview and typed nested values persist only selected fields', async () => {
    let body = JSON.stringify({ stats: { cpu: -2.5 }, rows: [{ count: 0 }], ok: false, secret: 'private' });
    const { db, service } = setup({ fetcher: async () => new Response(body) });
    const fields = [{ path: ['stats', 'cpu'], type: 'number', title: 'CPU 使用率' }, { path: ['rows', '0', 'count'], type: 'number' }, { path: ['ok'], type: 'boolean' }];
    try {
        const input = { name: 'JSON', url: 'http://localhost/metrics', enabled: false, check_items: { json_fields: fields } };
        assert.equal((await service.preview(input)).json.stats.cpu, -2.5);
        assert.equal(service.list().length, 0);
        const monitor = service.create(input);
        assert.equal(service.get(monitor.uuid).check_items.json_fields[0].title, 'CPU 使用率');
        await service.run(monitor.uuid);
        let stored = JSON.parse(service.history(monitor.uuid, 'results')[0].response_body);
        assert.deepEqual(stored.map(row => row.value), [-2.5, 0, false]);
        assert.ok(!JSON.stringify(stored).includes('private'));
        body = JSON.stringify({ stats: { cpu: '12' }, ok: true });
        await service.run(monitor.uuid);
        const values = service.history(monitor.uuid, 'results').map(row => JSON.parse(row.response_body).map(field => field.value));
        assert.ok(values.some(row => JSON.stringify(row) === '[null,null,true]'));
        body = 'invalid JSON';
        await assert.rejects(service.preview(input), /JSON/);
        await service.run(monitor.uuid);
        assert.ok(service.history(monitor.uuid, 'results').some(row => JSON.parse(row.response_body).every(field => field.value === null)));
        assert.throws(() => service.update(monitor.uuid, { check_items: { json_fields: [{ path: 'bad', type: 'number' }] } }), /json_fields/);
    } finally { await service.stop(); db.close(); }
});


test('warning and failure thresholds escalate separately and recover without duplicate incidents', async () => {
    const { db, service } = setup();
    try {
        const monitor = service.create({ name: 'Thresholds', check_type: 'push', warning_threshold: 2, failure_threshold: 4, recovery_threshold: 2 }, 'http://localhost');
        const token = tokenFrom(monitor.push_url);
        assert.equal(service.push(token).status, 'up');
        const failure = () => service.push(token, { status: 'down' }).status;
        assert.equal(failure(), 'up');
        assert.equal(failure(), 'warning');
        assert.equal(service.history(monitor.uuid, 'incidents').length, 0);
        assert.equal(failure(), 'warning');
        assert.equal(failure(), 'down');
        assert.equal(failure(), 'down');
        assert.equal(service.history(monitor.uuid, 'incidents').length, 1);
        assert.equal(service.push(token).status, 'warning');
        assert.equal(service.history(monitor.uuid, 'incidents')[0].resolved_at, null);
        assert.equal(failure(), 'down');
        assert.equal(service.history(monitor.uuid, 'incidents').length, 1);
        assert.equal(service.push(token).status, 'warning');
        assert.equal(service.push(token).status, 'up');
        assert.ok(service.history(monitor.uuid, 'incidents')[0].resolved_at);
        failure();
        assert.equal(failure(), 'warning');
        assert.equal(service.push(token).status, 'warning');
        assert.equal(service.push(token).status, 'up');
        assert.equal(service.history(monitor.uuid, 'incidents').length, 1);
        for (const warning_threshold of [-1, 1.5, 5, '2']) assert.throws(() => service.update(monitor.uuid, { warning_threshold }), /threshold|しきい値/);
        service.update(monitor.uuid, { warning_threshold: 0 });
        assert.equal(failure(), 'up');
        assert.equal(failure(), 'up');
        service.update(monitor.uuid, { warning_threshold: 4 });
        assert.equal(failure(), 'up');
        assert.equal(failure(), 'down');
    } finally { await service.stop(); db.close(); }
});

test('pull and missed push heartbeats use warning thresholds', async () => {
    let time = Date.parse('2026-10-29T00:00:00Z');
    const { db, service } = setup({ now: () => time, fetcher: async () => new Response('error', { status: 500 }) });
    try {
        const pull = service.create({ name: 'Pull warning', url: 'http://localhost', warning_threshold: 1, failure_threshold: 2 });
        assert.equal((await service.run(pull.uuid)).status, 'warning');
        assert.equal((await service.run(pull.uuid)).status, 'down');
        service.update(pull.uuid, { enabled: false });
        const push = service.create({ name: 'Missed push', check_type: 'push', interval: 10, warning_threshold: 1, failure_threshold: 2 }, 'http://localhost');
        time += 10000; service.tick();
        assert.equal(service.get(push.uuid).state.status, 'warning');
        service.tick();
        assert.equal(service.get(push.uuid).state.consecutive_failures, 1);
        time += 10000; service.tick();
        assert.equal(service.get(push.uuid).state.status, 'down');
    } finally { await service.stop(); db.close(); }
});


test('configurable recovery warning, hold, relapse, and manual recovery preserve telemetry', async () => {
    const { db, service } = setup();
    try {
        const monitor = service.create({ name: 'Recovery controls', check_type: 'push', warning_threshold: 1, failure_threshold: 2,
            warning_return_threshold: 2, warning_hold_count: 3, relapse_threshold: 2, recovery_threshold: 3 }, 'http://localhost');
        const token = tokenFrom(monitor.push_url);
        const bad = () => service.push(token, { status: 'down' }).status;
        const good = () => service.push(token).status;
        assert.equal(bad(), 'warning'); assert.equal(bad(), 'down');
        assert.equal(good(), 'down'); assert.equal(good(), 'warning');
        assert.equal(bad(), 'warning'); assert.equal(bad(), 'down');
        assert.equal(service.history(monitor.uuid, 'incidents').length, 1);
        assert.equal(good(), 'down'); assert.equal(good(), 'warning');
        assert.equal(good(), 'warning'); assert.equal(good(), 'warning'); assert.equal(good(), 'up');
        assert.ok(service.history(monitor.uuid, 'incidents')[0].resolved_at);
        bad(); bad();
        const count = service.history(monitor.uuid, 'results').length;
        const lastChecked = service.get(monitor.uuid).state.last_checked_at;
        service.update(monitor.uuid, { enabled: false });
        const recovered = service.recover(monitor.uuid);
        assert.equal(recovered.status, 'up');
        assert.equal(recovered.consecutive_failures, 0);
        assert.equal(recovered.consecutive_successes, 0);
        assert.equal(recovered.warning_checks, 0);
        assert.ok(recovered.manually_recovered_at);
        assert.equal(recovered.last_checked_at, lastChecked);
        assert.equal(service.history(monitor.uuid, 'results').length, count);
        assert.ok(service.history(monitor.uuid, 'incidents').every(row => row.resolved_at));
        assert.equal(service.get(monitor.uuid).enabled, false);
        assert.throws(() => service.recover('missing'), /not found/);
        for (const input of [{ warning_return_threshold: 0 }, { warning_hold_count: -1 }, { relapse_threshold: 0 }]) assert.throws(() => service.update(monitor.uuid, input), /integer/);
    } finally { await service.stop(); db.close(); }
});


test('pull latency threshold warns without HTTP failures and recovers only on fast responses', async () => {
    let time = Date.parse('2026-10-29T00:00:00Z'), latency = 501, code = 200;
    const { db, service } = setup({ now: () => time, fetcher: async () => { time += latency; return new Response('ok', { status: code }); } });
    try {
        const monitor = service.create({ name: 'Latency', url: 'http://localhost', response_time_warning_ms: 500, warning_threshold: 0, failure_threshold: 1, recovery_threshold: 2 });
        const run = () => service.run(monitor.uuid);
        assert.equal((await run()).status, 'warning');
        assert.equal(service.get(monitor.uuid).state.consecutive_failures, 0);
        assert.equal(service.get(monitor.uuid).state.consecutive_successes, 0);
        assert.equal(service.history(monitor.uuid, 'results')[0].status, 'up');
        assert.equal((await run()).status, 'warning');
        assert.equal(service.history(monitor.uuid, 'incidents').length, 0);
        latency = 500;
        assert.equal((await run()).status, 'warning');
        assert.equal((await run()).status, 'up');
        latency = 501;
        assert.equal((await run()).status, 'warning');
        code = 500;
        assert.equal((await run()).status, 'down');
        code = 200;
        assert.equal((await run()).status, 'down');
        assert.equal(service.history(monitor.uuid, 'incidents').length, 1);
        latency = 20;
        assert.equal((await run()).status, 'warning');
        assert.equal((await run()).status, 'up');
        assert.ok(service.history(monitor.uuid, 'incidents')[0].resolved_at);
        service.update(monitor.uuid, { response_time_warning_ms: 0 });
        latency = 999;
        assert.equal((await run()).status, 'up');
        for (const value of [-1, 300001, 0.5, '500']) assert.throws(() => service.update(monitor.uuid, { response_time_warning_ms: value }), /integer/);
        assert.throws(() => service.create({ name: 'Bad push', check_type: 'push', response_time_warning_ms: 500 }, 'http://localhost'), /Pull/);
    } finally { await service.stop(); db.close(); }
});
