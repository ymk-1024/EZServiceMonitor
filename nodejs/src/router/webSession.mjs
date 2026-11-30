import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, json } from 'express';

const cookie = 'ezm_session';
const lifetime = 12 * 60 * 60 * 1000;
const retryWindow = 60 * 1000;
const digest = value => createHash('sha256').update(value).digest();

const hashPassword = promisify(scrypt);

export function createWebSession(db, password) {
    const expected = password ? digest(password) : null;
    const credentials = db.prepare('SELECT salt, password_hash FROM web_ui_credentials WHERE id = 1');
    const insert = db.prepare('INSERT INTO web_ui_credentials (id, salt, password_hash) VALUES (1, ?, ?) ON CONFLICT(id) DO NOTHING');
    const configured = () => Boolean(expected || credentials.get());
    let setupCode = configured() ? null : randomBytes(16).toString('hex');
    const sessions = new Map();
    const failures = new Map();
    const router = Router();

    function origin(req) {
        const site = req.get('sec-fetch-site');
        if (site && site !== 'same-origin' && site !== 'none') return null;
        try {
            const url = new URL(req.get('origin'));
            if (['http:', 'https:'].includes(url.protocol) && url.host === req.get('host')) return url;
        } catch {
            // A missing or invalid Origin cannot authorize a browser write.
        }
        return null;
    }

    function authenticate(req, res, next) {
        const token = req.cookies?.[cookie];
        const active = typeof token === 'string' && sessions.get(token) > Date.now();
        const safe = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
        req.webSessionRequired = true;
        req.webSessionAuthenticated = active && (safe || Boolean(origin(req)));
        next();
    }

    router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
    router.get('/', (req, res) => res.json({
        configured: configured(),
        authenticated: Boolean(req.webSessionAuthenticated),
    }));
    router.use((req, res, next) => {
        if (!origin(req)) return res.status(403).json({ error: '同じオリジンの WebUI から操作してください。' });
        next();
    });
    router.post('/setup', json({ limit: '4kb' }), async (req, res) => {
        if (configured()) return res.status(409).json({ error: '初期設定は完了しています。' });
        const { code, password: supplied } = req.body ?? {};
        if (!setupCode || typeof code !== 'string' || !timingSafeEqual(digest(code.trim()), digest(setupCode))) {
            return res.status(401).json({ error: 'セットアップコードが正しくありません。' });
        }
        if (typeof supplied !== 'string' || supplied.trim().length < 12 || supplied.length > 256) {
            return res.status(400).json({ error: 'パスワードを12〜256文字で設定してください。' });
        }
        const salt = randomBytes(16);
        const hash = await hashPassword(supplied, salt, 32);
        if (!insert.run(salt, hash).changes) {
            return res.status(409).json({ error: '初期設定は完了しています。' });
        }
        setupCode = null;
        signIn(req, res);
    });

    router.post('/login', json({ limit: '4kb' }), async (req, res) => {
        const saved = expected ? null : credentials.get();
        if (!expected && !saved) return res.status(409).json({ error: 'WebUI の初期設定を完了してください。' });
        const now = Date.now();
        for (const [address, attempt] of failures) {
            if (attempt.expires <= now) failures.delete(address);
        }
        const address = req.socket.remoteAddress;
        const attempt = failures.get(address);
        if (attempt?.count >= 10 || (!attempt && failures.size >= 1000)) {
            res.set('Retry-After', '60');
            return res.status(429).json({ error: 'ログイン試行回数が上限に達しました。しばらくしてから再試行してください。' });
        }
        failures.set(address, { count: (attempt?.count ?? 0) + 1, expires: attempt?.expires ?? now + retryWindow });
        const supplied = req.body?.password;
        const matches = typeof supplied === 'string' && (expected
            ? timingSafeEqual(digest(supplied), expected)
            : timingSafeEqual(await hashPassword(supplied, saved.salt, 32), saved.password_hash));
        if (!matches) return res.status(401).json({ error: 'パスワードが正しくありません。' });
        failures.delete(address);
        signIn(req, res);
    });

    function signIn(req, res) {
        const now = Date.now();
        for (const [token, expires] of sessions) {
            if (expires <= now) sessions.delete(token);
        }
        sessions.delete(req.cookies?.[cookie]);
        if (sessions.size >= 256) sessions.delete(sessions.keys().next().value);
        const token = randomBytes(32).toString('base64url');
        sessions.set(token, now + lifetime);
        res.cookie(cookie, token, {
            httpOnly: true, sameSite: 'strict', path: '/api', maxAge: lifetime,
            secure: origin(req).protocol === 'https:',
        });
        res.sendStatus(204);
    }

    router.post('/logout', (req, res) => {
        sessions.delete(req.cookies?.[cookie]);
        res.clearCookie(cookie, { httpOnly: true, sameSite: 'strict', path: '/api', secure: origin(req).protocol === 'https:' });
        res.sendStatus(204);
    });
    return {
        router, authenticate,
        printSetupCode() {
            if (setupCode) console.log(`Web UI setup code: ${setupCode}`);
        },
    };
}
