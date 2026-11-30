import { Router } from 'express';
import { managementAuth } from './managementAuth.mjs';

export function createServerSettingsRouter(service, { apiKey }) {
    const router = Router();
    router.use(managementAuth(apiKey));
    router.get('/', (req, res) => res.json(service.get()));
    router.put('/', (req, res) => res.json(service.save(req.body)));
    return router;
}
