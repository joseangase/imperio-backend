// Misiones diarias/semanales de "Imperio de Bares". Catálogo fijo de 14 tipos (no añadir más
// sin actualizar también el HTML del juego, que duplica esta lógica — igual que economySim.js,
// no hay import compartido porque el juego es un HTML suelto).
//
// Progreso y reclamos viven DENTRO de `state.misiones` (el mismo JSON que ya guarda /api/save),
// no en tablas nuevas. La rotación (qué misiones tocan) es determinista por fecha/semana (UTC):
// misma fecha = mismos tipos de misión para todo el mundo. Los objetivos y recompensas (el "X")
// sí varían por jugador, escalados a partir de una FOTO de su progreso tomada el día/semana en
// que se le asignaron esas misiones (guardada en el propio `state`), para que no cambien a media
// jornada si el jugador mejora entretanto.
//
// Verificación al reclamar: para los tipos que se pueden recalcular directamente del `state`
// (ritmo €/s, nivel de una fuente, bares abiertos, estrellas, racha, pertenencia a clan) el
// servidor IGNORA el contador que mande el cliente y recalcula por su cuenta. Para los que son
// puramente contadores de eventos (clics, mejoras compradas, gemas conseguidas...) no hay forma
// de reconstruirlos sin guardar cada tick, así que se confía en el contador guardado — pero el
// daño de falsificarlo está acotado: cada misión solo puede reclamarse una vez y da una
// recompensa fija y modesta (ver reglas de recompensa más abajo), nunca proporcional al progreso.
import { N_BARES, pasivoBarPorSeg, ingresoPasivoTotalPorSeg, multPasivo } from './economySim.js';

const FUENTE_COCTELERO = 4, FUENTE_TRAGAPERRAS = 5;
const NOMBRE_FUENTE = { [FUENTE_COCTELERO]: 'Coctelero', [FUENTE_TRAGAPERRAS]: 'Tragaperras' };

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const numFinito0 = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);

// ---- Fecha/semana (UTC, para que el "día" no dependa de la zona horaria del jugador) ----
export const fechaUTC = (d = new Date()) => d.toISOString().slice(0, 10);
export function semanaUTC(d = new Date()) {
  const dia = d.getUTCDay() || 7; // lunes=1 ... domingo=7
  const lunes = new Date(d);
  lunes.setUTCDate(d.getUTCDate() - dia + 1);
  return fechaUTC(lunes);
}

