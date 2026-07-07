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
  `);
  // Migración suave para BDs ya existentes creadas antes de añadir password_hash.
  const cols = db.prepare("PRAGMA table_info(players)").all();
  if (!cols.some((c) => c.name === 'password_hash')) {
    db.exec('ALTER TABLE players ADD COLUMN password_hash TEXT');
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
