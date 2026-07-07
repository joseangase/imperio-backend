import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { fileURLToPath } from 'node:url';
import { config as configBase } from './config.js';
import { openDb, migrate, q } from './db.js';
import { mailerConsola } from './lib/mailer.js';
import { accountsRouter } from './routes/accounts.js';
import { saveRouter } from './routes/save.js';
import { leaderboardRouter } from './routes/leaderboard.js';
import { clansRouter } from './routes/clans.js';
import { missionsRouter } from './routes/missions.js';
import { remoteConfigRouter } from './routes/remoteConfig.js';
import { eventosRouter } from './routes/eventos.js';
import { paseRouter } from './routes/pase.js';
import { personalRouter } from './routes/personal.js';
import { pedidosRouter } from './routes/pedidos.js';
import { recetarioRouter } from './routes/recetario.js';
import { visitasRouter } from './routes/visitas.js';

// createApp recibe la BD (para inyectar una de test) y opciones: { mailer } (transporte de email,
// por defecto el de consola que NO envía) y { config } (overrides puntuales, p. ej. límites de
// rate bajos en un test). Así el servidor es 100% testeable sin tocar nada global.
export function createApp(db, opciones = {}) {
  const config = { ...configBase, ...(opciones.config || {}) };
  const mailer = opciones.mailer || mailerConsola;
  // Hallazgo de la auditoría de integración (BAJA, arreglado): el mailer de consola imprime los
  // códigos de recuperación en los logs — perfecto en desarrollo, peligroso en producción si a
  // alguien se le olvida enchufar el proveedor real. Aviso alto y claro (no bloqueamos: mejor
  // un servidor vivo con warning que un despliegue caído).
  if (config.nodeEnv === 'production' && mailer === mailerConsola) {
    console.warn('⚠️ PRODUCCIÓN SIN PROVEEDOR DE EMAIL: los códigos de recuperación de contraseña '
      + 'se están imprimiendo en los logs (mailer de consola). Configura el mailer real (src/lib/mailer.js).');
  }
  const queries = q(db);
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '256kb' }));
  app.use(rateLimit({ windowMs: config.rateWindowMs, max: config.rateMax, standardHeaders: true, legacyHeaders: false }));
  // Límite EXTRA para endpoints sensibles (fuerza bruta de login, spam de resets, registros masivos).
  const limiteAuth = rateLimit({ windowMs: config.rateAuthWindowMs, max: config.rateAuthMax,
    standardHeaders: true, legacyHeaders: false });
  app.use(['/api/login', '/api/register', '/api/password'], limiteAuth);

  app.get('/api/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));

  app.use('/api', accountsRouter(queries, mailer));
  app.use('/api', saveRouter(queries, config));
  app.use('/api', leaderboardRouter(queries));
  app.use('/api', visitasRouter(queries));  // ANTES de clans: /clans/miembros no debe caer en /clans/:id
  app.use('/api', clansRouter(queries, config));
  app.use('/api', missionsRouter(queries, config));
  app.use('/api', remoteConfigRouter(config.configRemotaFile)); // pública, sin auth: solo flags/balance
  app.use('/api', eventosRouter(config.eventosFile));           // live-ops: eventos/temporada (pública)
  app.use('/api', paseRouter(queries, config));                 // pase de temporada (verificado en servidor)
  app.use('/api', personalRouter(queries, config));             // empleados: bolsa diaria + fichaje verificado
  app.use('/api', pedidosRouter(queries, config));              // pedidos especiales de las horas punta
  app.use('/api', recetarioRouter(queries, config));            // recetario coleccionable (server-owned)

  // 404 + manejador de errores homogéneo (no filtra detalles internos).
  app.use((_req, res) => res.status(404).json({ error: 'no_encontrado' }));
  app.use((err, _req, res, _next) => {
    // JSON malformado del cliente = 400 suyo, no un 500 nuestro (ni ensucia la métrica de 5xx).
    if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
      return res.status(400).json({ error: 'body_invalido' });
    }
    if (config.nodeEnv !== 'production') console.error(err);
    try { queries.contarEvento('error_5xx'); } catch {}   // observabilidad mínima (scripts/metricas.mjs)
    res.status(500).json({ error: 'error_interno' });
  });
  return app;
}

// Arranque real solo si se ejecuta directamente (no al importarlo desde el test).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const db = migrate(openDb(configBase.dbFile));
  createApp(db).listen(configBase.port, () => {
    console.log(`🍺 Imperio backend en http://localhost:${configBase.port}  (BD: ${configBase.dbFile}, entorno: ${configBase.nodeEnv})`);
  });
}
