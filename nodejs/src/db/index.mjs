import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const projectDir = fileURLToPath(new URL('../../', import.meta.url));
dotenv.config({ path: resolve(projectDir, '.env'), quiet: true });

export const databasePath = resolve(projectDir, process.env.SQLITE_PATH || 'data/ez-service-monitor.sqlite');
mkdirSync(dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export default db;
