import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { once } from 'node:events';
import { migrate } from '../src/db/migrations.mjs';
import { parseInventory, createVulnerabilityService } from '../src/service/vulnerabilityService.mjs';
import { createVulnerabilityRouter } from '../src/router/vulnerabilities.mjs';

test('manifest ranges stay unresolved; lock files include transitive packages and aliases', () => {
    const npm = parseInventory('package.json', JSON.stringify({ dependencies: { express: '^5.0.0', x: '1.2.3' } }));
    assert.equal(npm.packages.length, 1); assert.equal(npm.skipped.length, 1);
    const cargo = parseInventory('Cargo.toml', '[dependencies]\nserde = "1.0.0"\nalias = { package = "real", version = "=1.2.3" }\n');
    assert.equal(cargo.skipped.length, 1); assert.equal(cargo.packages[0].name, 'real');
    const lock = parseInventory('Cargo.lock', '[[package]]\nname="serde"\nversion="1.0.0"\nsource="registry+https://github.com/rust-lang/crates.io-index"\n');
    assert.equal(lock.packages.length, 1);
    const node = parseInventory('package-lock.json', JSON.stringify({ lockfileVersion: 3, packages: { '': { version: '1.0.0' }, 'node_modules/a': { version: '1.0.0' }, 'node_modules/a/node_modules/b': { version: '2.0.0' } } }));
    assert.deepEqual(node.packages.map(p => p.name), ['a', 'b']);
    assert.throws(() => parseInventory('inventory.json', '{"packages":[{"ecosystem":"Debian:12","name":"openssl","version":"*"}]}'));
    assert.throws(() => parseInventory('Cargo.toml', 'invalid = ['));
});

test('scan persists findings, paginates, retries notifications, deduplicates, and preserves results on failure', async () => {
    const db = new Database(':memory:'); db.pragma('foreign_keys=ON');
    migrate(db, fileURLToPath(new URL('../migrations/', import.meta.url)), 'up');
    let online = false, failure = false, calls = 0, sent = 0;
    const service = createVulnerabilityService(db, {
        notify: async () => { if (!online) return false; sent++; return true; },
        fetchImpl: async (url, options) => {
            calls++;
            if (failure) return { ok: false, status: 503 };
            const body = JSON.parse(options.body);
            assert.equal(body.version, '1.0.0');
            return { ok: true, json: async () => body.page_token ? { vulns: [{ id: 'withdrawn', withdrawn: '2020-01-01' }] } : { vulns: [{ id: 'TEST-1', summary: 'test vulnerability' }], next_page_token: 'next' } };
        },
    });
    const project = service.create({ name: 'app', filename: 'package.json', content: '{"dependencies":{"test":"1.0.0"}}' });
    const [result] = await Promise.all([service.scan(project.id), service.scan(project.id)]);
    assert.equal(calls, 2); assert.equal(result.findings.length, 1); assert.ok(result.scanned_at);
    assert.equal(db.prepare('SELECT count(*) n FROM vulnerability_notifications WHERE sent_at IS NULL').get().n, 1);
    online = true; await service.scan(project.id); await service.scan(project.id); assert.equal(sent, 1);
    const lastSuccess = service.get(project.id).scanned_at;
    failure = true; const failed = await service.scan(project.id);
    assert.match(failed.error, /503/); assert.deepEqual(failed.findings, result.findings); assert.equal(failed.scanned_at, lastSuccess);
    const updated = service.update(project.id, { name: 'app v2', filename: 'package.json', content: '{"dependencies":{"test":"2.0.0"}}' });
    assert.equal(updated.inventory.packages[0].version, '2.0.0'); assert.equal(updated.scanned_at, null); assert.deepEqual(updated.findings, []);
    service.remove(project.id); assert.equal(db.prepare('SELECT count(*) n FROM vulnerability_notifications').get().n, 0);
    await service.stop(); db.close();
});

test('management API rejects missing/read-only keys, accepts uploaded content, and scans', async () => {
    const db = new Database(':memory:'); db.pragma('foreign_keys=ON');
    migrate(db, fileURLToPath(new URL('../migrations/', import.meta.url)), 'up');
    const service = createVulnerabilityService(db, { fetchImpl: async () => ({ ok: true, json: async () => ({}) }), nvd: {
        search: async query => ({ products: [{ title: query.name, cpeNameId: 'test-id' }], total: 1, nextStartIndex: null }),
        resolve: async () => ({ title: 'Windows Server 2022', cpeName: 'cpe:2.3:o:microsoft:windows_server_2022:-:*:*:*:*:*:*:*', version: '-' }),
    } });
    const app = express(); app.use('/api/vulnerabilities', createVulnerabilityRouter(service, { apiKey: 'secret' }));
    app.use((error, req, res, next) => res.status(error.status || 500).json({ error: error.message }));
    const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}/api/vulnerabilities`;
    try {
        assert.equal((await fetch(url)).status, 401);
        assert.equal((await fetch(url, { headers: { Authorization: 'Bearer ezm_read_fake' } })).status, 401);
        assert.equal((await fetch(`${url}/os/products?name=Windows&version=2022`)).status, 401);
        assert.equal((await fetch(`${url}/os`, { method: 'POST', headers: { Authorization: 'Bearer ezm_read_fake', 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
        const search = await fetch(`${url}/os/products?name=Windows&version=2022`, { headers: { Authorization: 'Bearer secret' } });
        assert.equal(search.status, 200); assert.equal((await search.json()).products[0].title, 'Windows');
        const os = await fetch(`${url}/os`, { method: 'POST', headers: { Authorization: 'Bearer secret', 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '外部Windowsサービス', cpeNameId: 'test-id' }) });
        assert.equal(os.status, 201); assert.equal((await os.json()).inventory.os.title, 'Windows Server 2022');
        const response = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer secret', 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Debian server', filename: 'inventory.json', content: '{"packages":[{"ecosystem":"Debian:12","name":"openssl","version":"3.0.0-1"}]}' }) });
        assert.equal(response.status, 201); const project = await response.json();
        assert.equal((await fetch(`${url}/${project.id}/scan`, { method: 'POST', headers: { Authorization: 'Bearer secret' } })).status, 200);
    } finally { await service.stop(); await new Promise(resolve => server.close(resolve)); db.close(); }
});
