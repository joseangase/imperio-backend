import { Router } from 'express';
import { authRequired, limpiaTexto } from '../lib/auth.js';

export function clansRouter(queries) {
  const r = Router();

  // Crear "grupo gastronómico". El creador queda como miembro/propietario.
  r.post('/clans', authRequired(queries), (req, res) => {
    if (req.player.clan_id) return res.status(409).json({ error: 'ya_en_un_clan' });
    const name = limpiaTexto(req.body.name, 24), tag = limpiaTexto(req.body.tag, 5).toUpperCase();
    if (name.length < 3) return res.status(400).json({ error: 'nombre_corto' });
    if (queries.getClanByName(name)) return res.status(409).json({ error: 'nombre_ocupado' });
    const c = queries.createClan({ name, tag: tag || name.slice(0, 3).toUpperCase(), ownerId: req.player.id });
    res.status(201).json({ clanId: c.id, name: c.name, tag: c.tag });
  });

  // Unirse a un clan.
  r.post('/clans/:id/join', authRequired(queries), (req, res) => {
    if (req.player.clan_id) return res.status(409).json({ error: 'ya_en_un_clan' });
    const c = queries.getClan(req.params.id);
    if (!c) return res.status(404).json({ error: 'clan_no_existe' });
    queries.setPlayerClan(req.player.id, c.id);
    res.json({ ok: true, clanId: c.id, name: c.name });
  });

  // Salir del clan actual.
  r.post('/clans/leave', authRequired(queries), (req, res) => {
    queries.setPlayerClan(req.player.id, null);
    res.json({ ok: true });
  });

  // Detalle de un clan + miembros + total agregado.
  r.get('/clans/:id', (req, res) => {
    const c = queries.getClan(req.params.id);
    if (!c) return res.status(404).json({ error: 'clan_no_existe' });
    const miembros = queries.clanMembers(c.id);
    res.json({ clanId: c.id, name: c.name, tag: c.tag,
      total: miembros.reduce((a, m) => a + m.total_ganado, 0),
      miembros: miembros.map((m, i) => ({ rank: i + 1, name: m.name, totalGanado: m.total_ganado })) });
  });

  // Ranking de clanes por total agregado de sus miembros.
  r.get('/clans-leaderboard', (req, res) => {
    const limit = Math.min(parseInt(req.query.limit || '50', 10) || 50, 200);
    res.json({ tabla: queries.clanLeaderboard(limit).map((c, i) => ({ rank: i + 1, ...c })) });
  });

  return r;
}
