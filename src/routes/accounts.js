import { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { authRequired, esEmail, esPassword, esPais, limpiaTexto, hashPassword, verifyPassword } from '../lib/auth.js';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const RESET_CADUCA_MS = 30 * 60 * 1000; // 30 min

export function accountsRouter(queries, mailer) {
  const r = Router();

  // Registro: email + contraseña obligatorios; consentimiento de publicidad OPCIONAL (RGPD: no se puede forzar).
  r.post('/register', (req, res) => {
    const email = limpiaTexto(req.body.email, 254).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const name  = limpiaTexto(req.body.name, 16) || 'Hostelero';
    const country = esPais(req.body.country) ? req.body.country : 'XX';
    const adsConsent = req.body.adsConsent === true;
    if (!esEmail(email)) return res.status(400).json({ error: 'email_invalido' });
    if (!esPassword(password)) return res.status(400).json({ error: 'password_invalida' });
    if (queries.getByEmail(email)) return res.status(409).json({ error: 'email_ya_registrado' });
    const p = queries.createPlayer({ email, name, country, adsConsent, passwordHash: hashPassword(password) });
    res.status(201).json({ playerId: p.id, token: p.token, name: p.name, country: p.country });
  });

  // Login: email + contraseña → token nuevo (permite iniciar sesión desde otro dispositivo
  // y recuperar la misma cuenta/partida). Mismo mensaje de error para email o contraseña
  // incorrectos, para no revelar qué emails existen registrados.
  r.post('/login', (req, res) => {
    const email = limpiaTexto(req.body.email, 254).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!esEmail(email) || !password) return res.status(401).json({ error: 'credenciales_invalidas' });
    const p = queries.getByEmail(email);
    if (!p || !p.password_hash || !verifyPassword(password, p.password_hash)) {
      return res.status(401).json({ error: 'credenciales_invalidas' });
    }
    const token = queries.createToken(p.id);
    res.json({ playerId: p.id, token, name: p.name, country: p.country });
  });

  // Recuperación de contraseña, paso 1: pedir un código de un solo uso por email.
  // Responde SIEMPRE 200 (exista o no la cuenta) para no revelar qué emails están registrados.
  // Del código solo se guarda su HASH (sha256): un volcado de la BD no sirve para resetear nada.
  r.post('/password/olvidada', (req, res) => {
    const email = limpiaTexto(req.body.email, 254).toLowerCase();
    if (!esEmail(email)) return res.status(400).json({ error: 'email_invalido' });
    const p = queries.getByEmail(email);
    if (p) {
      queries.borrarResetsDe(p.id);                       // solo un código vivo por cuenta
      const token = randomBytes(32).toString('hex');
      queries.crearResetPassword(sha256(token), p.id, Date.now() + RESET_CADUCA_MS);
      // El transporte por defecto NO envía: loguea (desarrollo). Ver src/lib/mailer.js (TODO email real).
      mailer.enviar({ para: email, asunto: 'Recupera tu contraseña — Imperio de Bares',
        texto: `Tu código de recuperación (caduca en 30 minutos y solo vale una vez):\n${token}\nSi no lo pediste, ignora este mensaje.` })
        .catch(() => {});
    }
    res.json({ ok: true });
  });

  // Paso 2: canjear el código por una contraseña nueva. Un solo uso + caducidad; al cambiarla
  // se REVOCAN todas las sesiones (tokens) de la cuenta — si alguien tenía la sesión robada, fuera.
  r.post('/password/restablecer', (req, res) => {
    const token = typeof req.body.token === 'string' ? req.body.token : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!esPassword(password)) return res.status(400).json({ error: 'password_invalida' });
    if (!/^[0-9a-f]{64}$/.test(token)) return res.status(400).json({ error: 'token_invalido' });
    const fila = queries.getResetPassword(sha256(token));
    if (!fila || fila.expira < Date.now()) return res.status(400).json({ error: 'token_invalido' });
    queries.setPasswordHash(fila.player_id, hashPassword(password));
    queries.borrarResetsDe(fila.player_id);
    queries.revocarTokensDe(fila.player_id);
    res.json({ ok: true });
  });

  // Perfil propio (sin exponer el token).
  r.get('/me', authRequired(queries), (req, res) => {
    const p = req.player;
    res.json({ playerId: p.id, email: p.email, name: p.name, country: p.country,
      adsConsent: !!p.ads_consent, totalGanado: p.total_ganado, clanId: p.clan_id });
  });

  // Actualizar consentimiento (conceder o RETIRAR) — derecho RGPD.
  r.patch('/consent', authRequired(queries), (req, res) => {
    if (typeof req.body.adsConsent !== 'boolean') return res.status(400).json({ error: 'adsConsent_requerido' });
    queries.setConsent(req.player.id, req.body.adsConsent);
    res.json({ ok: true, adsConsent: req.body.adsConsent });
  });

  // Exportar todos mis datos — derecho de acceso/portabilidad (RGPD).
  r.get('/account/export', authRequired(queries), (req, res) => {
    const p = req.player; const save = queries.getSave(p.id);
    res.json({ cuenta: { email: p.email, name: p.name, country: p.country,
      adsConsent: !!p.ads_consent, consentTs: p.consent_ts, totalGanado: p.total_ganado,
      createdAt: p.created_at }, partida: save ? JSON.parse(save.state) : null });
  });

  // Borrar cuenta y todos los datos — derecho de supresión (RGPD).
  r.delete('/account', authRequired(queries), (req, res) => {
    queries.deletePlayer(req.player.id);   // ON DELETE CASCADE borra partida y limpia clan
    res.json({ ok: true, borrado: true });
  });

  return r;
}
