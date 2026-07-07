/* ============================================================================
   ECONOMÍA — fuente ÚNICA de las fórmulas económicas del juego
   ============================================================================
   Antes estas fórmulas estaban DUPLICADAS entre imperio-de-bares.html y
   src/lib/economySim.js (con la nota "si cambias una, cambia la otra"). Desde
   ahora hay UNA definición, con el mismo patrón dual que ciudad-modelo.js:
   - Navegador: <script src="economia.js"> → global `Economia`. El juego toma
     de aquí G_UP, FUENTES, TRASPASO, prestigio y topes (alias al cargar).
   - Node: `import '../../web/economia.js'` → `globalThis.Economia`.
     src/lib/economySim.js es un adaptador fino que re-exporta de aquí.
   Sin DOM, sin node:sqlite, sin dependencias: solo fórmulas y cotas.

   Dos niveles de recálculo del servidor (ver ARQUITECTURA-BACKEND.md §2):
   - techoIngresoPorSeg / acotarTotalGanado → cota LEGACY (la de siempre,
     activa en producción): generosa, asume clics máximos y boost permanente
     durante todo el intervalo.
   - progresoPlausible → cota REFINADA (nueva, para shadow/enforce): descuenta
     lo que el juego real no da — si pasan días entre guardados, el juego solo
     habría concedido el tope offline (10 h) + una sesión activa acotada.
   ============================================================================ */
