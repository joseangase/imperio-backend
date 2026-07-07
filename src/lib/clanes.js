// Clanes vivos — reglas de dominio (ARQUITECTURA-CLANES.md). Lógica pura salvo la
// liquidación, que recibe `queries` (transacciones y mutex los pone la ruta/BD).
import { semanaUTC } from './missions.js';

export const LIGAS = { 1: 'bronce', 2: 'plata', 3: 'oro', 4: 'diamante' };
export const LIGA_MAX = 4;

// Temporada de liga = mes natural UTC ("YYYY-MM"). Independiente de la de eventos (live-ops).
export const temporadaLiga = (d = new Date()) => d.toISOString().slice(0, 7);
export { semanaUTC };

// Meta cooperativa semanal: crece con el tamaño del clan y con la división.
export const metaSemanal = (nMiembros, liga) => 2500 * Math.max(1, nMiembros) * Math.max(1, liga);

// Bono de puntos por cumplir la meta: 25% de la meta, una vez por semana (mutex en BD).
export const bonoSemanal = (meta) => Math.round(meta * 0.25);

// Tope de aporte semanal POR JUGADOR: 5.000 de base + 10% de su total ganado AUTORITATIVO
// (el de la BD, ya pasado por las cotas anti-cheat de /save) — nunca de lo que diga el cliente.
export const topeSemanalJugador = (totalGanadoAutoritativo) =>
  5000 + 0.10 * Math.max(0, totalGanadoAutoritativo || 0);

// Recompensas (SOLO gemas = cosmético; jamás € → el ranking individual es intocable).
export const gemasRecompensaSemanal = (liga) => 20 + 5 * Math.max(1, liga);
export const gemasRecompensaTemporada = (liga) => 40 + 10 * Math.max(1, liga);

/* Clasificación de una división y veredicto de ascenso/descenso:
   - ascienden los ceil(20%) primeros CON puntos > 0 (nunca desde Diamante);
   - descienden los ceil(20%) últimos (nunca desde Bronce);
   - con menos de 5 clanes, sube/baja como mucho 1. Desempate estable por nombre. */
export function veredictosDivision(clanes, liga) {
  const orden = [...clanes].sort((a, b) => (b.puntos_temporada - a.puntos_temporada) || a.name.localeCompare(b.name));
  const n = orden.length;
  const cupo = Math.min(Math.ceil(n * 0.2), Math.max(1, Math.floor(n / 2))); // nunca cruzarse
  return orden.map((c, i) => {
    let resultado = 'se_mantiene';
    if (i < cupo && liga < LIGA_MAX && c.puntos_temporada > 0) resultado = 'asciende';
    else if (i >= n - cupo && liga > 1 && n > 1) resultado = 'desciende';
    return { clan: c, posicion: i + 1, resultado };
  });
}

/* Liquidación perezosa de la temporada anterior (sin cron): la llama cualquier endpoint de
   clanes DENTRO de una transacción. El mutex (INSERT OR IGNORE en temporadas_liga) garantiza
   que solo una petición liquida aunque lleguen varias a la vez. Los clanes nuevos o recién
   migrados (temporada NULL) simplemente se incorporan a la temporada vigente sin historial. */
export function liquidarTemporadaSiToca(queries, ahora = new Date()) {
  const actual = temporadaLiga(ahora);
  const desfasados = queries.clanesDeTemporadaDistinta(actual);
  if (!desfasados.length) return { liquidada: false };

  const conHistorial = desfasados.filter(c => c.temporada);          // jugaron una temporada anterior
  const sinHistorial = desfasados.filter(c => !c.temporada);         // nuevos / migrados: solo incorporar
  for (const c of sinHistorial) queries.fijarTemporadaClan(c.id, actual, c.liga || 1);
  if (!conHistorial.length) return { liquidada: false };

  // Puede haber varias temporadas viejas mezcladas (servidor parado un tiempo): se liquida
  // cada una por separado, aunque lo normal es una sola.
  let alguna = false;
  const porTemporada = new Map();
  for (const c of conHistorial) {
    if (!porTemporada.has(c.temporada)) porTemporada.set(c.temporada, []);
    porTemporada.get(c.temporada).push(c);
  }
  for (const [temporada, clanes] of porTemporada) {
    if (!queries.intentarLiquidarTemporada(temporada)) continue;     // otra petición la está liquidando
    alguna = true;
    const porLiga = new Map();
    for (const c of clanes) { const l = c.liga || 1;
      if (!porLiga.has(l)) porLiga.set(l, []); porLiga.get(l).push(c); }
    for (const [liga, grupo] of porLiga) {
      for (const { clan, posicion, resultado } of veredictosDivision(grupo, liga)) {
        queries.escribirHistorialLiga(temporada, clan.id, liga, clan.puntos_temporada, posicion, resultado);
        const nuevaLiga = resultado === 'asciende' ? liga + 1 : resultado === 'desciende' ? liga - 1 : liga;
        queries.fijarTemporadaClan(clan.id, actual, nuevaLiga);
      }
    }
  }
  return { liquidada: alguna };
}
