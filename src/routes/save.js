import { Router } from 'express';
import { authRequired, esPais, limpiaTexto, numFinito } from '../lib/auth.js';
import { acotarTotalGanado } from '../lib/economySim.js';
import { fusionarEstados } from '../lib/mergeEstado.js';

export function saveRouter(queries, config) {
  const r = Router();

  // Cargar partida.
  r.get('/save', authRequired(queries), (req, res) => {
    const s = queries.getSave(req.player.id);
    res.json({ state: s ? JSON.parse(s.state) : null, totalGanado: req.player.total_ganado,
      updatedAt: s ? s.updated_at : null });
  });

  // Guardar partida. Anti-abuso: totalGanado no puede bajar, y no puede crecer más rápido de
  // lo que las propias mejoras/prestigio guardados en `state` podrían generar (economySim.js),
  // ni más rápido que el tope genérico de config (por si se quiere uno adicional más estricto).
  //
  // Multi-dispositivo / mala conexión: el `state` (dinero, mejoras, cosméticos, misiones...) no
  // se sobreescribe sin más — se FUSIONA con lo que ya hubiera guardado (mergeEstado.js), así que
  // reconectar un dispositivo que iba atrasado nunca borra el progreso hecho mientras tanto en
  // otro. El total_ganado (el número del ranking) sigue su propia lógica de siempre, sin cambios.
  r.put('/save', authRequired(queries), (req, res) => {
    const { state } = req.body;
    let total = req.body.totalGanado;
    if (state === undefined) return res.status(400).json({ error: 'state_requerido' });
    if (!numFinito(total)) return res.status(400).json({ error: 'totalGanado_invalido' });

    const anterior = req.player.total_ganado || 0;
    const guardadoPrevio = queries.getSave(req.player.id);
    const esPrimerGuardado = !guardadoPrevio;
    let dt = Math.max(1, (Date.now() - (req.player.updated_at || Date.now())) / 1000);
    // Primer guardado de la cuenta: puede venir de jugar en local antes de registrarse.
    // Le damos el margen fijo de config en vez de juzgarlo por el segundo desde el registro.
    if (esPrimerGuardado) dt = Math.max(dt, config.primerGuardadoGraciaSeg);
    let flag = null;
    if (total < anterior) { total = anterior; flag = 'no_decrece'; }      // el total ganado no baja

    const { total: totalEconomia, recortado } = acotarTotalGanado({ anterior, propuesto: total, state, dtSeg: dt });
    const techoGenerico = anterior + config.maxSaveRate * dt;              // tope adicional opcional (config)
    total = Math.min(totalEconomia, Math.max(anterior, techoGenerico));
    if (!flag && (recortado || total < req.body.totalGanado)) flag = 'recortado_por_economia';

    const name    = req.body.name    !== undefined ? limpiaTexto(req.body.name, 16) : undefined;
    const country = esPais(req.body.country) ? req.body.country : undefined;

    let estadoAnterior = null;
    if (guardadoPrevio) { try { estadoAnterior = JSON.parse(guardadoPrevio.state); } catch { estadoAnterior = null; } }
    const estadoFusionado = fusionarEstados(estadoAnterior, state);
    if (estadoFusionado && typeof estadoFusionado === 'object') estadoFusionado.totalGanado = total;

    let json; try { json = JSON.stringify(estadoFusionado); } catch { return res.status(400).json({ error: 'state_no_serializable' }); }
    if (json.length > 200_000) return res.status(413).json({ error: 'state_demasiado_grande' });

    queries.putSave(req.player.id, json);
    queries.updatePlayerMeta(req.player.id, { total, name, country });
    // Se devuelve el `state` ya fusionado para que el dispositivo que acaba de guardar recoja al
    // momento lo que se haya sumado desde otro dispositivo, sin esperar a un GET /save aparte.
    res.json({ ok: true, totalGanado: total, flag, state: estadoFusionado });
  });

  return r;
}
