// Autenticación por token (Bearer). El token se obtiene con email+contraseña en /register o /login
// y el cliente lo guarda y envía en cada petición. Cada login emite un token nuevo (una fila en
// la tabla `tokens`), así una misma cuenta puede tener varios dispositivos conectados a la vez.
export function authRequired(queries) {
  return (req, res, next) => {
    const h = req.get('authorization') || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'falta_token' });
    const player = queries.getByToken(token);
    if (!player) return res.status(401).json({ error: 'token_invalido' });
    req.player = player;
    next();
  };
}

// ---- Contraseñas ----
// scrypt (nativo de node:crypto, sin dependencias que compilar) en vez de bcrypt/argon2:
// mismo objetivo (hash lento y con sal, resistente a fuerza bruta) sin salirse de la premisa
// del proyecto de "cero dependencias nativas que compilar" (ver CLAUDE.md).
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
const SCRYPT_KEYLEN = 64;

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.includes(':')) return false;
  const [salt, hashHex] = stored.split(':');
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN);
  const guardado = Buffer.from(hashHex, 'hex');
  if (guardado.length !== hash.length) return false;
  return timingSafeEqual(hash, guardado);
}

// ---- Validadores sin dependencias ----
export const esEmail = (s) => typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
export const esPassword = (s) => typeof s === 'string' && s.length >= 8 && s.length <= 200;
export const esPais  = (s) => typeof s === 'string' && /^[A-Z]{2}$/.test(s);
export const limpiaTexto = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
export const numFinito = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
