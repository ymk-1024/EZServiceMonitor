import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

test('Rust-compatible routes and existing API with SQLite initialization', { timeout: 15000 }, async () => {
    const directory = mkdtempSync(join(tmpdir(), 'ez-server-'));
    const databasePath = join(directory, 'test.sqlite');
    const child = spawn(process.execPath, ['server.mjs'], {
        cwd: fileURLToPath(new URL('../', import.meta.url)),
        env: { ...process.env, NODE_PORT: '0', SQLITE_PATH: databasePath,
            MONITOR_API_KEY: 'integration-test-key', WEB_UI_PASSWORD: 'integration-web-password', PUBLIC_BASE_URL: '' },
    });
    const exited = once(child, 'exit');
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    try {
        let port;
        for (let i = 0; i < 100; i++) {
            port = output.match(/Server is running on http:\/\/localhost:(\d+)/)?.[1];
            if (port || child.exitCode !== null) break;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        assert.ok(port, output);
        const base = `http://localhost:${port}`;
        for (const [path, expected] of [['/', 'Server is running'], ['/health', 'OK'], ['/health/', 'OK']]) {
            const response = await fetch(base + path);
            assert.equal(response.status, 200);
            assert.match(response.headers.get('content-type'), /text\/plain/);
            assert.equal(await response.text(), expected);
        }
        // Static files and API responses share the HTTP server's security headers.
        const headers = (await fetch(base + '/')).headers;
        const csp = headers.get('content-security-policy');
        assert.match(csp, /default-src 'self'/);
        assert.doesNotMatch(csp, /upgrade-insecure-requests/);
        assert.equal(headers.get('cross-origin-opener-policy'), null);
        assert.equal(headers.get('origin-agent-cluster'), null);

        const response = await fetch(base + '/api/v1.0');
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { status: 'running', message: 'running' });
        const db = new Database(databasePath);
        try {
            assert.equal(db.prepare('SELECT count(*) AS n FROM schema_migrations').get().n, 10);
            assert.equal(db.prepare('SELECT count(*) AS n FROM users').get().n, 0);
            assert.equal(db.prepare('SELECT count(*) AS n FROM health_check_list').get().n, 0);
        } finally {
            db.close();
        }
        const api = async (path, method = 'GET', body, authenticated = true) => {
            const result = await fetch(base + '/api' + path, { method,
                headers: { 'Content-Type': 'application/json', ...(authenticated ? { Authorization: 'Bearer integration-test-key' } : {}) },
                body: body === undefined ? undefined : JSON.stringify(body) });
            return { status: result.status, body: result.status === 204 ? null : await result.json() };
        };
        assert.equal((await api('/monitors', 'GET', undefined, false)).status, 401);

        const sessionRequest = (path, options = {}) => fetch(base + '/api/web-session' + path, options);
        const login = origin => sessionRequest('/login', {
            method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: 'integration-web-password' }),
        });
        assert.equal((await login('http://example.test')).status, 403);
        const signedIn = await login(base);
        assert.equal(signedIn.status, 204);
        const sessionCookie = signedIn.headers.get('set-cookie');
        assert.match(sessionCookie, /HttpOnly/i);
        assert.match(sessionCookie, /SameSite=Strict/i);
        const Cookie = sessionCookie.split(';')[0];
        assert.equal((await fetch(base + '/api/monitors', { headers: { Cookie } })).status, 200);
        assert.equal((await fetch(base + '/api/wol-client/pcs', { headers: { Cookie } })).status, 200);
        assert.equal((await fetch(base + '/api/monitors', { method: 'POST', headers: { Cookie, Origin: 'http://example.test' } })).status, 401);
        assert.equal((await sessionRequest('/logout', { method: 'POST', headers: { Cookie, Origin: base } })).status, 204);
        assert.equal((await fetch(base + '/api/monitors', { headers: { Cookie } })).status, 401);

        for (const [path, method, body] of [['/discord', 'GET'], ['/discord', 'PUT', { token: 'secret' }], ['/discord', 'DELETE'], ['/discord/channels', 'GET'], ['/discord/test', 'POST']]) {
            assert.equal((await api(path, method, body, false)).status, 401);
        }
        const discord = await api('/discord');
        assert.equal(discord.status, 200);
        assert.equal(discord.body.configured, false);
        assert.equal(discord.body.connected, false);
        assert.equal((await api('/discord', 'PUT', { token: '' })).status, 400);
        assert.equal((await api('/discord/channels')).status, 400);
        assert.equal((await api('/discord/test', 'POST')).status, 400);
        assert.equal((await api('/discord', 'DELETE')).status, 200);
        assert.equal((await api('/monitors', 'POST', { name: 'bad', url: 'file:///test' })).status, 400);
        const created = await api('/monitors', 'POST', { name: 'Push agent', check_type: 'push', failure_threshold: 1 });
        assert.equal(created.status, 201);
        const id = created.body.uuid;
        assert.ok(created.body.push_url.startsWith(base + '/api/push/'));
        const heartbeat = await fetch(created.body.push_url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"status":"up"}' });
        assert.equal(heartbeat.status, 200);
        assert.equal((await heartbeat.json()).status, 'up');
        assert.equal((await api(`/monitors/${id}/results`)).body.length, 1);
        await api(`/monitors/${id}`, 'PATCH', { check_items: { json_fields: [{ path: ['data', 'cpu'], type: 'number', title: 'CPU' }] } });
        const getHeartbeat = await fetch(created.body.push_url + '?status=down&data=ignored');
        assert.equal(getHeartbeat.status, 200);
        assert.equal(getHeartbeat.headers.get('cache-control'), 'no-store');
        assert.equal((await getHeartbeat.json()).status, 'up');
        const posted = await fetch(created.body.push_url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { cpu: 42.5 }, private: 'not saved' }) });
        assert.equal(posted.status, 200);
        const pushResults = (await api(`/monitors/${id}/results`)).body;
        assert.ok(pushResults.some(row => row.response_body && JSON.parse(row.response_body)[0].value === 42.5));
        assert.ok(pushResults.every(row => !row.response_body?.includes('not saved')));
        assert.ok(pushResults.some(row => row.response_body === null));

        assert.equal((await api('/server-settings', 'GET', undefined, false)).status, 401);
        assert.equal((await api('/server-settings', 'PUT', { publicBaseUrl: 'https://public.example' }, false)).status, 401);
        assert.equal((await api('/server-settings')).body.effectiveBaseUrl, base);
        const publicSettings = await api('/server-settings', 'PUT', { publicBaseUrl: 'https://monitor.example:8443/' });
        assert.equal(publicSettings.status, 200);
        assert.equal(publicSettings.body.effectiveBaseUrl, 'https://monitor.example:8443');
        assert.equal((await fetch(created.body.push_url)).status, 200, 'Existing push tokens must remain valid');
        const publicPush = await api('/monitors', 'POST', { name: 'Public push', check_type: 'push' });
        assert.ok(publicPush.body.push_url.startsWith('https://monitor.example:8443/api/push/'));
        const publicRotated = await api(`/monitors/${publicPush.body.uuid}/push-url`, 'POST');
        assert.ok(publicRotated.body.push_url.startsWith('https://monitor.example:8443/api/push/'));
        assert.equal((await api('/server-settings', 'PUT', { publicBaseUrl: 'https://monitor.example/app/' })).status, 400);
        assert.equal((await api('/server-settings')).body.effectiveBaseUrl, 'https://monitor.example:8443');
        assert.equal((await api('/server-settings', 'PUT', { publicBaseUrl: '' })).body.effectiveBaseUrl, base);
        await api(`/monitors/${publicPush.body.uuid}`, 'DELETE');

        assert.equal((await api(`/monitors/${id}/incidents`)).status, 200);
        assert.equal((await api(`/monitors/${id}/recover`, 'POST', undefined, false)).status, 401);
        const manual = await api(`/monitors/${id}/recover`, 'POST');
        assert.equal(manual.status, 200);
        assert.equal(manual.body.status, 'up');
        assert.ok(manual.body.manually_recovered_at);

        const rotated = await api(`/monitors/${id}/push-url`, 'POST');
        assert.equal(rotated.status, 200);
        assert.notEqual(rotated.body.push_url, created.body.push_url);
        assert.equal((await fetch(created.body.push_url, { method: 'POST' })).status, 401);
        assert.equal((await fetch(created.body.push_url)).status, 401);
        assert.equal((await api(`/monitors/${id}`, 'PATCH', { enabled: false })).body.enabled, false);
        assert.equal((await fetch(rotated.body.push_url, { method: 'POST' })).status, 409);
        assert.equal((await fetch(rotated.body.push_url)).status, 409);
        assert.equal((await api(`/monitors/${id}`, 'DELETE')).status, 204);
        assert.equal((await api(`/monitors/${id}`)).status, 404);

        const pull = await api('/monitors', 'POST', { name: 'Self health', url: base + '/health', interval: 1 });
        assert.equal(pull.status, 201);
        let results = [];
        for (let i = 0; i < 60 && results.length < 2; i++) {
            await new Promise(resolve => setTimeout(resolve, 100));
            results = (await api(`/monitors/${pull.body.uuid}/results`)).body;
        }
        assert.ok(results.length >= 2, 'Scheduler must run pull checks periodically');
        assert.ok(results.every(row => row.status === 'up'));
        assert.equal((await api(`/monitors/${pull.body.uuid}/run`, 'POST')).body.status, 'up');
    } finally {
        child.kill();
        await exited;
        rmSync(directory, { recursive: true, force: true });
    }
});
