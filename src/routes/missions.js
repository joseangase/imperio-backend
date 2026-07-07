import { Router } from 'express';
import { authRequired, numFinito } from '../lib/auth.js';
import { reclamarMision } from '../lib/missions.js';
import { leerEventos, temporadaActiva } from '../lib/eventos.js';
import { sumarXpPase } from '../lib/pase.js';
import { fusionarEstados } from '../lib/mergeEstado.js';

// El progreso/objetivos de las misiones se calculan en el cliente a partir del `state` que ya
// tiene (mismo catálogo de src/lib/missions.js duplicado en el HTML). El único endpoint nuevo
// es el de reclamar: aquí es donde el servidor deja de fiarse del cliente y verifica de verdad.
export function missionsRouter(queries, config) {
  const r = Router();

  r.post('/missions/claim', authRequired(queries), (req, res) => {
    const { state, id, periodo } = req.body;
    if (state === undefined) return res.status(400).json({ error: 'state_requerido' });
    if (!numFinito(id)) return res.status(400).json({ error: 'id_invalido' });

    // BUG REAL corregido (lo destapó la suite de concurrencia de QA): antes se reclamaba sobre
    // el `state` DEL CLIENTE tal cual — reenviar un state viejo sin la misión marcada permitía
    // cobrar la misma recompensa dos veces (replay), y un `pase` falsificado dentro del state
    // se colaba a la BD saltándose el strip de /save. Ahora: pase fuera (propiedad del
    // servidor) y el reclamo se evalúa sobre la FUSIÓN con lo ya guardado — el servidor
    // recuerda lo reclamado aunque el cliente "olvide" mencionarlo.
    if (state && typeof state === 'object') delete state.pase;
    let estadoServidor = null;
    const guardadoPrevio = queries.getSave(req.player.id);
    if (guardadoPrevio) { try { estadoServidor = JSON.parse(guardadoPrevio.state); } catch { estadoServidor = null; } }
    const estadoBase = fusionarEstados(estadoServidor, state);

    const resultado = reclamarMision({ state: estadoBase, id, periodo, enClan: !!req.player.clan_id });
    if (!resultado.ok) {
      const status = resultado.error === 'ya_reclamada' ? 409
        : resultado.error === 'no_completada' || resultado.error === 'mision_no_activa' ? 400
        : 400;
      return res.status(status).json({ error: resultado.error });
    }

    const anterior = req.player.total_ganado || 0;
    // Las recompensas en € cuentan para el ranking (se han "ganado jugando"); las de gemas nunca.
    // Se suma sobre el total_ganado AUTORITATIVO de la BD, no sobre el `state.totalGanado` que
    // mande el cliente (podría estar desfasado o ser el de antes del recorte anti-trampa de /save).
    const total = resultado.recompensa.tipo === 'euros' ? anterior + resultado.recompensa.cantidad : anterior;
    resultado.state.totalGanado = total; // el state que se devuelve debe reflejar el mismo número

    // XP del pase de temporada: SOLO se concede aquí, en el reclamo ya verificado — el cliente
    // nunca envía XP. Si no hay temporada activa, no pasa nada (partidas viejas: sin cambios).
    let xpPase = 0;
    try {
      const { temporada } = leerEventos(config.eventosFile);
      if (temporadaActiva(temporada)) {
        xpPase = periodo === 'semanal' ? temporada.xpMisionSemanal : temporada.xpMisionDiaria;
        sumarXpPase(resultado.state, temporada, xpPase);
      }
    } catch { /* live-ops nunca debe romper el reclamo de una misión */ }

    let json; try { json = JSON.stringify(resultado.state); } catch { return res.status(400).json({ error: 'state_no_serializable' }); }
    if (json.length > 200_000) return res.status(413).json({ error: 'state_demasiado_grande' });

    queries.putSave(req.player.id, json);
    queries.updatePlayerMeta(req.player.id, { total });
    res.json({ ok: true, recompensa: resultado.recompensa, totalGanado: total, state: resultado.state, xpPase });
  });

  return r;
}
