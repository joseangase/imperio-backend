import { Router } from 'express';
import { authRequired } from '../lib/auth.js';
import { leerEventos, eventosActivos, temporadaActiva, temporadaEnGracia } from '../lib/eventos.js';
import { paseDe, progresoMisionEvento, sumarXpPase } from '../lib/pase.js';

/* Pase de temporada — TODO verificado en servidor (el cliente solo pinta):
   - POST /pase/mision   {evento, mision}    → recalcula la clase contra el state guardado y da XP
   - POST /pase/reclamar {nivel, via}        → entrega la recompensa free/premium de un nivel
   - POST /pase/premium                       → marca premium (stub de compra; ver TODO abajo)
   El XP de misiones diarias/semanales lo añade el hook de routes/missions.js, no el cliente. */
export function paseRouter(queries, config) {
  const r = Router();

  const cargar = (req, res) => {
    const { eventos, temporada } = leerEventos(config.eventosFile);
    if (!temporada) { res.status(404).json({ error: 'sin_temporada' }); return null; }
    const guardado = queries.getSave(req.player.id);
    let state = null;
    if (guardado) { try { state = JSON.parse(guardado.state); } catch { state = null; } }
    if (!state) { res.status(400).json({ error: 'sin_partida_guardada' }); return null; }
    return { eventos, temporada, state };
  };
  const persistir = (req, res, state, extra) => {
    let json; try { json = JSON.stringify(state); } catch { return res.status(400).json({ error: 'state_no_serializable' }); }
    if (json.length > 200_000) return res.status(413).json({ error: 'state_demasiado_grande' });
    queries.putSave(req.player.id, json);
    res.json({ ok: true, pase: state.pase, ...extra });
  };

  // Misión de evento: solo mientras el EVENTO está activo; el objetivo se recalcula del state.
  r.post('/pase/mision', authRequired(queries), (req, res) => {
    const ctx = cargar(req, res); if (!ctx) return;
    const { eventos, temporada, state } = ctx;
    if (!temporadaActiva(temporada)) return res.status(400).json({ error: 'temporada_no_activa' });
    const ev = eventosActivos(eventos).find(e => e.id === req.body?.evento);
    if (!ev) return res.status(404).json({ error: 'evento_no_activo' });
    const mision = ev.efectos.find(e => e.tipo === 'mision_evento' && e.id === req.body?.mision);
    if (!mision) return res.status(404).json({ error: 'mision_no_existe' });

    const pase = paseDe(state, temporada);
    const clave = `${ev.id}:${mision.id}`;
    if (pase.misiones.includes(clave)) return res.status(400).json({ error: 'ya_reclamada' });
    if (progresoMisionEvento(state, mision) < mision.objetivo) return res.status(400).json({ error: 'objetivo_no_cumplido' });

    pase.misiones.push(clave); pase.xp += mision.xp; state.pase = pase;
    persistir(req, res, state, { xp: mision.xp });
  });

  // Reclamo de un nivel del pase (free/premium). Permitido durante la temporada Y su periodo de
  // gracia de 3 días (reclamar lo ya ganado; ganar XP nuevo solo con la temporada activa).
  r.post('/pase/reclamar', authRequired(queries), (req, res) => {
    const ctx = cargar(req, res); if (!ctx) return;
    const { temporada, state } = ctx;
    if (!temporadaEnGracia(temporada)) return res.status(400).json({ error: 'temporada_terminada' });
    const nivel = req.body?.nivel, via = req.body?.via;
    if (!Number.isInteger(nivel) || nivel < 0 || nivel >= temporada.niveles.length) return res.status(400).json({ error: 'nivel_invalido' });
    if (via !== 'free' && via !== 'premium') return res.status(400).json({ error: 'via_invalida' });
    const recompensa = temporada.niveles[nivel][via];
    if (!recompensa) return res.status(404).json({ error: 'sin_recompensa_en_esa_via' });

    const pase = paseDe(state, temporada);
    if (via === 'premium' && !pase.premium) return res.status(403).json({ error: 'premium_requerido' });
    if (pase.xp < temporada.niveles[nivel].xp) return res.status(400).json({ error: 'xp_insuficiente' });
    const clave = `${nivel}${via[0]}`;                       // "3f" / "3p"
    if (pase.reclamados.includes(clave)) return res.status(400).json({ error: 'ya_reclamado' });

    // Entregar la recompensa DENTRO del state (cosméticos y gemas; nunca euros/producción —
    // la lista blanca del validador de eventos.js lo garantiza desde el archivo).
    if (recompensa.tipo === 'gemas') state.gemas = Math.max(0, Number(state.gemas) || 0) + recompensa.cantidad;
    else if (recompensa.tipo === 'skin') { state.skins = [...new Set([...(state.skins || [0]), recompensa.id])]; }
    else if (recompensa.tipo === 'tema') { state.temas = [...new Set([...(state.temas || [0]), recompensa.id])]; }
    pase.reclamados.push(clave); state.pase = pase;
    persistir(req, res, state, { recompensa });
  });

  /* Marca el pase premium. HOY: stub — la compra real pasará por la capa de monetización
     (web/monetizacion.js, producto `pase_premium`) y este endpoint deberá VALIDAR EL RECIBO
     (Play Billing / StoreKit) antes de marcar nada.
     TODO [COMPRAS]: exigir aquí { recibo } y verificarlo contra la tienda correspondiente
     (ver HANDOFF-PUBLICACION.md → pendientes de monetización). Sin recibo válido → 402. */
  r.post('/pase/premium', authRequired(queries), (req, res) => {
    const ctx = cargar(req, res); if (!ctx) return;
    const { temporada, state } = ctx;
    if (!temporadaActiva(temporada)) return res.status(400).json({ error: 'temporada_no_activa' });
    const pase = paseDe(state, temporada);
    pase.premium = true; state.pase = pase;
    persistir(req, res, state, {});
  });

  return r;
}

export { sumarXpPase };
