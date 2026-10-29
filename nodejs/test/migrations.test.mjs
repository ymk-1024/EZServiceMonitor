import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { migrate } from '../src/db/migrations.mjs';

test('apply, repeat, detect edits, rollback, and reapply', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ez-migrations-'));
    const db = new Database(':memory:');
    const up = 'CREATE TABLE example (id INTEGER PRIMARY KEY);';
    try {
        writeFileSync(join(directory, '001_example.up.sql'), up);
        writeFileSync(join(directory, '001_example.down.sql'), 'DROP TABLE example;');
        assert.equal(migrate(db, directory, 'status')[0].status, 'pending');
        assert.deepEqual(migrate(db, directory, 'up'), ['001_example']);
        assert.deepEqual(migrate(db, directory, 'up'), []);
        assert.equal(migrate(db, directory, 'status')[0].status, 'applied');
        writeFileSync(join(directory, '001_example.up.sql'), up + '\n-- edited');
        assert.throws(() => migrate(db, directory, 'up'), /history mismatch/);
        writeFileSync(join(directory, '001_example.up.sql'), up);
        assert.deepEqual(migrate(db, directory, 'down'), ['001_example']);
        assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'example'").get().n, 0);
        assert.deepEqual(migrate(db, directory, 'down'), []);
        assert.deepEqual(migrate(db, directory, 'up'), ['001_example']);
        writeFileSync(join(directory, '002_failure.up.sql'), 'CREATE TABLE partial (id INTEGER); INVALID SQL;');
        writeFileSync(join(directory, '002_failure.down.sql'), 'DROP TABLE partial;');
        assert.throws(() => migrate(db, directory, 'up'));
        assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'partial'").get().n, 0);
        assert.equal(db.prepare('SELECT count(*) AS n FROM schema_migrations').get().n, 1);
    } finally {
        db.close();
        rmSync(directory, { recursive: true, force: true });
    }
});
