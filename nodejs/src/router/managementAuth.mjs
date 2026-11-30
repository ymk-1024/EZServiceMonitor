import { timingSafeEqual } from 'node:crypto';

export function managementAuth(apiKey) {
    return (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        if ((req.get('authorization') || '').startsWith('Bearer ezm_read_')) {
            return res.status(401).json({ error: 'Read-only API keys cannot access management APIs' });
        }
        if (req.webSessionAuthenticated) return next();
        if (apiKey) {
            const supplied = Buffer.from(req.get('authorization') || '');
            const expected = Buffer.from(`Bearer ${apiKey}`);
            if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return res.status(401).json({ error: 'Unauthorized' });
        } else if (req.webSessionRequired) {
            return res.status(401).json({ error: 'Web UI login required' });
        } else if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
            return res.status(403).json({ error: 'Management API is local only; configure MONITOR_API_KEY for remote access' });
        }
        next();
    };
}
