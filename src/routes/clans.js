import { Router } from 'express';
import { readFileSync } from 'node:fs';
import { authRequired, limpiaTexto, numFinito } from '../lib/auth.js';
import { contieneInapropiado } from '../lib/filtroTexto.js';
import { semanaUTC, temporadaLiga, metaSemanal, bonoSemanal, topeSemanalJugador,
  gemasRecompensaSemanal, gemasRecompensaTemporada, liquidarTemporadaSiToca, LIGAS } from '../lib/clanes.js';

/* Clanes vivos (ARQUITECTURA-CLANES.md): objetivo cooperativo semanal, ligas con temporada
   mensual y muro APAGADO por flag. Toda mutación va en transacción (BEGIN IMMEDIATE) y toda
   ruta de clanes dispara antes la liquidación perezosa de temporada (con mutex en BD). */
export function clansRouter(queries, config) {
  const r = Router();

  // ¿Muro activo? Flag de la config remota EN CALIENTE (defecto: false — lo decide el dueño).
  const muroActivo = () => {
    try { return JSON.parse(readFileSync(config.configRemotaFile, 'utf8'))?.flags?.muroClanActivo === true; }
    catch { return false; }
  };
  const liquidar = () => queries.enTransaccion(() => liquidarTemporadaSiToca(queries));
  const objetivoDe = (clan) => {
    const semana = semanaUTC();
    const meta = metaSemanal(queries.clanMiembrosN(clan.id), clan.liga || 1);
    return { semana, meta, progreso: queries.progresoSemana(clan.id, semana) };
  };
  const cargarState = (playerId) => {
    const g = queries.getSave(playerId);
    if (!g) return null;
    try { return JSON.parse(g.state); } catch { return null; }
  };
  const persistirState = (playerId, state) => queries.putSave(playerId, JSON.stringify(state));

  // Crear "grupo gastronómico". El creador queda como miembro/propietario.
  r.post('/clans', authRequired(queries), (req, res) => {
    if (req.player.clan_id) return res.status(409).json({ error: 'ya_en_un_clan' });
    const name = limpiaTexto(req.body.name, 24), tag = limpiaTexto(req.body.tag, 5).toUpperCase();
    if (name.length < 3) return res.status(400).json({ error: 'nombre_corto' });
    // El nombre/tag lo ven otros jugadores: pasa por el mismo filtro básico que el muro.
    if (contieneInapropiado(name) || contieneInapropiado(tag)) return res.status(400).json({ error: 'nombre_inapropiado' });
    if (queries.getClanByName(name)) return res.status(409).json({ error: 'nombre_ocupado' });
    liquidar();
    const c = queries.createClan({ name, tag: tag || name.slice(0, 3).toUpperCase(), ownerId: req.player.id });
    queries.fijarTemporadaClan(c.id, temporadaLiga(), 1); // entra en Bronce, temporada vigente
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

  /* Mi clan: liga, objetivo semanal, mi aporte y tope restante — lo que pinta la UI.
     (Registrada ANTES de /clans/:id para que "mio" no se trague como id.) */
  r.get('/clans/mio', authRequired(queries), (req, res) => {
    if (!req.player.clan_id) return res.status(404).json({ error: 'sin_clan' });
    liquidar();
    const c = queries.getClan(req.player.clan_id);
    if (!c) return res.status(404).json({ error: 'clan_no_existe' });
    const obj = objetivoDe(c);
    const fila = queries.aporteDe(c.id, obj.semana, req.player.id);
    const tope = topeSemanalJugador(req.player.total_ganado);
    res.json({ clanId: c.id, name: c.name, tag: c.tag,
      liga: c.liga || 1, ligaNombre: LIGAS[c.liga || 1], puntosTemporada: c.puntos_temporada || 0,
      temporada: c.temporada, objetivo: obj,
      miAporte: fila ? fila.cantidad : 0,
      topeRestante: Math.max(0, tope - (fila ? fila.cantidad : 0)),
      recompensaSemanalDisponible: obj.progreso >= obj.meta && !!fila && fila.cantidad > 0 && !fila.recompensa_reclamada,
      gemasRecompensaSemanal: gemasRecompensaSemanal(c.liga || 1),
      miembros: queries.clanMembers(c.id).map((m, i) => ({ rank: i + 1, name: m.name, totalGanado: m.total_ganado })) });
  });

  /* Aportar dinero EN MANO (state.dinero) al bote semanal. GASTA dinero, jamás toca
     totalGanado → imposible inflar el ranking individual por aquí. Todo en UNA transacción:
     dos aportes simultáneos no se intercalan (BEGIN IMMEDIATE + driver síncrono). */
  r.post('/clans/aportar', authRequired(queries), (req, res) => {
    if (!req.player.clan_id) return res.status(404).json({ error: 'sin_clan' });
    const cantidad = req.body?.cantidad;
    if (!numFinito(cantidad) || cantidad <= 0 || !Number.isInteger(cantidad))
      return res.status(400).json({ error: 'cantidad_invalida' });

    const out = queries.enTransaccion(() => {
      liquidarTemporadaSiToca(queries);
      const c = queries.getClan(req.player.clan_id);
      if (!c) return { error: [404, 'clan_no_existe'] };
      const state = cargarState(req.player.id);
      if (!state) return { error: [400, 'sin_partida_guardada'] };
      const dinero = Math.max(0, Number(state.dinero) || 0);
      if (dinero < cantidad) return { error: [400, 'dinero_insuficiente'] };

      const semana = semanaUTC();
      const fila = queries.aporteDe(c.id, semana, req.player.id);
      const aportado = fila ? fila.cantidad : 0;
      const tope = topeSemanalJugador(req.player.total_ganado); // total AUTORITATIVO de la BD
      if (aportado + cantidad > tope)
        return { error: [400, 'tope_semanal'], extra: { topeRestante: Math.max(0, tope - aportado) } };

      state.dinero = dinero - cantidad;                          // el aporte se paga de verdad
      persistirState(req.player.id, state);
      queries.sumarAporte(c.id, semana, req.player.id, cantidad);

      const obj = objetivoDe(c);
      if (obj.progreso >= obj.meta) queries.intentarBonoSemanal(c.id, semana, bonoSemanal(obj.meta));
      return { ok: true, objetivo: obj, miAporte: aportado + cantidad,
        topeRestante: Math.max(0, tope - aportado - cantidad), state };
    });
    if (out.error) return res.status(out.error[0]).json({ error: out.error[1], ...(out.extra || {}) });
    res.json(out);
  });

  // Recompensa semanal (gemas cosméticas) si el clan cumplió la meta y tú aportaste.
  r.post('/clans/recompensa-semanal', authRequired(queries), (req, res) => {
    if (!req.player.clan_id) return res.status(404).json({ error: 'sin_clan' });
    const out = queries.enTransaccion(() => {
      liquidarTemporadaSiToca(queries);
      const c = queries.getClan(req.player.clan_id);
      if (!c) return { error: [404, 'clan_no_existe'] };
      const obj = objetivoDe(c);
      if (obj.progreso < obj.meta) return { error: [400, 'meta_no_cumplida'] };
      const fila = queries.aporteDe(c.id, obj.semana, req.player.id);
      if (!fila || fila.cantidad <= 0) return { error: [400, 'sin_aporte'] };
      if (fila.recompensa_reclamada) return { error: [400, 'ya_reclamada'] };
      const state = cargarState(req.player.id);
      if (!state) return { error: [400, 'sin_partida_guardada'] };
      const gemas = gemasRecompensaSemanal(c.liga || 1);
      state.gemas = Math.max(0, Number(state.gemas) || 0) + gemas;
      persistirState(req.player.id, state);
      queries.marcarRecompensaSemanal(c.id, obj.semana, req.player.id);
      return { ok: true, gemas, state };
    });
    if (out.error) return res.status(out.error[0]).json({ error: out.error[1] });
    res.json(out);
  });

  /* Recompensa de temporada: tu clan ascendió o quedó top-3 de su división en la temporada
     ANTERIOR (ligas_historial). Una vez por jugador y temporada. Limitación documentada: se
     comprueba la pertenencia ACTUAL al clan (no hay membresía histórica). */
  r.post('/clans/recompensa-temporada', authRequired(queries), (req, res) => {
    if (!req.player.clan_id) return res.status(404).json({ error: 'sin_clan' });
    const anterior = temporadaLiga(new Date(new Date().setUTCMonth(new Date().getUTCMonth() - 1)));
    const temporada = req.body?.temporada || anterior;
    if (temporada !== anterior) return res.status(400).json({ error: 'fuera_de_ventana' }); // solo la última cerrada
    const out = queries.enTransaccion(() => {
      liquidarTemporadaSiToca(queries);
      const hist = queries.historialLigaDe(temporada, req.player.clan_id);
      if (!hist) return { error: [404, 'sin_historial'] };
      if (!(hist.resultado === 'asciende' || hist.posicion <= 3)) return { error: [400, 'sin_premio'] };
      if (!queries.intentarReclamoTemporada(temporada, req.player.id)) return { error: [400, 'ya_reclamada'] };
      const state = cargarState(req.player.id);
      if (!state) return { error: [400, 'sin_partida_guardada'] };
      const gemas = gemasRecompensaTemporada(hist.liga);
      state.gemas = Math.max(0, Number(state.gemas) || 0) + gemas;
      persistirState(req.player.id, state);
      return { ok: true, gemas, temporada, state };
    });
    if (out.error) return res.status(out.error[0]).json({ error: out.error[1] });
    res.json(out);
  });

  /* ---------- Muro del clan — APAGADO por flag (decisión del dueño) ---------- */
  const requiereMuro = (req, res) => {
    if (!muroActivo()) { res.status(403).json({ error: 'muro_desactivado' }); return false; }
    if (!req.player.clan_id) { res.status(404).json({ error: 'sin_clan' }); return false; }
    return true;
  };
  r.get('/clans/muro', authRequired(queries), (req, res) => {
    if (!requiereMuro(req, res)) return;
    res.json({ mensajes: queries.muroMensajes(req.player.clan_id, 50) });
  });
  r.post('/clans/muro', authRequired(queries), (req, res) => {
    if (!requiereMuro(req, res)) return;
    const texto = limpiaTexto(req.body?.texto, 200);
    if (!texto) return res.status(400).json({ error: 'texto_vacio' });
    if (contieneInapropiado(texto)) return res.status(400).json({ error: 'texto_inapropiado' });
    const ultimo = queries.muroUltimoDe(req.player.clan_id, req.player.id);
    if (ultimo && Date.now() - ultimo.created_at < 30_000) return res.status(429).json({ error: 'muy_rapido' });
    queries.muroPublicar(req.player.clan_id, req.player.id, texto);
    res.status(201).json({ ok: true });
  });
  r.post('/clans/muro/:id/reportar', authRequired(queries), (req, res) => {
    if (!requiereMuro(req, res)) return;
    const m = queries.muroMensaje(req.params.id);
    if (!m || m.clan_id !== req.player.clan_id) return res.status(404).json({ error: 'mensaje_no_existe' });
    if (m.player_id === req.player.id) return res.status(400).json({ error: 'no_autoreporte' });
    const rep = queries.muroReportar(m.id, req.player.id, 3); // 3 reportes → auto-oculto (queda en BD)
    res.json({ ok: true, nuevo: rep.nuevo });
  });

  // Detalle de un clan + miembros + total agregado (ampliado con liga/objetivo).
  r.get('/clans/:id', (req, res) => {
    const c = queries.getClan(req.params.id);
    if (!c) return res.status(404).json({ error: 'clan_no_existe' });
    liquidar();
    const c2 = queries.getClan(c.id); // tras liquidar puede haber cambiado de liga/temporada
    const miembros = queries.clanMembers(c2.id);
    res.json({ clanId: c2.id, name: c2.name, tag: c2.tag,
      liga: c2.liga || 1, ligaNombre: LIGAS[c2.liga || 1], puntosTemporada: c2.puntos_temporada || 0,
      objetivo: objetivoDe(c2),
      total: miembros.reduce((a, m) => a + m.total_ganado, 0),
      miembros: miembros.map((m, i) => ({ rank: i + 1, name: m.name, totalGanado: m.total_ganado })) });
  });

  // Ranking de clanes: acumulado de siempre, o por TEMPORADA (?periodo=temporada[&liga=N]).
  r.get('/clans-leaderboard', (req, res) => {
    const limit = Math.min(parseInt(req.query.limit || '50', 10) || 50, 200);
    if (req.query.periodo === 'temporada') {
      liquidar();
      const liga = parseInt(req.query.liga || '0', 10) || null;
      const tabla = queries.clanLeaderboardTemporada(temporadaLiga(), liga, limit)
        .map((c, i) => ({ rank: i + 1, ...c, ligaNombre: LIGAS[c.liga || 1] }));
      return res.json({ periodo: 'temporada', temporada: temporadaLiga(), tabla });
    }
    res.json({ tabla: queries.clanLeaderboard(limit).map((c, i) => ({ rank: i + 1, ...c })) });
  });

  return r;
}
