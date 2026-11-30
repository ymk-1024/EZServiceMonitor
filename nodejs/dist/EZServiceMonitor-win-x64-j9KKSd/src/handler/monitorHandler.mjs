export function createMonitorHandler(service, baseUrl) {
    const wrap = handler => async (req, res, next) => {
        try { await handler(req, res); } catch (error) { next(error); }
    };
    return {
        preview: wrap(async (req, res) => res.json(await service.preview(req.body))),
        list: wrap((req, res) => res.json(service.list())),
        get: wrap((req, res) => res.json(service.get(req.params.id))),
        create: wrap((req, res) => res.status(201).json(service.create(req.body, baseUrl()))),
        update: wrap((req, res) => res.json(service.update(req.params.id, req.body))),
        remove: wrap((req, res) => { service.remove(req.params.id); res.sendStatus(204); }),
        run: wrap(async (req, res) => res.json(await service.run(req.params.id))),
        recover: wrap((req, res) => res.json(service.recover(req.params.id))),
        rotate: wrap((req, res) => res.json(service.rotateToken(req.params.id, baseUrl()))),
        results: wrap((req, res) => res.json(service.history(req.params.id, 'results', Number(req.query.limit ?? 100), Number(req.query.offset ?? 0)))),
        incidents: wrap((req, res) => res.json(service.history(req.params.id, 'incidents', Number(req.query.limit ?? 100), Number(req.query.offset ?? 0)))),
        heartbeat: wrap((req, res) => { res.set('Cache-Control', 'no-store'); res.json(service.push(req.params.token)); }),
        push: wrap((req, res) => res.json(service.push(req.params.token, req.body))),
    };
}
