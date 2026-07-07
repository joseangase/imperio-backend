import { Router } from 'express';
import { authRequired } from '../lib/auth.js';
import { leerEventos, eventosActivos, temporadaActiva } from '../lib/eventos.js';
import { sumarXpPase } from '../lib/pase.js';
import '../lib/economySim.js';
const Economia = globalThis.Economia;

/* PEDIDOS ESPECIALES (ARQUITECTURA-HORAS-PUNTA.md §2): el reclamo se verifica RE-DERIVANDO la
   hora punta del slot desde el guardado del SERVIDOR (determinismo), con ventana de 2 slots y
   anti-replay del mismo patrón que /missions/claim (el servidor recuerda los slots cobrados
   aunque el cliente los "olvide"). La recompensa es FIJA y acotada, y la escribe el servidor. */
export function pedidosRouter(queries, config) {
  const r = Router();

  r.post('/pedidos/reclamar', authRequired(queries), (req, res) => {
    const slot = req.body?.slot;
    if (!Number.isInteger(slot) || slot < 0) return res.status(400).json({ error: 'slot_invalido' });
    const slotAhora = Economia.slotDe(Date.now());
    if (slot !== slotAhora && slot !== slotAhora - 1)
      return res.status(410).json({ error: 'fuera_de_ventana' });  // ≤ 2 slots (12 min)

    const out = queries.enTransaccion(() => {
      const g = queries.getSave(req.player.id);
      if (!g) return { error: [400, 'sin_partida_guardada'] };
      let state; try { state = JSON.parse(g.state); } catch { return { error: [400, 'sin_partida_guardada'] }; }

      let largas = false, temporada = null;
      try { const ev = leerEventos(config.eventosFile);
        largas = eventosActivos(ev.eventos).some(e => (e.efectos || []).some(f => f.tipo === 'puntas_largas'));
        temporada = temporadaActiva(ev.temporada) ? ev.temporada : null;
      } catch { /* sin eventos */ }

      // El pedido debe EXISTIR en ese slot para ESTE state (mismo determinismo que el cliente).
      const punta = Economia.puntaDelSlot(slot, state.bares, { largas });
      if (!punta || !punta.pedido) return { error: [404, 'sin_pedido'] };

      state.pedidos = (state.pedidos && typeof state.pedidos === 'object') ? state.pedidos : {};
      const reclamados = Array.isArray(state.pedidos.reclamados) ? state.pedidos.reclamados : [];
      if (reclamados.includes(slot)) return { error: [409, 'ya_reclamado'] };
      state.pedidos.reclamados = [...reclamados, slot].slice(-40);   // server-owned, recortada
      state.pedidos.total = (Number(state.pedidos.total) || 0) + 1;   // histórico: lo leen las recetas

      const premio = Economia.recompensaPedido(state);               // 30 s de ritmo (mín. 50) + 1 gema
      const total = (req.player.total_ganado || 0) + premio.euros;   // € GANADOS: al ranking autoritativo
      state.totalGanado = total;
      state.dinero = Math.max(0, Number(state.dinero) || 0) + premio.euros;
      state.gemas = Math.max(0, Number(state.gemas) || 0) + premio.gemas;
      // Misión 16 ("Completa 2 pedidos"): contador server-side, como fichajesHoy.
      if (state.misiones?.progresoDiario)
        state.misiones.progresoDiario.pedidosHoy = (Number(state.misiones.progresoDiario.pedidosHoy) || 0) + 1;
      let xpPase = 0;
      if (temporada) { xpPase = 15; sumarXpPase(state, temporada, xpPase); }

      queries.putSave(req.player.id, JSON.stringify(state));
      queries.updatePlayerMeta(req.player.id, { total });
      try { queries.contarEvento('pedido'); } catch {}
      return { ok: true, premio, xpPase, totalGanado: total, state };
    });
    if (out.error) return res.status(out.error[0]).json({ error: out.error[1] });
    res.json(out);
  });

  return r;
}
