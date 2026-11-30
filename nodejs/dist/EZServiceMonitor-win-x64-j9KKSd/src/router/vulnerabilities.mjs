import { Router, json } from 'express';
import { managementAuth } from './managementAuth.mjs';

export function createVulnerabilityRouter(service, { apiKey } = {}) {
    const router = Router();
    router.use(managementAuth(apiKey));
    router.use(json({ limit: '2mb' }));
    router.get('/', (req, res) => res.json(service.list()));
    router.post('/', (req, res) => res.status(201).json(service.create(req.body)));
    router.get('/os/products', async (req, res) => res.json(await service.searchOs(req.query)));
    router.post('/os', async (req, res) => res.status(201).json(await service.createOs(req.body)));
    router.get('/:id', (req, res) => res.json(service.get(req.params.id)));
    router.put('/:id', (req, res) => res.json(service.update(req.params.id, req.body)));
    router.post('/:id/scan', async (req, res) => res.json(await service.scan(req.params.id)));
    router.delete('/:id', (req, res) => { service.remove(req.params.id); res.sendStatus(204); });
    return router;
}
