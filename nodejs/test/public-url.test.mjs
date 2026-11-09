import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { migrate } from '../src/db/migrations.mjs';
import { createPublicUrlService } from '../src/service/publicUrlService.mjs';

test('public URL overrides environment, persists, validates without changing prior setting and resets', () => {
    const db = new Database(':memory:');
    migrate(db, fileURLToPath(new URL('../migrations/', import.meta.url)), 'up');
    const options = { environmentUrl: 'https://env.example', defaultUrl: () => 'http://localhost:3456' };
    try {
        const service = createPublicUrlService(db, options);
        assert.equal(service.get().source, 'environment');
        assert.equal(service.effectiveUrl(), 'https://env.example');
        assert.equal(service.save({ publicBaseUrl: ' https://Monitor.Example:8443/ ' }).effectiveBaseUrl, 'https://monitor.example:8443');
        assert.equal(createPublicUrlService(db, options).get().source, 'settings');
        assert.equal(createPublicUrlService(db, options).effectiveUrl(), 'https://monitor.example:8443');
        for (const value of ['file:///tmp', 'javascript:alert(1)', 'ftp://monitor.example', 'monitor.example', 'https://user:secret@example.com',
            'https://example.com/path', 'https://example.com/?token=secret', 'https://example.com/#x', 'http://example.com:99999', 'https:\\example.com']) {
            assert.throws(() => service.save({ publicBaseUrl: value }), error => error.status === 400, value);
            assert.equal(service.effectiveUrl(), 'https://monitor.example:8443');
        }
        for (const input of [null, [], {}, { publicBaseUrl: 1 }, { publicBaseUrl: '', unexpected: true }]) assert.throws(() => service.save(input));
        assert.equal(service.save({ publicBaseUrl: 'http://[::1]:3000' }).effectiveBaseUrl, 'http://[::1]:3000');
        assert.equal(service.save({ publicBaseUrl: '' }).source, 'environment');
        assert.equal(service.effectiveUrl(), 'https://env.example');
        assert.equal(createPublicUrlService(db, { defaultUrl: options.defaultUrl }).get().source, 'default');
        assert.equal(createPublicUrlService(db, { defaultUrl: options.defaultUrl }).effectiveUrl(), 'http://localhost:3456');
    } finally { db.close(); }
});
