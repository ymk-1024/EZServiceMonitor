import express from 'express';
import helmet from 'helmet';
import dotenv from "dotenv";
import cookieParser from 'cookie-parser';
import routes from "./src/router/index.mjs"
import healthRoutes from './src/router/health.mjs';
import db from './src/db/index.mjs';
import { migrate } from './src/db/migrations.mjs';
import { fileURLToPath } from 'node:url';
import { createMonitorService } from './src/service/monitorService.mjs';
import { createMonitorRouter } from './src/router/monitor.mjs';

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

const PORT = process.env.NODE_PORT || 3000;

app.use(express.json());
app.use(cookieParser());

app.use(helmet());

const uiDirectory = fileURLToPath(new URL('./dist/ui/', import.meta.url));
app.use('/app', express.static(uiDirectory));

app.get('/', (req, res) => {
    res.type('text/plain').send('Server is running');
});
app.use('/health', healthRoutes);

app.use("/api", routes);
app.use('/api', createMonitorRouter(monitors, {
    apiKey: process.env.MONITOR_API_KEY,
    baseUrl: () => process.env.PUBLIC_BASE_URL || `http://localhost:${server.address().port}`,
}));
app.use((error, req, res, next) => {
    const status = error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) console.error('API request failed:', error.message);
    res.status(status).json({ error: status === 500 ? 'Internal server error' : error.message });
});

const server = app.listen(PORT, "::", () => {
    monitors.start();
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
    const stopped = monitors.stop();
    server.close(async () => {
        await stopped;
        db.close();
    });
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
