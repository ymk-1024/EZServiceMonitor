import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export function migrate(db, directory, command) {
    if (!['up', 'down', 'status'].includes(command)) {
        throw new Error(`Unknown migration command: ${command}`);
    }
    return db.transaction(() => {
        db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
            name TEXT PRIMARY KEY,
            checksum TEXT NOT NULL,
            applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        )`);
        const names = readdirSync(directory).filter(name => name.endsWith('.up.sql')).sort();
        const migrations = names.map(file => {
            const name = file.slice(0, -7);
            const up = readFileSync(join(directory, file), 'utf8');
            const down = readFileSync(join(directory, `${name}.down.sql`), 'utf8');
            const checksum = createHash('sha256').update(JSON.stringify([up, down])).digest('hex');
            return { name, up, down, checksum };
        });
        const applied = db.prepare('SELECT * FROM schema_migrations ORDER BY name').all();
        // History must be an unchanged prefix of the migration files.
        applied.forEach((row, i) => {
            const migration = migrations[i];
            if (!migration || migration.name !== row.name || migration.checksum !== row.checksum) {
                throw new Error(`Migration history mismatch: ${row.name}. Restore the original files; add a new migration for changes.`);
            }
        });
        if (command === 'status') {
            return migrations.map((migration, i) => ({
                name: migration.name,
                status: i < applied.length ? 'applied' : 'pending',
                applied_at: applied[i]?.applied_at ?? null,
            }));
        }
        if (command === 'down') {
            if (!applied.length) return [];
            const migration = migrations[applied.length - 1];
            db.exec(migration.down);
            db.prepare('DELETE FROM schema_migrations WHERE name = ?').run(migration.name);
            return [migration.name];
        }
        const pending = migrations.slice(applied.length);
        for (const migration of pending) {
            db.exec(migration.up);
            db.prepare('INSERT INTO schema_migrations (name, checksum) VALUES (?, ?)')
                .run(migration.name, migration.checksum);
        }
        return pending.map(migration => migration.name);
    }).immediate();
}
