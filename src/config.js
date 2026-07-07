// Configuración centralizada por variables de entorno.
// Cambiar de "mi PC" a "servidor externo" = cambiar estas variables, no el código.
import 'dotenv/config';

export const config = {
  port:        parseInt(process.env.PORT || '3000', 10),
  dbFile:      process.env.DB_FILE || './data/imperio.db',
  corsOrigin:  process.env.CORS_ORIGIN || '*',      // en producción: el dominio de tu juego
  nodeEnv:     process.env.NODE_ENV || 'development',
  // Anti-abuso: tope de € "ganados" plausibles por segundo entre guardados (ver economySim.js
  // para el cálculo real; esto es un tope adicional opcional, desactivado por defecto).
  maxSaveRate: parseFloat(process.env.MAX_SAVE_RATE || '1e9'),
  rateWindowMs: parseInt(process.env.RATE_WINDOW_MS || '60000', 10),
  rateMax:      parseInt(process.env.RATE_MAX || '120', 10),   // peticiones por ventana e IP
  // Límite EXTRA (más estricto) para endpoints sensibles de auth: /login, /register, /password/*.
  // Frena fuerza bruta de credenciales y spam de emails de recuperación.
  rateAuthWindowMs: parseInt(process.env.RATE_AUTH_WINDOW_MS || String(15 * 60 * 1000), 10),
  rateAuthMax:      parseInt(process.env.RATE_AUTH_MAX || '50', 10),
  // El PRIMER guardado de una cuenta puede llegar tras jugar un buen rato en local, sin
  // servidor, antes de registrarse — el servidor no tiene forma de saber cuánto. Le damos ese
  // guardado (solo ese) un margen de tiempo fijo y generoso, pero acotado, en vez de juzgarlo
  // por el segundo que ha pasado desde el registro. A partir del segundo guardado se usa el
  // tiempo real transcurrido, como siempre.
  primerGuardadoGraciaSeg: parseInt(process.env.PRIMER_GUARDADO_GRACIA_SEG || String(48 * 3600), 10),
  // Config remota (GET /api/config): archivo editable en caliente — se relee en cada petición,
  // así que cambiar un flag/balance es editar este JSON y guardar, sin reiniciar ni re-publicar.
  configRemotaFile: process.env.CONFIG_REMOTA_FILE || './config/remota.json',
  // Live-ops (GET /api/eventos): eventos/temporada editables en caliente, mismo patrón.
  eventosFile: process.env.EVENTOS_FILE || './config/eventos.json',
};
