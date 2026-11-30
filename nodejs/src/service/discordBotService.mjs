import { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits, MessageFlags, escapeMarkdown } from 'discord.js';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const command = { name: 'ez-status', description: 'EZ Monitor の監視状態を表示します', defaultMemberPermissions: '32', contexts: [0] };
const requiredPermissions = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
const sendable = channel => channel && [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)
    && channel.permissionsFor(channel.guild.members.me)?.has(requiredPermissions);

// The installation key is stored separately from SQLite and is never returned through the API.
export function createTokenVault(keyPath) {
    function key() {
        try { return readFileSync(keyPath); }
        catch (error) {
            if (error.code !== 'ENOENT') throw error;
            try { writeFileSync(keyPath, randomBytes(32), { flag: 'wx', mode: 0o600 }); }
            catch (writeError) { if (writeError.code !== 'EEXIST') throw writeError; }
            return readFileSync(keyPath);
        }
    }
    return {
        encrypt(token) {
            const iv = randomBytes(12);
            const cipher = createCipheriv('aes-256-gcm', key(), iv);
            const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
            return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
        },
        decrypt(value) {
            const data = Buffer.from(value, 'base64');
            const cipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
            cipher.setAuthTag(data.subarray(12, 28));
            return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
        },
    };
}

export function createDiscordBotService(db, monitors, { vault, clientFactory = () => new Client({ intents: [GatewayIntentBits.Guilds], allowedMentions: { parse: [] } }), connectTimeout = 20000 } = {}) {
    let client;
    let pendingClient;
    let busy = false;
    let stopping = false;
    let timer;
    let delivery;
    let lastError = '';
    let lastSentAt = null;
    let operation;
    const settings = () => db.prepare('SELECT * FROM discord_bot_settings WHERE id = 1').get();
    function status() {
        const saved = settings();
        return { configured: !!saved, connected: !!client?.isReady(), busy,
            botName: client?.user?.tag ?? null, channelId: saved?.channel_id ?? '', error: lastError, lastSentAt,
            inviteUrl: client?.application ? `https://discord.com/oauth2/authorize?client_id=${client.application.id}&scope=bot%20applications.commands&permissions=3072` : null };
    }
    async function interaction(interaction) {
        if (!interaction.isChatInputCommand() || interaction.commandName !== command.name) return;
        try {
            const channelId = settings()?.channel_id;
            const destination = channelId && await client.channels.fetch(channelId);
            if (!destination || destination.guildId !== interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
                await interaction.reply({ content: '通知先サーバーの「サーバー管理」権限を持つユーザーのみ利用できます。', flags: MessageFlags.Ephemeral });
                return;
            }
            const rows = monitors.list();
            const labels = { up: '正常', down: '障害', warning: '警告', unknown: '確認待ち' };
            const counts = Object.fromEntries(['up', 'down', 'warning', 'unknown', 'paused'].map(state => [state, rows.filter(row => (row.enabled ? row.state?.status || 'unknown' : 'paused') === state).length]));
            const lines = rows.slice(0, 15).map(row => `${escapeMarkdown(row.name).slice(0, 70)}: ${row.enabled ? labels[row.state?.status] || '確認待ち' : '停止中'}`);
            await interaction.reply({ content: [`EZ Monitor / 全 ${rows.length} 件`, `正常 ${counts.up}・警告 ${counts.warning}・障害 ${counts.down}・確認待ち ${counts.unknown}・停止 ${counts.paused}`, ...lines, ...(rows.length > 15 ? ['ほかの監視は管理画面で確認してください。'] : [])].join('\n'), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
        } catch { lastError = '状態コマンドの応答に失敗しました。Discord の接続と権限を確認してください。'; }
    }
    async function connect(token) {
        const candidate = clientFactory();
        pendingClient = candidate;
        candidate.on('error', () => { lastError = 'Discord 接続エラーが発生しました。'; });
        candidate.on('interactionCreate', value => { if (candidate === client) void interaction(value); });
        let timeout;
        try {
            const ready = candidate.isReady() ? Promise.resolve() : new Promise(resolve => candidate.once('clientReady', resolve));
            await Promise.race([
                (async () => {
                    await candidate.login(token);
                    await ready;
                    await candidate.application.commands.create(command);
                })(),
                new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('timeout')), connectTimeout); }),
            ]);
            if (stopping) throw new Error('stopped');
            return candidate;
        } catch {
            await candidate.destroy();
            fail('Discord に接続できません。Bot トークン・ネットワーク・アプリの設定を確認してください。', 400);
        } finally { clearTimeout(timeout); if (pendingClient === candidate) pendingClient = undefined; }
    }
    async function exclusive(action) {
        if (busy || delivery) fail('Discord の処理中です。少し待って再試行してください。', 409);
        if (stopping) fail('サーバーを停止中です。', 503);
        busy = true;
        operation = action();
        try { return await operation; } finally { busy = false; operation = undefined; }
    }
    async function channels() {
        if (!client?.isReady()) fail('Bot を先に接続してください。');
        try {
            const result = [];
            for (const guild of client.guilds.cache.values()) {
                const all = await guild.channels.fetch();
                for (const channel of all.values()) if (sendable(channel)) result.push({ id: channel.id, name: `${guild.name} / #${channel.name}` });
            }
            return result.sort((a, b) => a.name.localeCompare(b.name));
        } catch { fail('チャンネルを取得できません。Bot の招待と閲覧権限を確認してください。'); }
    }
    async function destination(channelId) {
        if (!client?.isReady()) fail('Bot が接続されていません。');
        let channel;
        try { channel = await client.channels.fetch(channelId); } catch { /* Return a safe error below. */ }
        if (!sendable(channel)) fail('通知先を利用できません。チャンネルの閲覧・メッセージ送信権限を確認してください。');
        return channel;
    }
    function flush() {
        if (delivery || busy || stopping || !client?.isReady()) return delivery;
        delivery = (async () => {
            for (const row of db.prepare('SELECT * FROM discord_bot_outbox ORDER BY id LIMIT 10').all()) {
                if (stopping) break;
                try {
                    const channel = await destination(row.channel_id);
                    await channel.send({ content: `${row.kind === 'down' ? '🔴 障害発生' : '🟢 復旧'}: ${escapeMarkdown(row.name)}\n${row.occurred_at}`, allowedMentions: { parse: [] } });
                    db.prepare('DELETE FROM discord_bot_outbox WHERE id = ?').run(row.id);
                    lastSentAt = new Date().toISOString();
                    lastError = '';
                } catch { lastError = '通知を送信できません。接続と通知先の権限を確認してください。未送信通知は再試行します。'; break; }
            }
        })().finally(() => { delivery = undefined; });
        return delivery;
    }
    return {
        status, channels, flush,
        async notifyVulnerability(content) {
            if (!client?.isReady() || !settings()?.channel_id) return false;
            const channel = await destination(settings().channel_id);
            await channel.send({ content, allowedMentions: { parse: [] } });
            return true;
        },
        async save(input) { await exclusive(async () => {
            if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !['token', 'channelId'].includes(key))) fail('設定形式が不正です。');
            if (input.token !== undefined) {
                if (typeof input.token !== 'string' || !input.token.trim() || input.token.length > 500) fail('Bot トークンを入力してください。');
                if (input.channelId !== undefined) fail('トークンの接続後に通知先を選択してください。');
                const cipher = vault.encrypt(input.token.trim());
                const candidate = await connect(input.token.trim());
                try {
                    db.transaction(() => {
                        db.prepare('INSERT INTO discord_bot_settings (id, token_cipher) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET token_cipher=excluded.token_cipher, channel_id=NULL').run(cipher);
                        db.prepare('DELETE FROM discord_bot_outbox').run();
                    })();
                } catch (error) { await candidate.destroy(); throw error; }
                const previous = client;
                client = candidate;
                await previous?.destroy();
            } else {
                if (typeof input.channelId !== 'string' || !/^\d{16,22}$/.test(input.channelId)) fail('通知先チャンネルを選択してください。');
                await destination(input.channelId);
                if (settings()?.channel_id !== input.channelId) db.transaction(() => {
                    db.prepare('DELETE FROM discord_bot_outbox').run();
                    db.prepare('UPDATE discord_bot_settings SET channel_id = ? WHERE id = 1').run(input.channelId);
                })();
            }
            lastError = '';
        }); return status(); },
        async test() { await exclusive(async () => {
            const channel = await destination(settings()?.channel_id);
            try { await channel.send({ content: '✅ EZ Monitor のテスト通知です。障害・復旧通知の送信先が設定されました。', allowedMentions: { parse: [] } }); }
            catch { fail('テスト通知を送信できません。送信権限を確認してください。'); }
            lastSentAt = new Date().toISOString(); lastError = '';
        }); return status(); },
        async remove() { await exclusive(async () => {
            await client?.destroy(); client = undefined;
            db.transaction(() => { db.prepare('DELETE FROM discord_bot_outbox').run(); db.prepare('DELETE FROM discord_bot_settings').run(); })();
            lastError = ''; lastSentAt = null;
        }); return status(); },
        async start() {
            timer = setInterval(() => { void flush(); }, 5000); timer.unref?.();
            const saved = settings();
            if (saved) {
                try { await exclusive(async () => { client = await connect(vault.decrypt(saved.token_cipher)); }); }
                catch { lastError = '保存済み Bot の接続に失敗しました。トークンを入力して再接続してください。'; }
            }
        },
        async stop() {
            stopping = true; clearInterval(timer);
            await pendingClient?.destroy();
            await operation?.catch(() => {});
            await delivery;
            await client?.destroy();
        },
    };
}
