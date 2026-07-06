// ADAPTADOR: la fuente única de las fórmulas económicas es web/economia.js (compartida con el
// juego, que la carga como <script> — ver ARQUITECTURA-BACKEND.md §1). Importarla registra el
// global `Economia`; aquí solo re-exportamos con los nombres de siempre para que missions.js,
// save.js y los tests no cambien. NO añadas fórmulas aquí: van al canónico.
import '../../web/economia.js';

const E = globalThis.Economia;

export const G_UP = E.G_UP;
export const FUENTES = E.FUENTES;
export const N_BARES = E.N_BARES;
export const MAX_CLICS_POR_SEG = E.MAX_CLICS_POR_SEG;
export const MULT_BOOST_MAX = E.MULT_BOOST_MAX;
export const multPasivo = E.multPasivo;
export const porClicBar = E.porClicBar;
export const pasivoBarPorSeg = E.pasivoBarPorSeg;
export const ingresoPasivoTotalPorSeg = E.ingresoPasivoTotalPorSeg;
export const estrellasMaximasPlausibles = E.estrellasMaximasPlausibles;
export const techoIngresoPorSeg = E.techoIngresoPorSeg;
export const acotarTotalGanado = E.acotarTotalGanado;
export const progresoPlausible = E.progresoPlausible;
