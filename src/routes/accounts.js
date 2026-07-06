import { Router } from 'express';
import { authRequired, esEmail, esPassword, esPais, limpiaTexto, hashPassword, verifyPassword } from '../lib/auth.js';

export function accountsRouter(queries) {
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
