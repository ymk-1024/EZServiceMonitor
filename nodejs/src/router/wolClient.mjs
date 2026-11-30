import { createSocket } from 'node:dgram';
import { Router } from 'express';
import { managementAuth } from './managementAuth.mjs';

const macPattern = /^(?:[\da-f]{12}|[\da-f]{2}([:-])(?:[\da-f]{2}\1){4}[\da-f]{2})$/i;

function normalizeMac(value) {
    const mac = typeof value === 'string' ? value.trim() : '';
    return macPattern.test(mac) ? mac.replace(/[:-]/g, '').toUpperCase().match(/../g).join(':') : null;
}

export function createWolClientRouter(db, { apiKey }) {
    const router = Router();
    const list = db.prepare('SELECT name, mac FROM wol_clients ORDER BY name COLLATE NOCASE, mac');
    const insert = db.prepare('INSERT INTO wol_clients (name, mac) VALUES (?, ?) ON CONFLICT(mac) DO NOTHING');
    router.use(managementAuth(apiKey));
    router.get('/pcs', (req, res) => res.json(list.all()));
    router.post('/pcs', (req, res) => {
        const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        const mac = normalizeMac(req.body?.mac);
        if (!name || name.length > 100) {
            return res.status(400).json({ error: 'PC 名を1〜100文字で入力してください。' });
        }
        if (!mac) {
            return res.status(400).json({ error: '有効な MAC アドレスを入力してください。' });
        }
        if (!insert.run(name, mac).changes) {
            return res.status(422).json({ error: 'この MAC アドレスはすでに登録されています。' });
        }
        res.status(201).json({ name, mac });
    });
    router.post('/', (req, res) => {
        const mac = normalizeMac(req.body?.mac);
        if (!mac) {
            return res.status(400).json({ error: '有効な MAC アドレスを入力してください。' });
        }

        const address = Buffer.from(mac.replace(/[:-]/g, ''), 'hex');
        const packet = Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(address)]);
        const socket = createSocket('udp4');

        function finish(error) {
            socket.close();
            if (error) return res.status(502).json({ error: 'マジックパケットを送信できませんでした。' });
            res.sendStatus(204);
        }

        socket.once('error', finish);
        socket.bind(0, () => {
            try {
                socket.setBroadcast(true);
                socket.send(packet, 9, '255.255.255.255', finish);
            } catch (error) {
                finish(error);
            }
        });
    });
    return router;
}
