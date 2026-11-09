import { createHash, randomBytes, randomUUID } from 'node:crypto';

const hash = token => createHash('sha256').update(token).digest('hex');
const fields = 'uuid, name, prefix, created_at, last_used_at, revoked_at';
export function createIntegrationKeyService(db, { now = () => Date.now() } = {}) {
    return {
        list: () => db.prepare(`SELECT ${fields} FROM integration_keys ORDER BY created_at DESC, uuid`).all(),
        create(input) {
            if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => key !== 'name')
                || typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 100) {
                throw Object.assign(new Error('キーの名前を1～100文字で入力してください。'), { status: 400 });
            }
            const token = `ezm_read_${randomBytes(32).toString('hex')}`;
            const uuid = randomUUID();
            db.prepare('INSERT INTO integration_keys (uuid, name, prefix, token_hash, created_at) VALUES (?, ?, ?, ?, ?)')
                .run(uuid, input.name.trim(), token.slice(0, 17), hash(token), new Date(now()).toISOString());
            return { ...db.prepare(`SELECT ${fields} FROM integration_keys WHERE uuid = ?`).get(uuid), token };
        },
        revoke(id) {
            const row = db.prepare(`SELECT ${fields} FROM integration_keys WHERE uuid = ?`).get(id);
            if (!row) throw Object.assign(new Error('API key not found'), { status: 404 });
            db.prepare('UPDATE integration_keys SET revoked_at = COALESCE(revoked_at, ?) WHERE uuid = ?').run(new Date(now()).toISOString(), id);
        },
        authenticate(token) {
            if (typeof token !== 'string' || !/^ezm_read_[a-f0-9]{64}$/.test(token)) return false;
            const row = db.prepare('SELECT uuid FROM integration_keys WHERE token_hash = ? AND revoked_at IS NULL').get(hash(token));
            if (!row) return false;
            const at = new Date(now()).toISOString();
            db.prepare('UPDATE integration_keys SET last_used_at = ? WHERE uuid = ? AND (last_used_at IS NULL OR last_used_at < ?)')
                .run(at, row.uuid, new Date(now() - 60000).toISOString());
            return true;
        },
    };
}
