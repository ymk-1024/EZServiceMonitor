import express from 'express';
import helmet from 'helmet';
import { createWebSession } from './src/router/webSession.mjs';
import dotenv from "dotenv";
import cookieParser from 'cookie-parser';
import routes from "./src/router/index.mjs"
import healthRoutes from './src/router/health.mjs';
import db, { databasePath } from './src/db/index.mjs';
import { createDiscordBotService, createTokenVault } from './src/service/discordBotService.mjs';
import { createDiscordRouter } from './src/router/discord.mjs';
import { migrate } from './src/db/migrations.mjs';
import { fileURLToPath } from 'node:url';
import { createMonitorService } from './src/service/monitorService.mjs';
import { createMonitorRouter } from './src/router/monitor.mjs';
import { createIntegrationKeyService } from './src/service/integrationKeyService.mjs';
import { createMonitorReadService } from './src/service/monitorReadService.mjs';
import { createIntegrationKeyRouter, createMonitorReadRouter } from './src/router/integrations.mjs';
import { createPublicUrlService } from './src/service/publicUrlService.mjs';
import { createServerSettingsRouter } from './src/router/serverSettings.mjs';
import { createVulnerabilityService } from './src/service/vulnerabilityService.mjs';
import { createVulnerabilityRouter } from './src/router/vulnerabilities.mjs';
import { createWolClientRouter } from './src/router/wolClient.mjs';

dotenv.config();

try {
    const directory = fileURLToPath(new URL('./migrations/', import.meta.url));
    const applied = migrate(db, directory, 'up');
    console.log(`Database initialized (${applied.length} migrations applied).`);
} catch (error) {
    console.error('Database initialization failed:', error.message);
    db.close();
    throw error;
}

const app = express();
const monitors = createMonitorService(db);
const integrationKeys = createIntegrationKeyService(db);
const discord = createDiscordBotService(db, monitors, { vault: createTokenVault(`${databasePath}.discord-key`) });
const vulnerabilities = createVulnerabilityService(db, { notify: content => discord.notifyVulnerability(content) });

const PORT = process.env.NODE_PORT || 3000;
const publicUrls = createPublicUrlService(db, {
    environmentUrl: process.env.PUBLIC_BASE_URL,
    defaultUrl: () => `http://localhost:${server.address().port}`,
});

const webSession = createWebSession(db, process.env.WEB_UI_PASSWORD);
app.use(cookieParser());
app.use('/api', webSession.authenticate);

app.use(helmet({
    // The management UI is also served over plain HTTP on LAN addresses.
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } },
    crossOriginOpenerPolicy: false,
    originAgentCluster: false,
}));

app.use('/api/web-session', webSession.router);
app.use('/api/vulnerabilities', createVulnerabilityRouter(vulnerabilities, { apiKey: process.env.MONITOR_API_KEY }));
app.use(express.json());

const uiDirectory = fileURLToPath(new URL('./dist/ui/', import.meta.url));
app.use('/app', express.static(uiDirectory));

app.get('/', (req, res) => {
    res.type('text/plain').send('Server is running');
});
app.use('/health', healthRoutes);

app.use("/api", routes);
app.use('/api/server-settings', createServerSettingsRouter(publicUrls, { apiKey: process.env.MONITOR_API_KEY }));
app.use('/api/wol-client', createWolClientRouter(db, { apiKey: process.env.MONITOR_API_KEY }));
app.use('/api/integration-keys', createIntegrationKeyRouter(integrationKeys, { apiKey: process.env.MONITOR_API_KEY }));
app.use('/api/v1', createMonitorReadRouter(createMonitorReadService(db, monitors), integrationKeys));
app.use('/api/discord', createDiscordRouter(discord, { apiKey: process.env.MONITOR_API_KEY }));
app.use('/api', createMonitorRouter(monitors, {
    apiKey: process.env.MONITOR_API_KEY,
    baseUrl: publicUrls.effectiveUrl,
}));
app.use((error, req, res, next) => {
    const status = error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) console.error('API request failed:', error.message);
    res.status(status).json({ error: status === 500 ? 'Internal server error' : error.message });
});

const server = app.listen(PORT, "::", () => {
    webSession.printSetupCode();
    monitors.start();
    void discord.start();
    vulnerabilities.start();
    const red = '\u001b[31m';
    const reset = '\u001b[0m';
    console.log(red + 'ちゃんとデバッグしましたか...？？？' + reset)
    console.log('動かないときはすべてのデータをコンソールに出力してみよう！');
    console.log('　　')
    console.log(`Server is running on http://localhost:${server.address().port}`);
    console.log(`Monitor UI: http://localhost:${server.address().port}/app/`);
    console.log('　　')
    console.log('Stop the server with Ctrl + C');

});

let shuttingDown = false;
const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const stopped = Promise.all([monitors.stop(), vulnerabilities.stop()]).then(() => discord.stop());
    server.close(async () => {
        await stopped;
        db.close();
    });
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
