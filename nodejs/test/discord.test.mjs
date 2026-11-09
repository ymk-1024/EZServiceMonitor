import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { migrate } from '../src/db/migrations.mjs';
import { createMonitorService } from '../src/service/monitorService.mjs';
import { createDiscordBotService, createTokenVault } from '../src/service/discordBotService.mjs';

const channelId = '123456789012345678';
function fixture() {
    const directory = mkdtempSync(join(tmpdir(), 'ez-discord-'));
    const db = new Database(':memory:');
    migrate(db, fileURLToPath(new URL('../migrations/', import.meta.url)), 'up');
    const monitors = createMonitorService(db);
    const vault = createTokenVault(join(directory, 'secret.discord-key'));
    const messages = [];
    const clients = [];
    let sendFails = false;
    let permission = true;
    const channel = { id: channelId, name: 'alerts', type: 0, guildId: 'guild',
        guild: { members: { me: {} } }, permissionsFor: () => ({ has: () => permission }),
        send: async message => { if (sendFails) throw new Error('raw token should never leak'); messages.push(message); } };
    class FakeClient extends EventEmitter {
        ready = false;
        user = { tag: 'Monitor#0001' };
        application = { id: 'application-id', commands: { create: async value => { this.command = value; } } };
        channels = { fetch: async id => id === channelId ? channel : null };
        guilds = { cache: new Map([['guild', { name: 'Test Guild', channels: { fetch: async () => new Map([[channelId, channel]]) } }]]) };
        async login(token) { if (token === 'invalid') throw new Error(`Sensitive ${token}`); this.ready = true; this.emit('clientReady'); }
        isReady() { return this.ready; }
        async destroy() { this.ready = false; }
    }
    const factory = () => { const client = new FakeClient(); clients.push(client); return client; };
    const services = [];
    const create = () => { const service = createDiscordBotService(db, monitors, { vault, clientFactory: factory, connectTimeout: 100 }); services.push(service); return service; };
    return { db, monitors, vault, messages, clients, create,
        setSendFails: value => { sendFails = value; }, setPermission: value => { permission = value; },
        close: async () => { for (const service of services) await service.stop(); await monitors.stop(); db.close(); rmSync(directory, { recursive: true, force: true }); },
    };
}

test('encrypted configuration, safe errors, channel permissions, restore and deletion', async () => {
    const f = fixture();
    try {
        const bot = f.create();
        assert.equal(bot.status().configured, false);
        await assert.rejects(bot.save({ token: 'invalid' }), error => error.status === 400 && !error.message.includes('Sensitive'));
        assert.equal(bot.status().configured, false);
        const state = await bot.save({ token: 'private-bot-token' });
        assert.equal(state.connected, true);
        assert.ok(state.inviteUrl.includes('application-id'));
        const saved = f.db.prepare('SELECT * FROM discord_bot_settings').get();
        assert.ok(!JSON.stringify(saved).includes('private-bot-token'));
        assert.equal(f.vault.decrypt(saved.token_cipher), 'private-bot-token');
        assert.ok(!JSON.stringify(state).includes('token'));
        const channels = await bot.channels();
        assert.deepEqual(channels, [{ id: channelId, name: 'Test Guild / #alerts' }]);
        f.setPermission(false);
        await assert.rejects(bot.save({ channelId }));
        f.setPermission(true);
        await bot.save({ channelId });
        await bot.test();
        assert.equal(f.messages.length, 1);
        await assert.rejects(bot.save({ token: 'invalid' }));
        assert.equal(bot.status().connected, true);
        assert.equal(bot.status().channelId, channelId);
        await bot.stop();
        const restored = f.create();
        await restored.start();
        assert.equal(restored.status().connected, true);
        assert.equal(restored.status().channelId, channelId);
        await restored.remove();
        assert.equal(restored.status().configured, false);
        assert.equal(f.db.prepare('SELECT count(*) n FROM discord_bot_settings').get().n, 0);
    } finally { await f.close(); }
});

test('incidents queue atomically, retry failures, recover once, and survive restart', async () => {
    const f = fixture();
    try {
        const bot = f.create();
        const monitor = f.monitors.create({ name: '@everyone API', check_type: 'push', failure_threshold: 1, recovery_threshold: 1 }, 'http://localhost');
        const token = monitor.push_url.split('/').at(-1);
        await bot.save({ token: 'test-token' }); await bot.save({ channelId });
        f.monitors.push(token, { status: 'down' });
        f.monitors.push(token, { status: 'down' });
        assert.equal(f.db.prepare('SELECT count(*) n FROM discord_bot_outbox').get().n, 1);
        f.setSendFails(true);
        await bot.flush();
        assert.ok(bot.status().error.includes('再試行'));
        assert.equal(f.db.prepare('SELECT count(*) n FROM discord_bot_outbox').get().n, 1);
        f.monitors.recover(monitor.uuid);
        f.monitors.recover(monitor.uuid);
        assert.equal(f.db.prepare('SELECT count(*) n FROM discord_bot_outbox').get().n, 2);
        await bot.stop();
        f.setSendFails(false);
        const restored = f.create(); await restored.start(); await restored.flush();
        assert.equal(f.messages.length, 2);
        assert.match(f.messages[0].content, /障害発生/);
        assert.match(f.messages[1].content, /復旧/);
        assert.deepEqual(f.messages[0].allowedMentions, { parse: [] });
        await restored.flush(); assert.equal(f.messages.length, 2);
        f.monitors.push(token, { status: 'down' });
        await restored.remove();
        assert.equal(f.db.prepare('SELECT count(*) n FROM discord_bot_outbox').get().n, 0);
    } finally { await f.close(); }
});

test('status command requires configured guild and ManageGuild, replies privately', async () => {
    const f = fixture();
    try {
        const bot = f.create(); await bot.save({ token: 'test-token' }); await bot.save({ channelId });
        f.monitors.create({ name: 'Production', check_type: 'pull', url: 'http://localhost' }, 'http://localhost');
        const replies = [];
        const interaction = { isChatInputCommand: () => true, commandName: 'ez-status', guildId: 'other-guild', memberPermissions: { has: () => true }, reply: async value => { replies.push(value); } };
        f.clients[0].emit('interactionCreate', interaction);
        await new Promise(resolve => setImmediate(resolve));
        assert.ok(!replies[0].content.includes('Production'));
        interaction.guildId = 'guild'; interaction.memberPermissions.has = () => false;
        f.clients[0].emit('interactionCreate', interaction);
        await new Promise(resolve => setImmediate(resolve));
        assert.ok(!replies[1].content.includes('Production'));
        interaction.memberPermissions.has = () => true;
        f.clients[0].emit('interactionCreate', interaction);
        await new Promise(resolve => setImmediate(resolve));
        assert.ok(replies[2].content.includes('Production'));
        assert.equal(replies[2].flags, 64);
    } finally { await f.close(); }
});
