import { Router } from 'express';
import { managementAuth } from './managementAuth.mjs';
import { createMonitorHandler } from '../handler/monitorHandler.mjs';

export function createMonitorRouter(service, { baseUrl, apiKey }) {
    const router = Router();
    const handler = createMonitorHandler(service, baseUrl);
    // Each push URL is its own credential; management credentials are separate.
    router.route('/push/:token').get(handler.heartbeat).post(handler.push);
    router.use('/monitors', managementAuth(apiKey));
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
