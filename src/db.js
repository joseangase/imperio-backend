// Capa de datos sobre node:sqlite (SQLite integrado en Node ≥ 22.5, sin compilar nada).
// Todo el acceso a datos pasa por aquí, así migrar a Postgres luego es cambiar solo este archivo.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

export function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id            TEXT PRIMARY KEY,
      email         TEXT UNIQUE NOT NULL,
      token         TEXT UNIQUE NOT NULL,
      password_hash TEXT,
      name          TEXT NOT NULL,
      country       TEXT NOT NULL DEFAULT 'XX',
      ads_consent   INTEGER NOT NULL DEFAULT 0,
      consent_ts    INTEGER,
      total_ganado  REAL NOT NULL DEFAULT 0,
      clan_id       TEXT,
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tokens (
      token      TEXT PRIMARY KEY,
      player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS saves (
      player_id  TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      state      TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS clans (
      id         TEXT PRIMARY KEY,
      name       TEXT UNIQUE NOT NULL,
      tag        TEXT NOT NULL,
      owner_id   TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_players_total   ON players(total_ganado DESC);
    CREATE INDEX IF NOT EXISTS idx_players_country ON players(country);
    CREATE INDEX IF NOT EXISTS idx_players_clan    ON players(clan_id);
    CREATE INDEX IF NOT EXISTS idx_tokens_player   ON tokens(player_id);
    -- Autoridad económica (ARQUITECTURA-BACKEND.md §3): cada vez que el aumento de totalGanado
    -- que manda un cliente supera la cota REFINADA del servidor se apunta aquí (en shadow para
    -- que el dueño valide el modelo; en enforce, además, aplicado=1 = se recortó de verdad).
    CREATE TABLE IF NOT EXISTS discrepancias (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id         TEXT NOT NULL,
      ts                INTEGER NOT NULL,
      dt_seg            REAL NOT NULL,
      aumento_cliente   REAL NOT NULL,
      aumento_plausible REAL NOT NULL,
      ratio             REAL NOT NULL,
      modo              TEXT NOT NULL,
      aplicado          INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_discrepancias_player ON discrepancias(player_id);
    -- Reset de contraseña: se guarda el HASH del token (nunca el token), un solo uso, caduca.
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY,
      player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      expira     INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    -- Observabilidad mínima: contadores diarios (guardados, discrepancias, errores 5xx...).
    CREATE TABLE IF NOT EXISTS metricas_eventos (
      dia  TEXT NOT NULL,
      tipo TEXT NOT NULL,
      n    INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (dia, tipo)
    );
    -- Clanes vivos (ARQUITECTURA-CLANES.md): aporte acumulado por jugador/semana al bote.
    CREATE TABLE IF NOT EXISTS clan_aportes (
      clan_id   TEXT NOT NULL,
      semana    TEXT NOT NULL,
      player_id TEXT NOT NULL,
      cantidad  REAL NOT NULL DEFAULT 0,
      recompensa_reclamada INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (clan_id, semana, player_id)
    );
    -- Bono semanal por cumplir la meta: una sola vez por clan y semana (mutex por PK).
    CREATE TABLE IF NOT EXISTS clan_bonos_semana (
      clan_id TEXT NOT NULL, semana TEXT NOT NULL, PRIMARY KEY (clan_id, semana)
    );
    -- Foto del cierre de cada temporada de liga (por clan) + mutex de liquidación + reclamos.
    CREATE TABLE IF NOT EXISTS ligas_historial (
      temporada TEXT NOT NULL, clan_id TEXT NOT NULL,
      liga INTEGER NOT NULL, puntos REAL NOT NULL, posicion INTEGER NOT NULL,
      resultado TEXT NOT NULL,
      PRIMARY KEY (temporada, clan_id)
    );
    CREATE TABLE IF NOT EXISTS temporadas_liga (
      temporada TEXT PRIMARY KEY, liquidada_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS liga_recompensas (
      temporada TEXT NOT NULL, player_id TEXT NOT NULL, PRIMARY KEY (temporada, player_id)
    );
    -- Muro del clan: construido pero APAGADO por flag (flags.muroClanActivo, defecto false).
    CREATE TABLE IF NOT EXISTS clan_muro (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clan_id TEXT NOT NULL, player_id TEXT NOT NULL,
      texto TEXT NOT NULL, created_at INTEGER NOT NULL,
      reportes INTEGER NOT NULL DEFAULT 0, oculto INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS muro_reportes (
      mensaje_id INTEGER NOT NULL, player_id TEXT NOT NULL, PRIMARY KEY (mensaje_id, player_id)
    );
    CREATE INDEX IF NOT EXISTS idx_muro_clan ON clan_muro(clan_id, created_at DESC);
    -- Visitas de clan (ARQUITECTURA-VISITAS.md): propina diaria mutua y me-gusta persistente.
    CREATE TABLE IF NOT EXISTS propinas (
      dia TEXT NOT NULL, de_id TEXT NOT NULL, a_id TEXT NOT NULL, PRIMARY KEY (dia, de_id, a_id)
    );
    CREATE TABLE IF NOT EXISTS likes_ciudad (
      de_id TEXT NOT NULL, a_id TEXT NOT NULL, PRIMARY KEY (de_id, a_id)
    );
  `);
  // Migración suave para BDs ya existentes creadas antes de añadir password_hash.
  const cols = db.prepare("PRAGMA table_info(players)").all();
  if (!cols.some((c) => c.name === 'password_hash')) {
    db.exec('ALTER TABLE players ADD COLUMN password_hash TEXT');
  }
  // Migración suave de clanes → ligas (ARQUITECTURA-CLANES.md): clanes de antes entran en
  // Bronce con 0 puntos y se incorporan a la temporada vigente en su primer toque (ver
  // liquidarTemporadaSiToca en src/lib/clanes.js). Nada se pierde.
  const colsClans = db.prepare("PRAGMA table_info(clans)").all();
  if (!colsClans.some((c) => c.name === 'liga')) {
    db.exec("ALTER TABLE clans ADD COLUMN liga INTEGER NOT NULL DEFAULT 1");
    db.exec("ALTER TABLE clans ADD COLUMN puntos_temporada REAL NOT NULL DEFAULT 0");
    db.exec("ALTER TABLE clans ADD COLUMN temporada TEXT");
  }
  // Backfill: cuentas de antes de esta migración solo tenían token en players.token.
  db.exec(`INSERT OR IGNORE INTO tokens (token, player_id, created_at)
           SELECT token, id, created_at FROM players`);
  return db;
}

const generarToken = () => randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');

// ---- Jugadores / cuentas ----
export const q = (db) => ({
  createPlayer({ email, name, country, adsConsent, passwordHash }) {
    const now = Date.now();
    const id = randomUUID(), token = generarToken();
    db.prepare(`INSERT INTO players (id,email,token,password_hash,name,country,ads_consent,consent_ts,total_ganado,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?,0,?,?)`)
      .run(id, email, token, passwordHash, name, country, adsConsent ? 1 : 0, adsConsent ? now : null, now, now);
    db.prepare('INSERT INTO tokens (token,player_id,created_at) VALUES (?,?,?)').run(token, id, now);
    return { id, token, name, country };
  },
  // Nuevo token de sesión para un login (permite varios dispositivos a la vez con la misma cuenta).
  createToken(playerId) {
    const token = generarToken();
    db.prepare('INSERT INTO tokens (token,player_id,created_at) VALUES (?,?,?)').run(token, playerId, Date.now());
    return token;
  },
  getByEmail:  (email) => db.prepare('SELECT * FROM players WHERE email = ?').get(email),
  getByToken:  (token) => db.prepare(
    'SELECT p.* FROM players p JOIN tokens t ON t.player_id = p.id WHERE t.token = ?'
  ).get(token),
  getById:     (id)    => db.prepare('SELECT * FROM players WHERE id = ?').get(id),
  setConsent(id, consent) {
    db.prepare('UPDATE players SET ads_consent=?, consent_ts=?, updated_at=? WHERE id=?')
      .run(consent ? 1 : 0, Date.now(), Date.now(), id);
  },
  deletePlayer: (id) => db.prepare('DELETE FROM players WHERE id = ?').run(id),

  // ---- Guardado ----
  getSave: (playerId) => db.prepare('SELECT state, updated_at FROM saves WHERE player_id = ?').get(playerId),
  putSave(playerId, state) {
    db.prepare(`INSERT INTO saves (player_id,state,updated_at) VALUES (?,?,?)
                ON CONFLICT(player_id) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at`)
      .run(playerId, state, Date.now());
  },
  updatePlayerMeta(id, { total, name, country }) {
    const p = this.getById(id);
    db.prepare('UPDATE players SET total_ganado=?, name=?, country=?, updated_at=? WHERE id=?')
      .run(total, name ?? p.name, country ?? p.country, Date.now(), id);
  },

  // ---- Ranking (por euros GANADOS jugando; nunca comprados) ----
  topWorld:   (limit) => db.prepare('SELECT name,country,total_ganado FROM players ORDER BY total_ganado DESC LIMIT ?').all(limit),
  topCountry: (code, limit) => db.prepare('SELECT name,country,total_ganado FROM players WHERE country=? ORDER BY total_ganado DESC LIMIT ?').all(code, limit),
  rankWorld:   (total) => db.prepare('SELECT COUNT(*)+1 AS r FROM players WHERE total_ganado > ?').get(total).r,
  rankCountry: (code, total) => db.prepare('SELECT COUNT(*)+1 AS r FROM players WHERE country=? AND total_ganado > ?').get(code, total).r,

  // ---- Clanes ----
  createClan({ name, tag, ownerId }) {
    const id = randomUUID();
    db.prepare('INSERT INTO clans (id,name,tag,owner_id,created_at) VALUES (?,?,?,?,?)').run(id, name, tag, ownerId, Date.now());
    db.prepare('UPDATE players SET clan_id=? WHERE id=?').run(id, ownerId);
    return { id, name, tag };
  },
  getClanByName: (name) => db.prepare('SELECT * FROM clans WHERE name = ?').get(name),
  getClan:       (id)   => db.prepare('SELECT * FROM clans WHERE id = ?').get(id),
  setPlayerClan: (playerId, clanId) => db.prepare('UPDATE players SET clan_id=? WHERE id=?').run(clanId, playerId),
  clanMembers:   (clanId) => db.prepare('SELECT name,total_ganado FROM players WHERE clan_id=? ORDER BY total_ganado DESC').all(clanId),
  clanLeaderboard: (limit) => db.prepare(`
    SELECT c.id, c.name, c.tag, COUNT(p.id) AS miembros, COALESCE(SUM(p.total_ganado),0) AS total
    FROM clans c LEFT JOIN players p ON p.clan_id = c.id
    GROUP BY c.id ORDER BY total DESC LIMIT ?`).all(limit),

  // ---- Clanes vivos: aportes, ligas y temporada (ARQUITECTURA-CLANES.md) ----
  clanMiembrosN: (clanId) => db.prepare('SELECT COUNT(*) AS n FROM players WHERE clan_id=?').get(clanId).n,
  aporteDe: (clanId, semana, playerId) =>
    db.prepare('SELECT * FROM clan_aportes WHERE clan_id=? AND semana=? AND player_id=?').get(clanId, semana, playerId),
  sumarAporte(clanId, semana, playerId, cantidad) {
    db.prepare(`INSERT INTO clan_aportes (clan_id,semana,player_id,cantidad) VALUES (?,?,?,?)
                ON CONFLICT(clan_id,semana,player_id) DO UPDATE SET cantidad = cantidad + excluded.cantidad`)
      .run(clanId, semana, playerId, cantidad);
    db.prepare('UPDATE clans SET puntos_temporada = puntos_temporada + ? WHERE id=?').run(cantidad, clanId);
  },
  progresoSemana: (clanId, semana) =>
    db.prepare('SELECT COALESCE(SUM(cantidad),0) AS s FROM clan_aportes WHERE clan_id=? AND semana=?').get(clanId, semana).s,
  marcarRecompensaSemanal: (clanId, semana, playerId) =>
    db.prepare('UPDATE clan_aportes SET recompensa_reclamada=1 WHERE clan_id=? AND semana=? AND player_id=?')
      .run(clanId, semana, playerId),
  // Bono de meta cumplida: INSERT OR IGNORE como mutex → solo la primera vez devuelve cambio.
  intentarBonoSemanal(clanId, semana, bono) {
    const r = db.prepare('INSERT OR IGNORE INTO clan_bonos_semana (clan_id,semana) VALUES (?,?)').run(clanId, semana);
    if (r.changes > 0) db.prepare('UPDATE clans SET puntos_temporada = puntos_temporada + ? WHERE id=?').run(bono, clanId);
    return r.changes > 0;
  },
  clanesDeTemporadaDistinta: (temporada) =>
    db.prepare('SELECT * FROM clans WHERE temporada IS NULL OR temporada != ?').all(temporada),
  fijarTemporadaClan: (clanId, temporada, liga) =>
    db.prepare('UPDATE clans SET temporada=?, liga=?, puntos_temporada=0 WHERE id=?').run(temporada, liga, clanId),
  // Mutex de liquidación: solo la petición que consigue insertar la temporada liquida.
  intentarLiquidarTemporada: (temporada) =>
    db.prepare('INSERT OR IGNORE INTO temporadas_liga (temporada, liquidada_at) VALUES (?,?)').run(temporada, Date.now()).changes > 0,
  escribirHistorialLiga: (temporada, clanId, liga, puntos, posicion, resultado) =>
    db.prepare(`INSERT OR REPLACE INTO ligas_historial (temporada,clan_id,liga,puntos,posicion,resultado)
                VALUES (?,?,?,?,?,?)`).run(temporada, clanId, liga, puntos, posicion, resultado),
  historialLigaDe: (temporada, clanId) =>
    db.prepare('SELECT * FROM ligas_historial WHERE temporada=? AND clan_id=?').get(temporada, clanId),
  intentarReclamoTemporada: (temporada, playerId) =>
    db.prepare('INSERT OR IGNORE INTO liga_recompensas (temporada,player_id) VALUES (?,?)').run(temporada, playerId).changes > 0,
  clanLeaderboardTemporada: (temporada, liga, limit) => db.prepare(`
    SELECT c.id, c.name, c.tag, c.liga, c.puntos_temporada AS puntos, COUNT(p.id) AS miembros
    FROM clans c LEFT JOIN players p ON p.clan_id = c.id
    WHERE c.temporada = ? ${liga ? 'AND c.liga = ?' : ''}
    GROUP BY c.id ORDER BY c.puntos_temporada DESC, c.name ASC LIMIT ?`)
    .all(...(liga ? [temporada, liga, limit] : [temporada, limit])),

  // ---- Muro del clan (APAGADO por flag; ver routes/clans.js) ----
  muroPublicar: (clanId, playerId, texto) =>
    db.prepare('INSERT INTO clan_muro (clan_id,player_id,texto,created_at) VALUES (?,?,?,?)')
      .run(clanId, playerId, texto, Date.now()),
  muroUltimoDe: (clanId, playerId) =>
    db.prepare('SELECT created_at FROM clan_muro WHERE clan_id=? AND player_id=? ORDER BY created_at DESC LIMIT 1').get(clanId, playerId),
  muroMensajes: (clanId, limit) => db.prepare(`
    SELECT m.id, m.texto, m.created_at, m.reportes, p.name AS autor
    FROM clan_muro m LEFT JOIN players p ON p.id = m.player_id
    WHERE m.clan_id=? AND m.oculto=0 ORDER BY m.created_at DESC LIMIT ?`).all(clanId, limit),
  muroMensaje: (id) => db.prepare('SELECT * FROM clan_muro WHERE id=?').get(id),
  muroReportar(mensajeId, playerId, umbral) {
    const r = db.prepare('INSERT OR IGNORE INTO muro_reportes (mensaje_id,player_id) VALUES (?,?)').run(mensajeId, playerId);
    if (r.changes === 0) return { nuevo: false };
    db.prepare('UPDATE clan_muro SET reportes = reportes + 1 WHERE id=?').run(mensajeId);
    const m = db.prepare('SELECT reportes FROM clan_muro WHERE id=?').get(mensajeId);
    if (m && m.reportes >= umbral) db.prepare('UPDATE clan_muro SET oculto=1 WHERE id=?').run(mensajeId);
    return { nuevo: true, reportes: m ? m.reportes : 1 };
  },

  // ---- Visitas de clan ----
  clanMiembrosConId: (clanId) => db.prepare('SELECT id,name FROM players WHERE clan_id=? ORDER BY total_ganado DESC').all(clanId),
  propinaExiste: (dia, de, a) => db.prepare('SELECT 1 FROM propinas WHERE dia=? AND de_id=? AND a_id=?').get(dia, de, a),
  propinasRecibidasHoy: (dia, a) => db.prepare('SELECT COUNT(*) AS n FROM propinas WHERE dia=? AND a_id=?').get(dia, a).n,
  crearPropina: (dia, de, a) => db.prepare('INSERT INTO propinas (dia,de_id,a_id) VALUES (?,?,?)').run(dia, de, a),
  crearLike: (de, a) => db.prepare('INSERT OR IGNORE INTO likes_ciudad (de_id,a_id) VALUES (?,?)').run(de, a).changes > 0,
  likeExiste: (de, a) => db.prepare('SELECT 1 FROM likes_ciudad WHERE de_id=? AND a_id=?').get(de, a),
  likesDe: (a) => db.prepare('SELECT COUNT(*) AS n FROM likes_ciudad WHERE a_id=?').get(a).n,

  // ---- Autoridad económica: registro de discrepancias (ver ARQUITECTURA-BACKEND.md §3) ----
  registrarDiscrepancia({ playerId, dtSeg, aumentoCliente, aumentoPlausible, ratio, modo, aplicado }) {
    db.prepare(`INSERT INTO discrepancias (player_id,ts,dt_seg,aumento_cliente,aumento_plausible,ratio,modo,aplicado)
                VALUES (?,?,?,?,?,?,?,?)`)
      .run(playerId, Date.now(), dtSeg, aumentoCliente, aumentoPlausible, Math.min(ratio, 1e9), modo, aplicado ? 1 : 0);
  },
  discrepanciasDe: (playerId) => db.prepare('SELECT * FROM discrepancias WHERE player_id=? ORDER BY ts DESC').all(playerId),

  // ---- Reset de contraseña (token de un solo uso, guardado por hash) ----
  crearResetPassword: (tokenHash, playerId, expira) =>
    db.prepare('INSERT INTO password_resets (token_hash,player_id,expira,created_at) VALUES (?,?,?,?)')
      .run(tokenHash, playerId, expira, Date.now()),
  getResetPassword: (tokenHash) => db.prepare('SELECT * FROM password_resets WHERE token_hash=?').get(tokenHash),
  borrarResetsDe: (playerId) => db.prepare('DELETE FROM password_resets WHERE player_id=?').run(playerId),
  setPasswordHash: (playerId, hash) =>
    db.prepare('UPDATE players SET password_hash=?, updated_at=updated_at WHERE id=?').run(hash, playerId),
  revocarTokensDe: (playerId) => db.prepare('DELETE FROM tokens WHERE player_id=?').run(playerId),

  // ---- Observabilidad mínima (contadores diarios; los lee scripts/metricas.mjs) ----
  contarEvento(tipo) {
    const dia = new Date().toISOString().slice(0, 10);
    db.prepare(`INSERT INTO metricas_eventos (dia,tipo,n) VALUES (?,?,1)
                ON CONFLICT(dia,tipo) DO UPDATE SET n = n + 1`).run(dia, tipo);
  },

  // Transacción síncrona (node:sqlite es síncrono): BEGIN IMMEDIATE toma el lock de escritura
  // desde el principio — cinturón y tirantes para el ciclo leer-fusionar-escribir de /save.
  enTransaccion(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; }
    catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
  },
});
