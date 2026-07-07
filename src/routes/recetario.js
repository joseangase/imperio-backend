import { Router } from 'express';
import { authRequired } from '../lib/auth.js';
import { leerEventos, eventosActivos, temporadaActiva } from '../lib/eventos.js';
import '../lib/economySim.js';
const Economia = globalThis.Economia;

/* RECETARIO (ARQUITECTURA-RECETARIO.md): server-owned al 100% — el descubrimiento SOLO entra
   por aquí, validando la condición contra el guardado del SERVIDOR (filosofía missions/claim).
   /save repone el recetario desde la copia del servidor, así que inyectarlo no sirve de nada. */
export function recetarioRouter(queries, config) {
  const r = Router();

  r.post('/recetario/descubrir', authRequired(queries), (req, res) => {
    const id = req.body?.id;
    const receta = Economia.RECETAS.find(x => x.id === id);
    if (!receta) return res.status(400).json({ error: 'receta_invalida' });

    const out = queries.enTransaccion(() => {
      const g = queries.getSave(req.player.id);
      if (!g) return { error: [400, 'sin_partida_guardada'] };
      let state; try { state = JSON.parse(g.state); } catch { return { error: [400, 'sin_partida_guardada'] }; }

      state.recetario = (state.recetario && typeof state.recetario === 'object') ? state.recetario : {};
      const desc = Array.isArray(state.recetario.descubiertas) ? state.recetario.descubiertas : [];
      if (desc.includes(id)) return { error: [409, 'ya_descubierta'] };       // anti-replay

      let regalosEvento = [];
      try { const ev = leerEventos(config.eventosFile);
        for (const e of eventosActivos(ev.eventos)) for (const f of e.efectos || [])
          if (f.tipo === 'regalo_receta') regalosEvento.push(f.receta);
      } catch { /* sin eventos */ }
      if (!Economia.condicionRecetaCumplida(receta, state, { regalosEvento }))
        return { error: [400, 'condicion_no_cumplida'] };

      state.recetario.descubiertas = [...desc, id];
      if (state.misiones?.progresoDiario)                                      // misión 17
        state.misiones.progresoDiario.recetasHoy = (Number(state.misiones.progresoDiario.recetasHoy) || 0) + 1;

      // ¿Colección completada AHORA? Premio de 10 gemas UNA sola vez (marcado server-side).
      let coleccionCompletada = null;
      const premiadas = Array.isArray(state.recetario.coleccionesPremiadas) ? state.recetario.coleccionesPremiadas : [];
      for (const col of Economia.COLECCIONES) {
        if (col.bares.includes(receta.bar) && !premiadas.includes(col.id)
            && Economia.coleccionCompleta(col, state.recetario.descubiertas)) {
          coleccionCompletada = col.id;
          state.recetario.coleccionesPremiadas = [...premiadas, col.id];
          state.gemas = Math.max(0, Number(state.gemas) || 0) + 10;            // cosmético
        }
      }
      queries.putSave(req.player.id, JSON.stringify(state));
      try { queries.contarEvento('receta'); } catch {}
      return { ok: true, id, coleccionCompletada, state };
    });
    if (out.error) return res.status(out.error[0]).json({ error: out.error[1] });
    res.json(out);
  });

  return r;
}
