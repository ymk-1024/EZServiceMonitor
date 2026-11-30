import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const directory = mkdtempSync(join(tmpdir(), 'ez-ui-'));
process.env.SQLITE_PATH = join(directory, 'ui-test.sqlite');
process.env.NODE_PORT = '3187';
process.env.MONITOR_API_KEY = 'ui-integration-key';
process.env.WEB_UI_PASSWORD = 'ui-test-password';
process.env.PUBLIC_BASE_URL = 'http://127.0.0.1:3187';
process.on('exit', () => {
  try { rmSync(directory, { recursive: true, force: true }); } catch { /* The OS may still be releasing a file handle. */ }
});
await import('../server.mjs');

const { createServer } = await import('node:http');
const metricsServer = createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const send = () => res.end(JSON.stringify({ stats: { cpu: 42.5 }, ready: true, name: 'worker' }));
  if (req.url === '/slow-metrics') setTimeout(send, 80); else send();
});
metricsServer.listen(3188, '127.0.0.1');
process.once('SIGTERM', () => metricsServer.close());
process.once('SIGINT', () => metricsServer.close());
