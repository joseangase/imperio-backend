// Simulador de la economía de "Imperio de Bares", para acotar de forma realista cuánto
// puede haber ganado un jugador dado el ESTADO que él mismo guarda (niveles de mejora por
// bar, estrellas de prestigio...). Usa las mismas fórmulas que el juego (imperio-de-bares.html):
// G_UP, FUENTES, porClic(), pasivoBar(), multPasivo(). Si cambias esas fórmulas en el juego,
// cambia también aquí — no hay import compartido porque el juego es un HTML suelto.
//
// No es una réplica exacta de la partida (no conocemos el historial de ticks del cliente);
// es una COTA SUPERIOR generosa: "con estas mejoras y este prestigio, como mucho podrías
// generar X €/s". Cualquier salto de total_ganado por encima de esa cota en el tiempo
// transcurrido se recorta. Reutilizable por el backend o por cualquier script de balance.

export const G_UP = 5.5;

// Mismas 7 fuentes que FUENTES en el juego (k, tipo, cant por nivel según el "tier" del bar, coste base, multiplicador de coste).
export const FUENTES = [
  { k: 'grifo',       tipo: 'clic',   cant: (t) => t,      c0: 15,  mult: 1.5 },
  { k: 'tabaco',      tipo: 'pasivo', cant: (t) => t,      c0: 20,  mult: 1.4 },
  { k: 'delivery',    tipo: 'pasivo', cant: (t) => 2 * t,  c0: 30,  mult: 1.5 },
  { k: 'camarero',    tipo: 'pasivo', cant: (t) => 4 * t,  c0: 60,  mult: 1.6 },
  { k: 'coctelero',   tipo: 'pasivo', cant: (t) => 8 * t,  c0: 200, mult: 1.7 },
  { k: 'tragaperras', tipo: 'pasivo', cant: (t) => 20 * t, c0: 500, mult: 1.8 },
  { k: 'auto',        tipo: 'auto',   cant: (t) => 1,      c0: 120, mult: 2.0 },
];

export const N_BARES = 20; // COLS(5) * ROWS(4) en el juego

// Máximo de clics/seg que se le concede a un jugador humano (o macro) al botón "¡Sirve!".
// Deliberadamente generoso: es una cota, no una media realista.
export const MAX_CLICS_POR_SEG = 10;

// Boost por anuncio (×2, 30 min). No podemos verificar `boostHasta` del cliente, así que
// para la cota asumimos SIEMPRE que podría estar activo (peor caso, más generoso).
export const MULT_BOOST_MAX = 2;

// Prestigio: cada estrella dura 0.05× de multiplicador permanente (multPasivo en el juego).
export const multPasivo = (estrellas) => 1 + Math.max(0, estrellas) * 0.05;

const tierDeBar = (i) => i + 1; // el juego usa i+1 como "t" en FUENTES[].cant(t) y como b.base

// Niveles de mejora (uno por fuente) de un bar, saneados: enteros, no negativos, con un
// techo absoluto para que un valor disparatado no reviente los cálculos (Math.pow, etc.).
const NIVEL_MAX_SANO = 1_000_000;
function nivelesDeBar(barState) {
  const n = Array.isArray(barState?.n) ? barState.n : [];
  return FUENTES.map((_, i) => {
    const v = Number(n[i]);
    return Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), NIVEL_MAX_SANO) : 0;
  });
}

// Ingreso por clic manual (botón "¡Sirve!") del bar i, igual que porClic() en el juego:
// base del bar (su tier) + nivel del grifo × cant(tier).
export function porClicBar(i, niveles) {
  const t = tierDeBar(i);
  return t + FUENTES[0].cant(t) * niveles[0];
}

// €/s pasivos de un bar (fuentes "pasivo" + "auto", que multiplica por porClic). Igual que pasivoBar().
export function pasivoBarPorSeg(i, barState) {
  if (!barState?.ab) return 0;
  const niveles = nivelesDeBar(barState);
  const t = tierDeBar(i);
  let s = 0;
  FUENTES.forEach((f, idx) => {
    if (f.tipo === 'pasivo') s += f.cant(t) * niveles[idx];
    else if (f.tipo === 'auto') s += niveles[idx] * f.cant(t) * porClicBar(i, niveles);
  });
  return s;
}

// Suma de €/s pasivos de los N_BARES bares del `state.bares` guardado por el cliente.
// Solo se leen las 20 primeras posiciones (por índice, igual que el juego): de más no cuentan,
// de menos se tratan como bares cerrados.
export function ingresoPasivoTotalPorSeg(bares) {
  const arr = Array.isArray(bares) ? bares : [];
  let s = 0;
  for (let i = 0; i < N_BARES; i++) s += pasivoBarPorSeg(i, arr[i]);
  return s;
}

// Suma de € por clic (una pasada) de todos los bares abiertos, para acotar el ingreso manual.
function porClicTotalDeAbiertos(bares) {
  const arr = Array.isArray(bares) ? bares : [];
  let s = 0;
  for (let i = 0; i < N_BARES; i++) {
    if (arr[i]?.ab) s += porClicBar(i, nivelesDeBar(arr[i]));
  }
  return s;
}

// Cota de estrellas de prestigio plausibles dado lo ganado en toda la vida de la cuenta.
// En el juego, reformar da estrellas = floor(sqrt(totalRun/10000)) y resetea totalRun a 0.
// Por concavidad de sqrt, la forma de maximizar estrellas totales gastando E € en total es
// reformar en tandas de exactamente 10000 (1 estrella por cada 10000), así que ninguna cuenta
// puede tener más estrellas que floor(totalGanadoHistorico / 10000).
export function estrellasMaximasPlausibles(totalGanadoHistorico) {
  return Math.max(0, Math.floor((totalGanadoHistorico || 0) / 10000));
}

// Cota superior de €/s que el `state` guardado podría estar generando ahora mismo, combinando
// ingreso pasivo (con prestigio y boost en el caso más favorable) e ingreso manual por clic
// (acotado a MAX_CLICS_POR_SEG). Es una cota generosa a propósito: mejor no castigar a un
// jugador legítimo que cerrar del todo la puerta a la trampa.
export function techoIngresoPorSeg(state, totalGanadoHistorico) {
  const bares = state?.bares;
  const estrellasReclamadas = Number(state?.estrellas) || 0;
  const estrellas = Math.max(0, Math.min(estrellasReclamadas, estrellasMaximasPlausibles(totalGanadoHistorico)));
  const mult = multPasivo(estrellas) * MULT_BOOST_MAX;
  const pasivo = ingresoPasivoTotalPorSeg(bares);
  const clic = porClicTotalDeAbiertos(bares) * MAX_CLICS_POR_SEG;
  return (pasivo + clic) * mult;
}

// Dado el total_ganado anterior, el propuesto por el cliente, el estado guardado y los
// segundos transcurridos desde el último guardado, devuelve el total_ganado que sí nos
// creemos (recortado si hace falta) y si hubo que recortar por economía implausible.
export function acotarTotalGanado({ anterior, propuesto, state, dtSeg }) {
  const techo = anterior + techoIngresoPorSeg(state, anterior) * Math.max(0, dtSeg);
  if (propuesto > techo) return { total: techo, recortado: true };
  return { total: propuesto, recortado: false };
}
