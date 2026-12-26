import http from 'node:http';
import path from 'node:path';
import { createApp } from './app.js';
import { ensureAdmin } from './auth.js';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { purgeUsage } from './usage.js';

const config = loadConfig();
const db = openDb(path.join(config.dataDir, 'ogaspendio.db'), { backups: config.backupsKept });
await ensureAdmin(db, config);
const purge = () => { try { purgeUsage(db); } catch (e) { console.error('[uso]', e); } };
purge(); setInterval(purge, 864e5).unref();
const server = http.createServer(createApp({ db, config }));
server.listen(config.port, () => console.log(`[server] escuchando en el puerto ${config.port}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => {
  server.close(() => { db.close(); process.exit(0); });
  server.closeIdleConnections();
  setTimeout(() => server.closeAllConnections(), 1500).unref();
});
