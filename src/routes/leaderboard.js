import { Router } from 'express';
import { authRequired, esPais } from '../lib/auth.js';

export function leaderboardRouter(queries) {
  const r = Router();

  // Ranking público. scope=world | country&country=ES. Por euros GANADOS (no comprados).
  r.get('/leaderboard', (req, res) => {
    const limit = Math.min(parseInt(req.query.limit || '50', 10) || 50, 200);
    const scope = req.query.scope === 'country' ? 'country' : 'world';
    let filas;
    if (scope === 'country') {
      const code = esPais(req.query.country) ? req.query.country : null;
      if (!code) return res.status(400).json({ error: 'country_invalido' });
      filas = queries.topCountry(code, limit);
    } else {
      filas = queries.topWorld(limit);
    }
    res.json({ scope, tabla: filas.map((f, i) => ({ rank: i + 1, name: f.name, country: f.country, totalGanado: f.total_ganado })) });
  });

  // Mi posición (mundial + en mi país).
  r.get('/leaderboard/me', authRequired(queries), (req, res) => {
    const p = req.player, t = p.total_ganado;
    res.json({
      world:   { rank: queries.rankWorld(t), totalGanado: t },
      country: { code: p.country, rank: queries.rankCountry(p.country, t), totalGanado: t },
    });
  });

  return r;
}
