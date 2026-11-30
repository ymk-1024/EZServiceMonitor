import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import { migrate } from '../src/db/migrations.mjs';
import { createNvdService } from '../src/service/nvdService.mjs';
import { createVulnerabilityService } from '../src/service/vulnerabilityService.mjs';

const id = '11111111-1111-4111-8111-111111111111';
const cpeName = 'cpe:2.3:o:microsoft:windows_server_2022:-:*:*:*:*:*:*:*';
const record = { cpe: { cpeNameId: id, cpeName, titles: [{ lang: 'en', title: 'Microsoft Windows Server 2022' }], deprecated: false } };
const response = data => ({ ok: true, json: async () => data });

test('OS search encodes keywords, filters non-OS/deprecated/unversioned entries, paginates and validates registration', async () => {
    const urls = [];
    const nvd = createNvdService({ delayMs: 0, apiKey: '', fetchImpl: async url => {
        urls.push(new URL(url));
        return response({ totalResults: 10, products: [record,
            { cpe: { ...record.cpe, deprecated: true } },
            { cpe: { ...record.cpe, cpeName: cpeName.replace(':o:', ':a:') } },
            { cpe: { ...record.cpe, cpeName: cpeName.replace('2022:-:', '2022:*:') } },
        ] });
    } });
    const result = await nvd.search({ name: 'Windows Server', version: '2022' });
    assert.equal(result.products.length, 1); assert.equal(result.nextStartIndex, 4);
    assert.equal(urls[0].searchParams.get('keywordSearch'), 'Windows Server 2022');
    assert.equal(urls[0].searchParams.get('cpeMatchString'), 'cpe:2.3:o');
    const resolved = await nvd.resolve(id); assert.equal(resolved.cpeName, cpeName);
    await assert.rejects(nvd.resolve('not-a-uuid'), /製品を選択/);
    await assert.rejects(nvd.resolve('22222222-2222-4222-8222-222222222222'), /未登録/);
    await assert.rejects(nvd.search({ name: 'Ubuntu', version: '' }), /バージョン/);
});

test('Windows and Linux manual registration uses NVD candidates, paging and persistent notifications', async () => {
    const db = new Database(':memory:'); db.pragma('foreign_keys=ON');
    migrate(db, fileURLToPath(new URL('../migrations/', import.meta.url)), 'up');
    let failure = false, rejected = false;
    const requests = [], notifications = [];
    const nvd = createNvdService({ delayMs: 0, apiKey: '', fetchImpl: async url => {
        const parsed = new URL(url); requests.push(parsed);
        if (failure) return { ok: false, status: 429 };
        if (parsed.pathname.includes('/cpes/')) return response({ products: [{ cpe: { ...record.cpe, deprecated: rejected } }] });
        const page = Number(parsed.searchParams.get('startIndex'));
        return response({ totalResults: 2, vulnerabilities: [{ cve: { id: `CVE-2026-${1000 + page}`, descriptions: [{ lang: 'en', value: 'OS issue' }], metrics: { cvssMetricV31: [{ cvssData: { baseSeverity: 'HIGH' } }] } } }] });
    } });
    const service = createVulnerabilityService(db, { nvd, notify: async content => { notifications.push(content); return true; } });
    try {
        const project = await service.createOs({ name: '別サービス本番', cpeNameId: id });
        assert.equal(project.inventory.os.cpeName, cpeName);
        assert.equal(project.inventory.packages.length, 0);
        const result = await service.scan(project.id);
        assert.equal(result.findings.length, 2); assert.equal(result.findings[0].severity, 'HIGH');
        assert.equal(result.findings[0].candidate, true); assert.match(result.findings[0].url, /nvd.nist.gov/);
        const cves = requests.filter(r => r.pathname.includes('/cves/'));
        assert.deepEqual(cves.map(r => r.searchParams.get('startIndex')), ['0', '1']);
        assert.ok(cves.every(r => r.searchParams.has('isVulnerable') && r.searchParams.get('cpeName') === cpeName));
        assert.equal(notifications.length, 2); assert.match(notifications[0], /OS脆弱性候補/);
        await service.scan(project.id); assert.equal(notifications.length, 2);
        failure = true; const failed = await service.scan(project.id);
        assert.match(failed.error, /429/); assert.deepEqual(failed.findings, result.findings);
        failure = false; rejected = true;
        await assert.rejects(service.createOs({ name: 'bad', cpeNameId: id }), /廃止済み/);
        assert.equal(service.list().length, 1);
        const linux = createNvdService({ delayMs: 0, apiKey: '', fetchImpl: async () => response({ products: [{ cpe: { ...record.cpe, cpeName: 'cpe:2.3:o:canonical:ubuntu_linux:22.04:*:*:*:lts:*:*:*', titles: [{ lang: 'en', title: 'Ubuntu Linux 22.04 LTS' }] } }] }) });
        const linuxService = createVulnerabilityService(db, { nvd: linux });
        assert.equal((await linuxService.createOs({ name: 'Linux本番', cpeNameId: id })).inventory.os.version, '22.04');
        await linuxService.stop();
    } finally { await service.stop(); db.close(); }
});
