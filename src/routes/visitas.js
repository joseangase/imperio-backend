import { Router } from 'express';
import { authRequired } from '../lib/auth.js';
import { proyeccionPublica } from '../lib/proyeccion.js';

const diaUTC = () => new Date().toISOString().slice(0, 10);
const PROPINA_GEMAS = 2, TOPE_RECIBIDAS_DIA = 10;

/* VISITAS de clan (solo lectura). Autorización en CADA petición contra la BD: visitante y
   visitado deben compartir clan AHORA (nunca se confía en el cliente). */
export function visitasRouter(queries) {
  const r = Router();

  const compaDe = (req, res, playerId) => {
    if (!req.player.clan_id) { res.status(403).json({ error: 'sin_clan' }); return null; }
    const otro = queries.getById(playerId);
    if (!otro || otro.clan_id !== req.player.clan_id) { res.status(403).json({ error: 'no_es_tu_clan' }); return null; }
    return otro;
  };
  const cargarState = (id) => { const g = queries.getSave(id); if (!g) return null;
    try { return JSON.parse(g.state); } catch { return null; } };

  r.get('/clans/miembros', authRequired(queries), (req, res) => {
    if (!req.player.clan_id) return res.status(403).json({ error: 'sin_clan' });
    const dia = diaUTC();
    res.json({ miembros: queries.clanMiembrosConId(req.player.clan_id).map(m => ({
      playerId: m.id, nombre: m.name, likes: queries.likesDe(m.id),
      yaPropinaHoy: !!queries.propinaExiste(dia, req.player.id, m.id),
      yaMeGusta: !!queries.likeExiste(req.player.id, m.id),
      soyYo: m.id === req.player.id })) });
  });

  r.get('/visita/:playerId', authRequired(queries), (req, res) => {
    const otro = compaDe(req, res, req.params.playerId); if (!otro) return;
    const state = cargarState(otro.id);
    if (!state) return res.status(404).json({ error: 'sin_ciudad' });
    res.json({ ...proyeccionPublica(state, otro), likes: queries.likesDe(otro.id),
      yaPropinaHoy: !!queries.propinaExiste(diaUTC(), req.player.id, otro.id),
      yaMeGusta: !!queries.likeExiste(req.player.id, otro.id) });
  });

  // Propina diaria MUTUA: 2 gemas fijas para ambos (jamás dinero ni totalGanado — ver diseño).
  r.post('/visita/:playerId/propina', authRequired(queries), (req, res) => {
    const otro = compaDe(req, res, req.params.playerId); if (!otro) return;
    if (otro.id === req.player.id) return res.status(400).json({ error: 'a_ti_mismo_no' });
    const out = queries.enTransaccion(() => {
      const dia = diaUTC();
      if (queries.propinaExiste(dia, req.player.id, otro.id)) return { error: [409, 'ya_hoy'] };
      if (queries.propinasRecibidasHoy(dia, otro.id) >= TOPE_RECIBIDAS_DIA) return { error: [429, 'tope_diario'] };
      const miState = cargarState(req.player.id), suState = cargarState(otro.id);
      if (!miState || !suState) return { error: [400, 'sin_partida_guardada'] };
      queries.crearPropina(dia, req.player.id, otro.id);          // PK = anti-duplicado/replay
      miState.gemas = Math.max(0, Number(miState.gemas) || 0) + PROPINA_GEMAS;
      suState.gemas = Math.max(0, Number(suState.gemas) || 0) + PROPINA_GEMAS;
      queries.putSave(req.player.id, JSON.stringify(miState));
      queries.putSave(otro.id, JSON.stringify(suState));
      return { ok: true, gemas: PROPINA_GEMAS, state: miState };
    });
    if (out.error) return res.status(out.error[0]).json({ error: out.error[1] });
    res.json(out);
  });

  r.post('/visita/:playerId/like', authRequired(queries), (req, res) => {
    const otro = compaDe(req, res, req.params.playerId); if (!otro) return;
    if (otro.id === req.player.id) return res.status(400).json({ error: 'a_ti_mismo_no' });
    const nuevo = queries.crearLike(req.player.id, otro.id);      // PK: una vez, persistente
    res.json({ ok: true, nuevo, likes: queries.likesDe(otro.id) });
  });

  return r;
}
