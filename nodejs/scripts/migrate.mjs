import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { migrate } from '../src/db/migrations.mjs';

const directory = fileURLToPath(new URL('../migrations/', import.meta.url));
const [command, name] = process.argv.slice(2);
let db;
try {
    mkdirSync(directory, { recursive: true });
    if (command === 'create') {
        if (!name || !/^[a-z][a-z0-9_]*$/.test(name)) {
            throw new Error('Usage: npm run db:make -- create_services (lowercase letters, numbers, underscores)');
        }
        const timestamp = new Date().toISOString().replace(/[-:TZ.]/g, '');
        const prefix = `${timestamp}_${name}`;
        if (readdirSync(directory).some(file => file >= `${prefix}.up.sql`)) {
            throw new Error('A newer migration already exists. Check the clock and migration filenames.');
        }
        for (const direction of ['up', 'down']) {
            writeFileSync(join(directory, `${prefix}.${direction}.sql`),
                `-- ${direction}: ${name}\n-- Write SQL here. Do not include BEGIN, COMMIT, ROLLBACK, or VACUUM.\n`,
                { flag: 'wx' });
        }
        console.log(`Created migrations/${prefix}.{up,down}.sql`);
    } else {
        if (!['up', 'down', 'status'].includes(command)) throw new Error('Expected create, up, down, or status');
        db = (await import('../src/db/index.mjs')).default;
        const result = migrate(db, directory, command);
        if (command === 'status') console.table(result);
        else console.log(result.length ? `${command}: ${result.join(', ')}` : 'No migrations to run.');
    }
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
} finally {
    db?.close();
}