(function (raiz) {
  'use strict';

  const G_UP = 5.5;

  // Las 7 fuentes de ingreso de cada bar. `ic`/`nom` son metadatos de UI (el juego los pinta;
  // el backend los ignora). `cant(t)` = cantidad por nivel según el tier del bar (i+1).
  const FUENTES = [
    { k: 'grifo',       ic: '🍺',  nom: 'Grifo (clic)',        tipo: 'clic',   cant: (t) => t,      c0: 15,  mult: 1.5 },
    { k: 'tabaco',      ic: '🚬',  nom: 'Estanco',             tipo: 'pasivo', cant: (t) => t,      c0: 20,  mult: 1.4 },
    { k: 'delivery',    ic: '🛵',  nom: 'Delivery',            tipo: 'pasivo', cant: (t) => 2 * t,  c0: 30,  mult: 1.5 },
    { k: 'camarero',    ic: '🧑‍🍳', nom: 'Camarero',            tipo: 'pasivo', cant: (t) => 4 * t,  c0: 60,  mult: 1.6 },
    { k: 'coctelero',   ic: '🍸',  nom: 'Coctelero',           tipo: 'pasivo', cant: (t) => 8 * t,  c0: 200, mult: 1.7 },
    { k: 'tragaperras', ic: '🎰',  nom: 'Tragaperras',         tipo: 'pasivo', cant: (t) => 20 * t, c0: 500, mult: 1.8 },
    { k: 'auto',        ic: '🔁',  nom: 'Camarero automático', tipo: 'auto',   cant: (t) => 1,      c0: 120, mult: 2.0 },
  ];

  const N_BARES = 20;
  // Coste de traspaso (abrir) cada bar: 0 el primero, 2000×2.6^(i-1) después.
  const TRASPASO = []; for (let i = 0; i < N_BARES; i++) TRASPASO.push(i === 0 ? 0 : Math.round(2000 * Math.pow(2.6, i - 1)));

  /* ---------- topes / constantes de cota ---------- */
  const MAX_CLICS_POR_SEG = 10;    // clics/seg concedidos a un humano (o macro) — cota generosa
  const MULT_BOOST_MAX = 2;        // boost por anuncio (×2): la cota asume que siempre podría estar activo
  const TOPE_OFFLINE_SEG = 36000;  // 10 h — MISMO tope que la ganancia offline del juego
  const SESION_MAX_SEG = 8 * 3600; // juego activo continuado plausible ENTRE guardados (el juego
                                   // autoguarda cada 45 s: un dt de días = no estaba jugando)

  /* ---------- prestigio ---------- */
  const multPasivo = (estrellas) => 1 + Math.max(0, estrellas) * 0.05;
  // Reformar da floor(sqrt(totalRun/10000)) estrellas y resetea totalRun.
  const estrellasPorReforma = (totalRun) => Math.max(0, Math.floor(Math.sqrt(Math.max(0, totalRun) / 10000)));
  // Cota de estrellas acumulables gastando E € históricos: por concavidad de sqrt, lo óptimo es
  // reformar en tandas de 10000 → nunca más de floor(historico/10000) estrellas.
  const estrellasMaximasPlausibles = (totalGanadoHistorico) => Math.max(0, Math.floor((totalGanadoHistorico || 0) / 10000));

  /* ---------- recálculo desde un `state` serializado ---------- */
  const tierDeBar = (i) => i + 1;
  const NIVEL_MAX_SANO = 1_000_000;
  function nivelesDeBar(barState) {
    const n = Array.isArray(barState?.n) ? barState.n : [];
    return FUENTES.map((_, i) => { const v = Number(n[i]);
      return Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), NIVEL_MAX_SANO) : 0; });
  }
  /* `multsPersonal` (opcional): matriz {barIdx:{fuenteIdx:factor}} que produce
     Personal.multiplicadoresDe(state.plantilla) — empleados asignados al bar. Es un DATO
     calculado por UN solo módulo (personal.js) y consumido aquí por juego y cotas por igual:
     cero fórmulas duplicadas. Sin plantilla, todo factor es 1 (comportamiento de siempre). */
  const factorDe = (mults, i, idx) => (mults && mults[i] && mults[i][idx]) || 1;
  function porClicBar(i, niveles, mults) { const t = tierDeBar(i);
    return (t + FUENTES[0].cant(t) * niveles[0]) * factorDe(mults, i, 0); }
  function pasivoBarPorSeg(i, barState, mults) {
    if (!barState?.ab) return 0;
    const niveles = nivelesDeBar(barState), t = tierDeBar(i);
    let s = 0;
    FUENTES.forEach((f, idx) => {
      if (f.tipo === 'pasivo') s += f.cant(t) * niveles[idx] * factorDe(mults, i, idx);
      else if (f.tipo === 'auto') s += niveles[idx] * f.cant(t) * porClicBar(i, niveles, mults) * factorDe(mults, i, idx);
    });
    return s;
  }
  function ingresoPasivoTotalPorSeg(bares, mults) {
    const arr = Array.isArray(bares) ? bares : [];
    let s = 0; for (let i = 0; i < N_BARES; i++) s += pasivoBarPorSeg(i, arr[i], mults);
    return s;
  }
  function porClicTotalDeAbiertos(bares, mults) {
    const arr = Array.isArray(bares) ? bares : [];
    let s = 0; for (let i = 0; i < N_BARES; i++) if (arr[i]?.ab) s += porClicBar(i, nivelesDeBar(arr[i]), mults);
    return s;
  }

  /* Cota LEGACY (la de siempre): €/s máximos del `state`, asumiendo el caso más favorable
     durante TODO el intervalo. Generosa a propósito. `multEvento` (opcional, ≥1) es el factor
     de un evento live-ops `mult_ingresos` activo — es un DATO que servidor y cliente leen del
     MISMO eventos.json (GET /api/eventos), no una fórmula duplicada. */
  function techoIngresoPorSeg(state, totalGanadoHistorico, multEvento, multsPersonal) {
    const estrellasReclamadas = Number(state?.estrellas) || 0;
    const estrellas = Math.max(0, Math.min(estrellasReclamadas, estrellasMaximasPlausibles(totalGanadoHistorico)));
    const mult = multPasivo(estrellas) * MULT_BOOST_MAX * Math.max(1, multEvento || 1);
    return (ingresoPasivoTotalPorSeg(state?.bares, multsPersonal)
          + porClicTotalDeAbiertos(state?.bares, multsPersonal) * MAX_CLICS_POR_SEG) * mult;
  }
  function acotarTotalGanado({ anterior, propuesto, state, dtSeg, multEvento, multsPersonal }) {
    const techo = anterior + techoIngresoPorSeg(state, anterior, multEvento, multsPersonal) * Math.max(0, dtSeg);
    if (propuesto > techo) return { total: techo, recortado: true };
    return { total: propuesto, recortado: false };
  }

  /* Cota REFINADA (autoridad shadow/enforce, ver ARQUITECTURA-BACKEND.md §2-3): máximo aumento
     plausible de totalGanado en dtSeg contando cómo funciona el juego DE VERDAD:
     - pasivo: como mucho una sesión activa (SESION_MAX) + el tope offline (10 h) por intervalo;
     - clics y boost: solo durante el tramo activo (nadie clica/ve anuncios con la app cerrada).
     Devuelve el AUMENTO máximo (no el total). */
  function progresoPlausible(state, dtSeg, totalGanadoHistorico, multEvento, multsPersonal) {
    const dt = Math.max(0, Number(dtSeg) || 0);
    const estrellasReclamadas = Number(state?.estrellas) || 0;
    const estrellas = Math.max(0, Math.min(estrellasReclamadas, estrellasMaximasPlausibles(totalGanadoHistorico)));
    const base = multPasivo(estrellas) * Math.max(1, multEvento || 1); // factor live-ops (dato compartido)
    const pasivo = ingresoPasivoTotalPorSeg(state?.bares, multsPersonal);
    const clic = porClicTotalDeAbiertos(state?.bares, multsPersonal) * MAX_CLICS_POR_SEG;
    const activo = Math.min(dt, SESION_MAX_SEG);
    const pasivoSeg = Math.min(dt, SESION_MAX_SEG + TOPE_OFFLINE_SEG);
    return pasivo * pasivoSeg * base * MULT_BOOST_MAX   // pasivo: activo con boost + offline (cota: boost en todo el tramo)
         + clic * activo * base * MULT_BOOST_MAX;       // clics: solo el tramo activo
  }

  raiz.Economia = {
    G_UP, FUENTES, N_BARES, TRASPASO,
    MAX_CLICS_POR_SEG, MULT_BOOST_MAX, TOPE_OFFLINE_SEG, SESION_MAX_SEG,
    multPasivo, estrellasPorReforma, estrellasMaximasPlausibles,
    porClicBar, pasivoBarPorSeg, ingresoPasivoTotalPorSeg,
    techoIngresoPorSeg, acotarTotalGanado, progresoPlausible,
  };
})(typeof window !== 'undefined' ? window : globalThis);
