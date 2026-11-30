import { Router } from 'express';
import { managementAuth } from './managementAuth.mjs';

export function createDiscordRouter(service, { apiKey }) {
    const router = Router();
    router.use(managementAuth(apiKey));
    router.get('/', (req, res) => res.json(service.status()));
    router.put('/', async (req, res) => res.json(await service.save(req.body)));
    router.delete('/', async (req, res) => res.json(await service.remove()));
    router.get('/channels', async (req, res) => res.json(await service.channels()));
    router.post('/test', async (req, res) => res.json(await service.test()));
    return router;
}
