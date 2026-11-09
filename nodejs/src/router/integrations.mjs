import { Router } from 'express';
import { managementAuth } from './managementAuth.mjs';

export function createIntegrationKeyRouter(keys, { apiKey }) {
    const router = Router();
    router.use(managementAuth(apiKey));
    router.get('/', (req, res) => res.json(keys.list()));
    router.post('/', (req, res) => res.status(201).json(keys.create(req.body)));
    router.delete('/:id', (req, res) => { keys.revoke(req.params.id); res.sendStatus(204); });
    return router;
}

export function createMonitorReadRouter(service, keys) {
    const router = Router();
    router.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        const auth = req.get('authorization') || '';
        if (!auth.startsWith('Bearer ') || !keys.authenticate(auth.slice(7))) {
            res.set('WWW-Authenticate', 'Bearer');
            return res.status(401).json({ error: 'Invalid or missing read-only API key' });
        }
        next();
    });
    router.use((req, res, next) => {
        if (!['GET', 'HEAD'].includes(req.method)) return res.set('Allow', 'GET, HEAD').status(405).json({ error: 'Read-only API: method not allowed' });
        next();
    });
    const single = data => ({ data, generated_at: new Date().toISOString() });
    const paged = result => ({ ...result, generated_at: new Date().toISOString() });
    router.get('/summary', (req, res) => res.json(single(service.summary(req.query))));
    router.get('/monitors', (req, res) => res.json(paged(service.list(req.query))));
    router.get('/monitors/:id', (req, res) => res.json(single(service.get(req.params.id))));
    router.get('/monitors/:id/state', (req, res) => {
        const row = service.get(req.params.id);
        res.json(single({ uuid: row.uuid, status: row.status, state: row.state }));
    });
    router.get('/monitors/:id/results', (req, res) => res.json(paged(service.history(req.params.id, 'results', req.query))));
    router.get('/monitors/:id/incidents', (req, res) => res.json(paged(service.history(req.params.id, 'incidents', req.query))));
    router.use((req, res) => res.status(404).json({ error: 'Endpoint not found' }));
    return router;
}
