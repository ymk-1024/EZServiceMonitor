import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, json } from 'express';

const cookie = 'ezm_session';
const lifetime = 12 * 60 * 60 * 1000;
const retryWindow = 60 * 1000;
const digest = value => createHash('sha256').update(value).digest();

export function createWebSession(password) {
    const expected = password ? digest(password) : null;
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
        req.webSessionRequired = Boolean(expected);
        req.webSessionAuthenticated = active && (safe || Boolean(origin(req)));
        next();
    }

    router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
    router.get('/', (req, res) => res.json({
        configured: Boolean(expected),
        authenticated: Boolean(req.webSessionAuthenticated),
    }));
    router.use((req, res, next) => {
        if (!origin(req)) return res.status(403).json({ error: '同じオリジンの WebUI から操作してください。' });
        next();
    });
    router.post('/login', json({ limit: '4kb' }), (req, res) => {
        if (!expected) return res.status(503).json({ error: 'WEB_UI_PASSWORD を設定してください。' });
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
        const supplied = req.body?.password;
        if (typeof supplied !== 'string' || !timingSafeEqual(digest(supplied), expected)) {
            failures.set(address, { count: (attempt?.count ?? 0) + 1, expires: attempt?.expires ?? now + retryWindow });
            return res.status(401).json({ error: 'パスワードが正しくありません。' });
        }
        failures.delete(address);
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
    });
    router.post('/logout', (req, res) => {
        sessions.delete(req.cookies?.[cookie]);
        res.clearCookie(cookie, { httpOnly: true, sameSite: 'strict', path: '/api', secure: origin(req).protocol === 'https:' });
        res.sendStatus(204);
    });
    return { router, authenticate };
}