// ---- RNG determinista a partir de un string (misma semilla = misma secuencia siempre) ----
function hashSemilla(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rngDe = (semilla) => mulberry32(hashSemilla(semilla));
const elegir = (rng, arr) => arr[Math.floor(rng() * arr.length)];

// ---- Estadísticas del jugador a partir de su `state` (mismas fórmulas que economySim.js) ----
// `fuenteIdx` opcional: si se da, también calcula el nivel máximo de esa fuente entre los bares.
export function statsDeState(state, fuenteIdx) {
  const bares = Array.isArray(state?.bares) ? state.bares : [];
  let tierMax = 0, baresAbiertos = 0, mejorBarRitmo = 0, nivelFuente = 0;
  for (let i = 0; i < N_BARES; i++) {
    const b = bares[i];
    if (!b?.ab) continue;
    tierMax = i + 1; baresAbiertos++;
    mejorBarRitmo = Math.max(mejorBarRitmo, pasivoBarPorSeg(i, b));
    if (fuenteIdx !== undefined) nivelFuente = Math.max(nivelFuente, numFinito0(b?.n?.[fuenteIdx]));
  }
  const estrellas = Math.max(0, numFinito0(state?.estrellas));
  const mult = multPasivo(estrellas);
  const ritmo = ingresoPasivoTotalPorSeg(bares) * mult; // sin boost (temporal, no debe fijar objetivos)
  return { tierMax, baresAbiertos, mejorBarRitmo, estrellas, mult, ritmo, nivelFuente };
}

// ---- Recompensas (para no romper el balance tuneado con G_UP=5.5) ----
// Diaria en €: ~15 minutos al ritmo actual (con un suelo = tocar el grifo del bar más avanzado,
// para que un jugador recién empezado también reciba algo significativo).
function recompensaEuros(stats) {
  const base = Math.max(stats.ritmo, stats.tierMax + 1);
  return { tipo: 'euros', cantidad: Math.round(base * 60 * 15) };
}
function recompensaGemas(stats) {
  return { tipo: 'gemas', cantidad: clamp(Math.round(5 + stats.tierMax * 0.5), 5, 15) };
}
function recompensaEurosSemanal(stats) {
  const r = recompensaEuros(stats); return { tipo: 'euros', cantidad: r.cantidad * 4 };
}
function recompensaGemasSemanal(stats) {
  return { tipo: 'gemas', cantidad: clamp(Math.round(30 + stats.tierMax * 1.5), 30, 60) };
}

// ---- Qué TIPOS de misión tocan hoy/esta semana (global, solo depende de la fecha) ----
export function idsMisionesDelDia(fecha = fechaUTC()) {
  const rng = rngDe('diaria:' + fecha);
  const servir = elegir(rng, [1, 2, 3]);
  const economia = elegir(rng, [4, 5, 6]);
  const fuenteMision6 = elegir(rng, [FUENTE_COCTELERO, FUENTE_TRAGAPERRAS]);
  const inicioAnio = Date.UTC(Number(fecha.slice(0, 4)), 0, 1);
  const diaDelAnio = Math.floor((Date.UTC(...fecha.split('-').map(Number)) - inicioAnio) / 86400000);
  const gruposVariables = [[7, 8], [9, 10], [13, 14, 15, 16, 17]];
  const variable = elegir(rng, gruposVariables[((diaDelAnio % 3) + 3) % 3]);
  return { ids: [servir, economia, variable], fuenteMision6 };
}

// Semanales: 11+12 (prestigio) salvo que el jugador ya tenga muchas estrellas (>=10), en cuyo
// caso la 12 se sustituye por la 8 (misma mecánica de "abrir bares", pero en grande y semanal).
export function idsMisionesDeLaSemana(semana = semanaUTC(), estrellasSnapshot = 0) {
  return estrellasSnapshot >= 10 ? [11, 8] : [11, 12];
}

// ---- Objetivo (el "X") y recompensa de una misión, a partir de la FOTO de progreso guardada ----
export function objetivoYRecompensa(id, stats, { periodo } = {}) {
  const esSemanal = periodo === 'semanal';
  switch (id) {
    case 1: return { objetivo: Math.round(30 + stats.tierMax * 4), recompensa: recompensaEuros(stats) };
    case 2: return { objetivo: Math.round(Math.max(stats.mejorBarRitmo, stats.tierMax + 1) * 60 * 5), recompensa: recompensaGemas(stats) };
    case 3: return { objetivo: 3, recompensa: recompensaEuros(stats) };
    case 4: return { objetivo: Math.round(Math.max(stats.ritmo * 1.3, (stats.tierMax + 1) * 1.5)), recompensa: recompensaGemas(stats) };
    case 5: return { objetivo: clamp(5 + Math.floor(stats.tierMax / 4), 5, 12), recompensa: recompensaEuros(stats) };
    case 6: return { objetivo: stats.nivelFuente + clamp(3 + Math.floor(stats.tierMax / 6), 3, 8), recompensa: recompensaGemas(stats) };
    case 7: return { objetivo: 1, recompensa: recompensaEuros(stats) };
    case 8: return esSemanal
      ? { objetivo: clamp(2 + Math.floor(stats.baresAbiertos / 5), 2, 4), recompensa: recompensaEurosSemanal(stats) }
      : { objetivo: 1, recompensa: recompensaEuros(stats) };
    case 9: return { objetivo: clamp(10 + stats.tierMax, 10, 30), recompensa: recompensaEuros(stats) };
    case 10: return { objetivo: 1, recompensa: recompensaGemas(stats) };
    case 11: return { objetivo: 1, recompensa: recompensaEurosSemanal(stats) };
    case 12: return { objetivo: Math.round((stats.mult + 0.2) * 100) / 100, recompensa: recompensaGemasSemanal(stats) };
    case 13: return { objetivo: 1, recompensa: { tipo: 'gemas', cantidad: 3 } };
    case 14: return { objetivo: 1, recompensa: { tipo: 'euros', cantidad: 50 } };
    case 15: return { objetivo: 1, recompensa: recompensaEuros(stats) }; // Ficha a un empleado (PERSONAL)
    case 16: return { objetivo: 2, recompensa: recompensaGemas(stats) }; // Completa 2 pedidos (HORAS PUNTA)
    case 17: return { objetivo: 1, recompensa: recompensaEuros(stats) }; // Descubre una receta (RECETARIO)
    default: throw new Error('mision_desconocida');
  }
}

export function textoDeMision(id, objetivo, { fuenteMision6 } = {}) {
  switch (id) {
    case 1: return `Sirve ${objetivo} veces tocando el grifo hoy`;
    case 2: return `Gana ${objetivo}€ en un solo bar hoy`;
    case 3: return 'Sirve en 3 bares distintos hoy';
    case 4: return `Alcanza ${objetivo}€/s de ritmo total`;
    case 5: return `Compra ${objetivo} mejoras hoy (cualquier tipo, cualquier bar)`;
    case 6: return `Sube el ${NOMBRE_FUENTE[fuenteMision6] || 'Coctelero'} a nivel ${objetivo} en algún bar`;
    case 7: return 'Abre un bar nuevo hoy';
    case 8: return objetivo > 1 ? `Abre ${objetivo} bares nuevos esta semana` : 'Paga el traspaso de un bar nuevo hoy';
    case 9: return `Consigue ${objetivo} gemas hoy (como sea)`;
    case 10: return 'Gasta gemas en un cosmético hoy (renombrar, decorar o skin)';
    case 11: return 'Haz una Reforma (prestigio) esta semana';
    case 12: return `Sube tu multiplicador de estrellas a ×${objetivo} esta semana`;
    case 13: return 'Consulta el ranking o entra en un clan';
    case 14: return 'Reclama la recompensa diaria 🎁';
    case 15: return 'Ficha a un empleado hoy 👨‍🍳';
    case 16: return 'Completa 2 pedidos especiales hoy 🔥';
    case 17: return 'Descubre una receta nueva hoy 📖';
    default: return '';
  }
}

// ---- Progreso real de una misión, priorizando lo recalculable desde el propio `state` ----
export function progresoDe(id, periodo, state, snapshot, statsAhora, { fuenteMision6, enClan } = {}) {
  const raw = (periodo === 'semanal' ? state?.misiones?.progresoSemanal : state?.misiones?.progresoDiario) || {};
  switch (id) {
    case 1: return clamp(numFinito0(raw.clicsGrifo), 0, 200_000);
    case 2: { const m = raw.gananciaPorBar || {}; const vals = Object.values(m).map(numFinito0); return vals.length ? Math.max(0, ...vals) : 0; }
    case 3: return Math.min(3, new Set(Array.isArray(raw.baresServidos) ? raw.baresServidos : []).size);
    case 4: return statsAhora.ritmo;
    case 5: return clamp(numFinito0(raw.mejorasCompradas), 0, 100_000);
    case 6: {
      const bares = Array.isArray(state?.bares) ? state.bares : [];
      let max = 0;
      for (const b of bares) max = Math.max(max, numFinito0(b?.n?.[fuenteMision6]));
      return max;
    }
    case 7: case 8: return Math.max(0, statsAhora.baresAbiertos - (snapshot?.baresAbiertos || 0));
    case 9: return clamp(numFinito0(raw.gemasGanadas), 0, 100_000);
    case 10: return raw.cosmeticoComprado ? 1 : 0;
    case 11: return Math.max(0, statsAhora.estrellas - (snapshot?.estrellas || 0)) >= 1 ? 1 : 0;
    case 12: return statsAhora.mult;
    case 13: return (state?.logros?.vioRanking || !!enClan) ? 1 : 0;
    case 14: return numFinito0(state?.racha) > 0 ? 1 : 0;
    case 15: return clamp(numFinito0(raw.fichajesHoy), 0, 100);
    case 16: return clamp(numFinito0(raw.pedidosHoy), 0, 100);
    case 17: return clamp(numFinito0(raw.recetasHoy), 0, 100);
    default: return 0;
  }
}

// ---- Progreso diario/semanal en blanco, y "asegurar" que el state trae misiones al día ----
function progresoDiarioVacio() {
  return { clicsGrifo: 0, gananciaPorBar: {}, baresServidos: [], mejorasCompradas: 0, gemasGanadas: 0, cosmeticoComprado: false };
}

// Recalcula `state.misiones` in-place si cambió el día/semana natural (UTC), tomando una foto
// nueva de progreso del jugador para escalar los objetivos de las misiones recién asignadas.
// Debe llamarse tanto en el cliente (para pintar/actualizar la UI) como en el servidor (antes de
// verificar un reclamo), con la MISMA lógica — por eso vive aquí y no en cada sitio por separado.
export function asegurarMisionesActualizadas(state) {
  state.misiones = (state.misiones && typeof state.misiones === 'object') ? state.misiones : {};
  const m = state.misiones;
  const hoy = fechaUTC(), semana = semanaUTC();
  if (m.fecha !== hoy) {
    const { fuenteMision6 } = idsMisionesDelDia(hoy);
    m.fecha = hoy;
    m.snapshotDiario = statsDeState(state, fuenteMision6);
    m.progresoDiario = progresoDiarioVacio();
    m.reclamadasDiarias = [];
  }
  if (m.semana !== semana) {
    m.semana = semana;
    m.snapshotSemanal = statsDeState(state);
    m.reclamadasSemanales = [];
  }
  m.logros = (m.logros && typeof m.logros === 'object') ? m.logros : { reclamados: [] };
  if (!Array.isArray(m.logros.reclamados)) m.logros.reclamados = [];
  if (!Array.isArray(m.reclamadasDiarias)) m.reclamadasDiarias = [];
  if (!Array.isArray(m.reclamadasSemanales)) m.reclamadasSemanales = [];
  return state;
}

function aplicarRecompensa(state, recompensa) {
  if (recompensa.tipo === 'euros') state.dinero = numFinito0(state.dinero) + recompensa.cantidad;
  else state.gemas = numFinito0(state.gemas) + recompensa.cantidad;
}

// Devuelve el catálogo completo de misiones activas ahora mismo (para pintar la UI), ya
// resueltas con objetivo/progreso/recompensa/reclamada, listas para mostrar.
export function misionesActivas(state, { enClan } = {}) {
  const s = asegurarMisionesActualizadas(state);
  const m = s.misiones;
  const { ids: idsDia, fuenteMision6 } = idsMisionesDelDia(m.fecha);
  const idsSemana = idsMisionesDeLaSemana(m.semana, m.snapshotSemanal.estrellas);
  const statsAhora = statsDeState(s, fuenteMision6);

  const resolver = (id, periodo, snapshot, reclamadas) => {
    const { objetivo, recompensa } = objetivoYRecompensa(id, snapshot, { periodo, fuenteMision6 });
    const progreso = progresoDe(id, periodo, s, snapshot, statsAhora, { fuenteMision6, enClan });
    const esLogro = id === 13 || id === 14;
    const reclamada = esLogro ? m.logros.reclamados.includes(id) : reclamadas.includes(id);
    return { id, periodo, texto: textoDeMision(id, objetivo, { fuenteMision6 }), objetivo,
      progreso: Math.min(progreso, objetivo), recompensa, completada: progreso >= objetivo, reclamada };
  };

  return {
    diarias: idsDia.map((id) => resolver(id, 'diaria', m.snapshotDiario, m.reclamadasDiarias)),
    semanales: idsSemana.map((id) => resolver(id, 'semanal', m.snapshotSemanal, m.reclamadasSemanales)),
  };
}

// ---- Reclamar una misión: recomputa todo desde cero, no se fía del cliente más que para los
// contadores de eventos que no se pueden reconstruir (ver cabecera del archivo). Devuelve un
// nuevo `state` (no muta el original) con la recompensa aplicada y la misión marcada.
export function reclamarMision({ state, id, periodo, enClan }) {
  if (!Number.isInteger(id) || id < 1 || id > 14) return { ok: false, error: 'id_invalido' };
  if (periodo !== 'diaria' && periodo !== 'semanal') return { ok: false, error: 'periodo_invalido' };

  const s = JSON.parse(JSON.stringify(state ?? {}));
  asegurarMisionesActualizadas(s);
  const m = s.misiones;

  // Los "logros" (13/14) son de una sola vez en la vida de la cuenta, no por día/semana,
  // aunque hoy aparezcan en la rotación diaria.
  if (id === 13 || id === 14) {
    if (m.logros.reclamados.includes(id)) return { ok: false, error: 'ya_reclamada' };
    const statsAhora = statsDeState(s, 0);
    const { objetivo, recompensa } = objetivoYRecompensa(id, statsAhora, {});
    const progreso = progresoDe(id, periodo, s, statsAhora, statsAhora, { enClan });
    if (progreso < objetivo) return { ok: false, error: 'no_completada' };
    aplicarRecompensa(s, recompensa);
    m.logros.reclamados.push(id);
    return { ok: true, state: s, recompensa };
  }

  const { ids: idsDia, fuenteMision6 } = idsMisionesDelDia(m.fecha);
  const idsSemana = idsMisionesDeLaSemana(m.semana, m.snapshotSemanal.estrellas);
  const activos = periodo === 'diaria' ? idsDia : idsSemana;
  if (!activos.includes(id)) return { ok: false, error: 'mision_no_activa' };

  const reclamadas = periodo === 'diaria' ? m.reclamadasDiarias : m.reclamadasSemanales;
  if (reclamadas.includes(id)) return { ok: false, error: 'ya_reclamada' };

  const snapshot = periodo === 'diaria' ? m.snapshotDiario : m.snapshotSemanal;
  const statsAhora = statsDeState(s, fuenteMision6);
  const { objetivo, recompensa } = objetivoYRecompensa(id, snapshot, { periodo, fuenteMision6 });
  const progreso = progresoDe(id, periodo, s, snapshot, statsAhora, { fuenteMision6, enClan });
  if (progreso < objetivo) return { ok: false, error: 'no_completada' };

  aplicarRecompensa(s, recompensa);
  reclamadas.push(id);
  return { ok: true, state: s, recompensa };
}
