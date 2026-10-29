import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { migrate } from '../src/db/migrations.mjs';

const directory = fileURLToPath(new URL('../migrations/', import.meta.url));
const files = readdirSync(directory).filter(name => name.endsWith('.sql')).sort();

test('migration SQL files: apply, rollback, and reapply', {
    skip: files.length === 0 ? 'No migration SQL files yet' : false,
}, () => {
    const upNames = files.filter(name => name.endsWith('.up.sql')).map(name => name.slice(0, -7));
    assert.ok(upNames.length > 0, 'At least one .up.sql file is required');
    assert.deepEqual(files, upNames.flatMap(name => [`${name}.down.sql`, `${name}.up.sql`]).sort(),
        'Every migration must have one .up.sql and one .down.sql file');

    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    const schema = () => db.prepare(`
        SELECT type, name, tbl_name, sql FROM sqlite_master
        WHERE name NOT LIKE 'sqlite_%' AND name != 'schema_migrations'
        ORDER BY type, name
    `).all();
    const checkIntegrity = () => {
        assert.deepEqual(db.pragma('foreign_key_check'), [], 'Foreign key violations');
        assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    };
    try {
        const originalSchema = schema();
        assert.deepEqual(migrate(db, directory, 'up'), upNames);
        checkIntegrity();
        const appliedSchema = schema();
        assert.deepEqual(migrate(db, directory, 'up'), [], 'Applied SQL must not run twice');
        assert.deepEqual(schema(), appliedSchema);

        for (const name of [...upNames].reverse()) {
            assert.deepEqual(migrate(db, directory, 'down'), [name]);
            checkIntegrity();
        }
        assert.deepEqual(schema(), originalSchema, 'Rollback must restore the original schema');
        assert.deepEqual(migrate(db, directory, 'down'), []);
        assert.ok(migrate(db, directory, 'status').every(row => row.status === 'pending'));

        assert.deepEqual(migrate(db, directory, 'up'), upNames);
        assert.deepEqual(schema(), appliedSchema, 'Reapply must reproduce the same schema');
        checkIntegrity();
    } finally {
        db.close();
    }
});
