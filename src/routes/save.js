import { Router } from 'express';
import { authRequired, esPais, limpiaTexto, numFinito } from '../lib/auth.js';
import { acotarTotalGanado, progresoPlausible } from '../lib/economySim.js';
import { leerModoAutoridad } from '../lib/autoridad.js';
import { leerEventos, factorIngresosEnVentana } from '../lib/eventos.js';
import { fusionarEstados } from '../lib/mergeEstado.js';
import '../../web/personal.js'; // requiere Economia (la carga economySim.js, importado arriba)
const Personal = globalThis.Personal;
const Economia = globalThis.Economia;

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
    // El pase de temporada es PROPIEDAD DEL SERVIDOR (lo escriben /pase/* y el hook de
    // /missions/claim): se ignora cualquier `pase` que venga del cliente — si no, un state
    // falsificado con {premium:true, xp:9999} entraría por la fusión (premium=OR, xp=max).
    if (state && typeof state === 'object') { delete state.pase;
      delete state.recetario; }  // recetario: server-owned al 100% (solo escribe /recetario/descubrir)

    // Todo el ciclo leer-fusionar-escribir va en UNA transacción (BEGIN IMMEDIATE): con
    // node:sqlite (síncrono) dos peticiones no se intercalan dentro del handler, pero la
    // transacción lo garantiza aunque mañana aparezca un await o cambie el driver.
    const resultado = queries.enTransaccion(() => {
      const anterior = req.player.total_ganado || 0;
      const guardadoPrevio = queries.getSave(req.player.id);
      const esPrimerGuardado = !guardadoPrevio;
      let dt = Math.max(1, (Date.now() - (req.player.updated_at || Date.now())) / 1000);
      // Primer guardado de la cuenta: puede venir de jugar en local antes de registrarse.
      // Le damos el margen fijo de config en vez de juzgarlo por el segundo desde el registro.
      if (esPrimerGuardado) dt = Math.max(dt, config.primerGuardadoGraciaSeg);
      let flag = null;
      if (total < anterior) { total = anterior; flag = 'no_decrece'; }    // el total ganado no baja

      // Live-ops: si un evento mult_ingresos solapó la ventana desde el último guardado, las
      // cotas deben admitir ese factor o recortarían a jugadores legítimos (ARQUITECTURA-EVENTOS §4).
      let multEvento = 1;
      try { const { eventos } = leerEventos(config.eventosFile);
        multEvento = factorIngresosEnVentana(eventos, Date.now() - dt * 1000, Date.now());
      } catch { /* sin eventos → ×1 */ }

      // Plantilla AUTORIZADA (la del guardado del servidor, migrada si es antigua): sus
      // multiplicadores entran en las cotas — un jugador legítimo con empleados no se recorta,
      // y una plantilla falsificada del cliente NO puede inflar su propio techo.
      let estadoAnterior = null;
      if (guardadoPrevio) { try { estadoAnterior = JSON.parse(guardadoPrevio.state); } catch { estadoAnterior = null; } }
      if (estadoAnterior) Personal.migrarPlantilla(estadoAnterior);
      const multsPersonal = Personal.multiplicadoresDe(estadoAnterior?.plantilla);

      // Cota LEGACY (la de siempre, en TODOS los modos: quitarla sería una regresión).
      const { total: totalEconomia, recortado } = acotarTotalGanado({ anterior, propuesto: total, state, dtSeg: dt, multEvento, multsPersonal });
      const techoGenerico = anterior + config.maxSaveRate * dt;            // tope adicional opcional (config)
      total = Math.min(totalEconomia, Math.max(anterior, techoGenerico));
      if (!flag && (recortado || total < req.body.totalGanado)) flag = 'recortado_por_economia';

      // AUTORIDAD (off/shadow/enforce — ARQUITECTURA-BACKEND.md §3). Cota REFINADA: cuánto
      // podría haber crecido totalGanado DE VERDAD en dt (sesión activa acotada + tope offline).
      // El PRIMER guardado no se juzga: conserva la gracia deliberada de siempre (jugar en local
      // antes de registrarse) — la cota legacy con dt de gracia ya lo acota.
      const modo = leerModoAutoridad(config);
      if (modo !== 'off' && !esPrimerGuardado) {
        const aumentoCliente = Math.max(0, (Number(req.body.totalGanado) || 0) - anterior);
        const aumentoPlausible = progresoPlausible(state, dt, anterior, multEvento, multsPersonal);
        if (aumentoCliente > aumentoPlausible) {
          const ratio = aumentoPlausible > 0 ? aumentoCliente / aumentoPlausible : 1e9;
          const aplicar = modo === 'enforce';
          try {
            queries.registrarDiscrepancia({ playerId: req.player.id, dtSeg: dt, aumentoCliente,
              aumentoPlausible, ratio, modo, aplicado: aplicar });
            queries.contarEvento('discrepancia');
          } catch { /* la telemetría jamás tumba un guardado */ }
          if (aplicar) {                                   // enforce: el cálculo del servidor manda
            total = Math.min(total, anterior + aumentoPlausible);
            flag = 'recortado_por_autoridad';
          }
        }
      }

      const name    = req.body.name    !== undefined ? limpiaTexto(req.body.name, 16) : undefined;
      const country = esPais(req.body.country) ? req.body.country : undefined;

      // PERSONAL (ARQUITECTURA-PERSONAL.md §5-6): la EXISTENCIA de empleados es propiedad del
      // servidor (solo entra por /personal/fichar). Del cliente se aceptan ASIGNACIONES y
      // despidos de ids ya autorizados; lo inventado se descarta en silencio (trato del pase).
      // (estadoAnterior ya está parseado y migrado arriba, antes de las cotas.)
      // (solo si ALGUIEN conoce ya el sistema: materializar plantilla:[] en un state que no la
      // traía marcaría la partida como "ya migrada" y la migración post-fusión nunca correría)
      if (state && typeof state === 'object' &&
          (state.plantilla !== undefined || state.exPlantilla !== undefined || estadoAnterior?.plantilla !== undefined)) {
        const autorizados = new Set([...(estadoAnterior?.plantilla || []).map(e => e.id),
                                     ...(estadoAnterior?.exPlantilla || [])]);
        state.plantilla = [...Personal.sanearPlantilla(state.plantilla, autorizados).values()];
        state.exPlantilla = (Array.isArray(state.exPlantilla) ? state.exPlantilla : [])
          .filter(id => autorizados.has(id));
      }

      const estadoFusionado = fusionarEstados(estadoAnterior, state);
      if (estadoFusionado && typeof estadoFusionado === 'object') {
        estadoFusionado.totalGanado = total;
        Personal.migrarPlantilla(estadoFusionado); // primer guardado de una partida vieja
        // TALENTOS (ARQUITECTURA-TALENTOS.md §4): el cliente no puede inventarse nodos — se
        // recorta al prefijo válido cuyo coste cabe en las estrellas PLAUSIBLES (ya acotadas).
        const estrellasPlausibles = Math.max(0, Math.min(Number(estadoFusionado.estrellas) || 0,
          Economia.estrellasMaximasPlausibles(total)));
        estadoFusionado.talentos = Economia.sanearTalentos(estadoFusionado.talentos, estrellasPlausibles);
      }

      let json; try { json = JSON.stringify(estadoFusionado); } catch { return { error: [400, 'state_no_serializable'] }; }
      if (json.length > 200_000) return { error: [413, 'state_demasiado_grande'] };

      queries.putSave(req.player.id, json);
      queries.updatePlayerMeta(req.player.id, { total, name, country });
      try { queries.contarEvento('guardado'); } catch {}
      return { ok: true, totalGanado: total, flag, state: estadoFusionado };
    });

    if (resultado.error) return res.status(resultado.error[0]).json({ error: resultado.error[1] });
    // Se devuelve el `state` ya fusionado para que el dispositivo que acaba de guardar recoja al
    // momento lo que se haya sumado desde otro dispositivo, sin esperar a un GET /save aparte.
    res.json(resultado);
  });

  return r;
}
