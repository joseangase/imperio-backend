import { Router } from 'express';
import { authRequired } from '../lib/auth.js';
import { leerEventos, eventosActivos } from '../lib/eventos.js';
import '../lib/economySim.js';       // asegura Economia global antes de personal.js
import '../../web/personal.js';
const Personal = globalThis.Personal;
const Economia = globalThis.Economia;

/* PERSONAL — fichaje verificado en servidor (ARQUITECTURA-PERSONAL.md §5): el candidato se
   re-deriva de la bolsa determinista de HOY, el coste se recalcula del state guardado y el
   dinero se descuenta aquí (transacción). Los empleados JAMÁS se compran con dinero real ni
   gemas: solo € del juego. GET /personal/bolsa es informativo (el cliente puede derivarla
   igual, pero así ve también si el slot legendario de evento está abierto). */
export function personalRouter(queries, config) {
  const r = Router();

  const legendarioActivo = () => {
    try { const { eventos } = leerEventos(config.eventosFile);
      return eventosActivos(eventos).some(e => (e.efectos || []).some(f => f.tipo === 'candidato_legendario')); }
    catch { return false; }
  };
  const tierMaxDe = (bares) => { let t = 0;
    (Array.isArray(bares) ? bares : []).forEach((b, i) => { if (b?.ab && i < Economia.N_BARES) t = i + 1; });
    return t; };

  r.get('/personal/bolsa', (_req, res) => {
    const conLegendario = legendarioActivo();
    res.json({ fecha: Personal.fechaUTC(), conLegendario,
      candidatos: Personal.bolsaDelDia(Personal.fechaUTC(), { conLegendario }) });
  });

  r.post('/personal/fichar', authRequired(queries), (req, res) => {
    const idx = req.body?.idx;
    const conLegendario = legendarioActivo();
    const maxIdx = conLegendario ? Personal.SLOT_LEGENDARIO : Personal.CANDIDATOS_DIA - 1;
    if (!Number.isInteger(idx) || idx < 0 || idx > maxIdx)
      return res.status(400).json({ error: 'candidato_invalido' }); // incluye el slot de evento sin evento activo

    const out = queries.enTransaccion(() => {
      const g = queries.getSave(req.player.id);
      if (!g) return { error: [400, 'sin_partida_guardada'] };
      let state; try { state = JSON.parse(g.state); } catch { return { error: [400, 'sin_partida_guardada'] }; }
      Personal.migrarPlantilla(state);

      const hoy = Personal.fechaUTC();
      const cand = Personal.candidatoDe(hoy, idx);
      if (state.plantilla.some(e => e.id === cand.id) || state.exPlantilla.includes(cand.id))
        return { error: [409, 'ya_fichado'] };                    // también anti-replay del mismo día
      if (state.plantilla.length + 1 > Personal.huecosTotales(state.bares))
        return { error: [400, 'sin_hueco'] };

      // SINERGIA TALENTOS→PERSONAL: el capstone b7 (Alcalde del barrio) abarata fichajes.
      // El descuento sale de los talentos SANEADOS del guardado (el cliente no puede inflarlo).
      const estrellasPlausibles = Math.max(0, Math.min(Number(state.estrellas) || 0,
        Economia.estrellasMaximasPlausibles(req.player.total_ganado || 0)));
      const efT = Economia.efectosTalentos(Economia.sanearTalentos(state.talentos, estrellasPlausibles));
      const coste = Personal.costeFichaje(cand, tierMaxDe(state.bares), { descuento: efT.descFichajes });
      const dinero = Math.max(0, Number(state.dinero) || 0);
      if (dinero < coste) return { error: [400, 'dinero_insuficiente'], extra: { coste } };

      state.dinero = dinero - coste;
      const ahora = Date.now();
      state.plantilla.push({ id: cand.id, fichadoEn: ahora, asignadoA: null, asignadoTs: ahora });
      // Progreso de la misión diaria 15 ("Ficha a un empleado") — contador server-side.
      if (state.misiones?.progresoDiario)
        state.misiones.progresoDiario.fichajesHoy = (Number(state.misiones.progresoDiario.fichajesHoy) || 0) + 1;
      queries.putSave(req.player.id, JSON.stringify(state));
      try { queries.contarEvento('fichaje'); } catch {}
      return { ok: true, empleado: { ...cand, fichadoEn: ahora }, coste, state };
    });
    if (out.error) return res.status(out.error[0]).json({ error: out.error[1], ...(out.extra || {}) });
    res.json(out);
  });

  return r;
}
