import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { openDb, migrate, q } from './db.js';
import { accountsRouter } from './routes/accounts.js';
import { saveRouter } from './routes/save.js';
import { leaderboardRouter } from './routes/leaderboard.js';
import { clansRouter } from './routes/clans.js';
import { missionsRouter } from './routes/missions.js';
import { remoteConfigRouter } from './routes/remoteConfig.js';

// createApp recibe la BD para poder inyectar una de test. Así el servidor es testeable.
export function createApp(db) {
  const queries = q(db);
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '256kb' }));
  app.use(rateLimit({ windowMs: config.rateWindowMs, max: config.rateMax, standardHeaders: true, legacyHeaders: false }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));

  app.use('/api', accountsRouter(queries));
  app.use('/api', saveRouter(queries, config));
  app.use('/api', leaderboardRouter(queries));
  app.use('/api', clansRouter(queries));
  app.use('/api', missionsRouter(queries));
  app.use('/api', remoteConfigRouter(config.configRemotaFile)); // pública, sin auth: solo flags/balance

  // 404 + manejador de errores homogéneo (no filtra detalles internos).
  app.use((_req, res) => res.status(404).json({ error: 'no_encontrado' }));
  app.use((err, _req, res, _next) => {
    if (config.nodeEnv !== 'production') console.error(err);
    res.status(500).json({ error: 'error_interno' });
  });
  return app;
}

// Arranque real solo si se ejecuta directamente (no al importarlo desde el test).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const db = migrate(openDb(config.dbFile));
  createApp(db).listen(config.port, () => {
    console.log(`🍺 Imperio backend en http://localhost:${config.port}  (BD: ${config.dbFile}, entorno: ${config.nodeEnv})`);
  });
}
