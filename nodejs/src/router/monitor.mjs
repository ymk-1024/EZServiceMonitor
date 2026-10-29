import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { createMonitorHandler } from '../handler/monitorHandler.mjs';

export function createMonitorRouter(service, { baseUrl, apiKey }) {
    const router = Router();
    const handler = createMonitorHandler(service, baseUrl);
    // Each push URL is its own credential; management credentials are separate.
    router.route('/push/:token').get(handler.heartbeat).post(handler.push);
    router.use('/monitors', (req, res, next) => {
        if (apiKey) {
            const supplied = Buffer.from(req.get('authorization') || '');
            const expected = Buffer.from(`Bearer ${apiKey}`);
            if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return res.status(401).json({ error: 'Unauthorized' });
        } else if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
            return res.status(403).json({ error: 'Management API is local only; configure MONITOR_API_KEY for remote access' });
        }
        next();
    });
    router.route('/monitors').get(handler.list).post(handler.create);
    router.post('/monitors/preview', handler.preview);
    router.route('/monitors/:id').get(handler.get).patch(handler.update).delete(handler.remove);
    router.post('/monitors/:id/run', handler.run);
    router.post('/monitors/:id/recover', handler.recover);
    router.post('/monitors/:id/push-url', handler.rotate);
    router.get('/monitors/:id/results', handler.results);
    router.get('/monitors/:id/incidents', handler.incidents);
    return router;
}
