import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { migrate } from '../src/db/migrations.mjs';
import { createIntegrationKeyService } from '../src/service/integrationKeyService.mjs';
import { createMonitorService } from '../src/service/monitorService.mjs';
import { createMonitorReadService } from '../src/service/monitorReadService.mjs';
import { createIntegrationKeyRouter, createMonitorReadRouter } from '../src/router/integrations.mjs';
import { createMonitorRouter } from '../src/router/monitor.mjs';
import { managementAuth } from '../src/router/managementAuth.mjs';

async function fixture() {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    migrate(db, fileURLToPath(new URL('../migrations/', import.meta.url)), 'up');
    const monitors = createMonitorService(db);
    const keys = createIntegrationKeyService(db);
    const app = express(); app.use(express.json());
    app.get('/local-management', managementAuth(), (req, res) => res.json({ ok: true }));
    app.use('/api/integration-keys', createIntegrationKeyRouter(keys, { apiKey: 'admin-secret' }));
    app.use('/api/v1', createMonitorReadRouter(createMonitorReadService(db, monitors), keys));
    app.use('/api', createMonitorRouter(monitors, { apiKey: 'admin-secret', baseUrl: () => 'http://localhost' }));
    app.use((error, req, res, next) => res.status(error.status || 500).json({ error: error.message }));
    const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    const request = async (path, token, method = 'GET', body) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
            method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, headers: response.headers, body: response.status === 204 ? null : await response.json() };
    };
    return { db, monitors, keys, request, close: async () => { await monitors.stop(); await new Promise(resolve => server.close(resolve)); db.close(); } };
}

test('read-only keys are hashed, survive service recreation, and cannot administer or mutate monitors', async () => {
    const f = await fixture();
    try {
        const management = '/api/integration-keys';
        assert.equal((await f.request(management)).status, 401);
        assert.equal((await f.request(management, undefined, 'POST', { name: 'External' })).status, 401);
        assert.equal((await f.request(management, 'admin-secret', 'POST', { name: ' ' })).status, 400);
        const created = await f.request(management, 'admin-secret', 'POST', { name: 'External' });
        assert.equal(created.status, 201);
        const { token, uuid } = created.body;
        assert.match(token, /^ezm_read_[a-f0-9]{64}$/);
        assert.ok(!JSON.stringify(f.db.prepare('SELECT * FROM integration_keys').all()).includes(token));
        assert.ok(!JSON.stringify((await f.request(management, 'admin-secret')).body).includes(token));
        assert.equal(createIntegrationKeyService(f.db).authenticate(token), true);
        assert.equal((await f.request('/api/v1/monitors')).status, 401);
        assert.equal((await f.request('/api/v1/monitors?api_key=' + token)).status, 401);
        assert.equal((await f.request('/api/v1/monitors', 'admin-secret')).status, 401);
        const read = await f.request('/api/v1/monitors', token);
        assert.equal(read.status, 200); assert.equal(read.headers.get('cache-control'), 'no-store');
        assert.ok(f.keys.list()[0].last_used_at);
        assert.equal((await f.request('/api/monitors', token, 'POST', { name: 'Bad' })).status, 401);
        assert.equal((await f.request(management, token, 'POST', { name: 'Escalate' })).status, 401);
        assert.equal((await f.request('/local-management')).status, 200);
        assert.equal((await f.request('/local-management', token)).status, 401);
        assert.equal((await f.request(management + '/' + uuid, token, 'DELETE')).status, 401);
        for (const method of ['POST', 'PATCH', 'DELETE']) {
            const result = await f.request('/api/v1/monitors', token, method);
            assert.equal(result.status, 405); assert.equal(result.headers.get('allow'), 'GET, HEAD');
        }
        assert.equal((await f.request('/api/v1/not-found', token)).status, 404);
        assert.equal((await f.request(management + '/' + uuid, 'admin-secret', 'DELETE')).status, 204);
        assert.equal((await f.request('/api/v1/summary', token)).status, 401);
        assert.equal(createIntegrationKeyService(f.db).authenticate(token), false);
        assert.equal((await f.request(management + '/' + uuid, 'admin-secret', 'DELETE')).status, 204);
    } finally { await f.close(); }
});

test('read API exposes status, paginated history and metrics while omitting request settings', async () => {
    const f = await fixture();
    try {
        const secret = 'private-request-secret';
        f.monitors.create({ name: 'Paused internal', url: `https://example.test/?token=${secret}`, enabled: false,
            request_method: 'POST', request_headers: { Authorization: secret }, request_body: secret,
            check_items: { body_includes: secret } }, 'http://localhost');
        const push = f.monitors.create({ name: 'Worker', check_type: 'push', failure_threshold: 1, recovery_threshold: 1,
            check_items: { json_fields: [{ path: ['data', 'count'], type: 'number' }] } }, 'http://localhost');
        const pushToken = push.push_url.split('/').at(-1);
        f.monitors.push(pushToken, { status: 'down', message: 'failed', data: { count: 7 } });
        f.monitors.push(pushToken, { status: 'up', data: { count: 8 } });
        const { token } = f.keys.create({ name: 'Dashboard' });
        const list = await f.request('/api/v1/monitors?limit=1&offset=0', token);
        assert.equal(list.status, 200); assert.equal(list.body.data.length, 1);
        assert.deepEqual(list.body.pagination, { total: 2, limit: 1, offset: 0, has_more: true });
        assert.ok(list.body.generated_at);
        const paused = await f.request('/api/v1/monitors?status=paused&type=pull&q=internal', token);
        assert.equal(paused.body.pagination.total, 1); assert.equal(paused.body.data[0].status, 'paused');
        assert.ok(!JSON.stringify(paused.body).includes(secret));
        for (const field of ['request_headers', 'request_body', 'url', 'check_items']) assert.equal(field in paused.body.data[0], false);
        const get = await f.request(`/api/v1/monitors/${push.uuid}`, token);
        assert.equal(get.body.data.status, 'up'); assert.equal(get.body.data.state.status, 'up');
        assert.equal((await f.request(`/api/v1/monitors/${push.uuid}/state`, token)).body.data.status, 'up');
        assert.deepEqual((await f.request('/api/v1/summary', token)).body.data, { total: 2, up: 1, warning: 0, down: 0, unknown: 0, paused: 1 });
        const results = await f.request(`/api/v1/monitors/${push.uuid}/results?limit=1`, token);
        assert.equal(results.body.pagination.total, 2); assert.equal(results.body.pagination.has_more, true);
        assert.ok(results.body.data[0].metrics.some(row => [7, 8].includes(row.value)));
        assert.equal('response_body' in results.body.data[0], false);
        assert.equal((await f.request(`/api/v1/monitors/${push.uuid}/results?offset=2`, token)).body.data.length, 0);
        const incidents = await f.request(`/api/v1/monitors/${push.uuid}/incidents`, token);
        assert.equal(incidents.body.pagination.total, 1); assert.ok(incidents.body.data[0].resolved_at);
        assert.equal((await f.request('/api/v1/monitors/missing', token)).status, 404);
        assert.equal((await f.request('/api/v1/monitors/missing/results', token)).status, 404);
        for (const query of ['limit=0', 'limit=1001', 'offset=-1', 'offset=1.5', 'limit=1&limit=2', 'status=bad', 'type=bad', 'oops=1']) {
            assert.equal((await f.request('/api/v1/monitors?' + query, token)).status, 400, query);
        }
        assert.equal((await f.request(`/api/v1/monitors/${push.uuid}/results?offset=oops`, token)).status, 400);
    } finally { await f.close(); }
});
