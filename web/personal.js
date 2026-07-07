/* ============================================================================
   PERSONAL — empleados con nombre, cara y rasgos (fuente ÚNICA, ver
   ARQUITECTURA-PERSONAL.md). Mismo patrón dual que economia.js:
   navegador `<script src>` → global `Personal`; Node → globalThis.Personal.
   Depende SOLO de `Economia` (cargar economia.js antes).

   Principio clave: en el guardado solo viven {id, fichadoEn, asignadoA,
   asignadoTs}. TODO lo demás (nombre, cara, rareza, rasgo, contra, coste) se
   RE-DERIVA del id con RNG determinista → un empleado inventado se detecta
   re-derivando, y la bolsa diaria es idéntica para todos sin servidor.
   La EXISTENCIA es propiedad del servidor (endpoints fichar/despedir); la
   ASIGNACIÓN es del cliente (solo decide dónde aplica un multiplicador ya
   legítimo). ============================================================== */
(function (raiz) {
  'use strict';
  const E = raiz.Economia;

  /* RNG determinista (mismo algoritmo que las misiones: FNV + mulberry32). */
  function hashSemilla(str) { let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function mulberry32(seed) { let a = seed; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rngDe = (s) => mulberry32(hashSemilla(s));
  const fechaUTC = (d = new Date()) => d.toISOString().slice(0, 10);

  /* ---------- catálogos (DATOS, no código disperso) ---------- */
  // Pesos honestos de rareza (suman 100; testeados en test/personal.mjs).
  const RAREZAS = [['comun', 74], ['raro', 22], ['legendario', 4]];
  const RASGO_PCT = { comun: 8, raro: 15, legendario: 25 }; // % positivo base por rareza
  const PROB_CONTRA = { comun: .35, raro: .50, legendario: .25 };
  const CONTRA_PCT = 5;                                     // % negativo (a OTRA fuente)
  const NIVEL_MAX = 5, DIAS_POR_NIVEL = 3, PCT_POR_NIVEL = 2;
  const CANDIDATOS_DIA = 4;      // slots 0..3 de la bolsa normal
  const SLOT_LEGENDARIO = 4;     // slot extra SOLO fichable con el evento candidato_legendario
  const BANQUILLO = 2;           // huecos globales sin asignar
  const COSTE_BASE = { comun: 500, raro: 2500, legendario: 12000 };

  // Nombres castizos (nombres propios: NO se traducen, regla del proyecto). El APODO sí es
  // i18n: aquí va su id (`apodoId` por fuente del rasgo) y el texto vive en i18n/es|en.js.
  const NOMBRES = ['Paco', 'Mari Carmen', 'Manolo', 'Loli', 'Rafa', 'Puri', 'Andrés', 'Chelo',
    'Curro', 'Amparo', 'Tono', 'Fina', 'Quique', 'Reme', 'Blas', 'Sole', 'Nando', 'Trini', 'Pepe', 'Lola'];

  /* ---------- derivación completa de un candidato/empleado desde su semilla ---------- */
  function candidatoDe(fecha, idx) {
    const rng = rngDe(`personal:${fecha}:${idx}`);
    let rareza;
    if (idx === SLOT_LEGENDARIO) rareza = 'legendario';           // el slot de evento SIEMPRE lo es
    else { const p = rng() * 100; rareza = p < RAREZAS[0][1] ? 'comun' : p < RAREZAS[0][1] + RAREZAS[1][1] ? 'raro' : 'legendario'; }
    const fuenteIdx = Math.floor(rng() * E.FUENTES.length);
    let contra = null;
    if (rng() < PROB_CONTRA[rareza]) {
      const otra = (fuenteIdx + 1 + Math.floor(rng() * (E.FUENTES.length - 1))) % E.FUENTES.length;
      contra = { fuenteIdx: otra, pct: CONTRA_PCT };
    }
    return {
      id: `e-${fecha}-${idx}`, fecha, idx, rareza,
      nombre: NOMBRES[Math.floor(rng() * NOMBRES.length)],
      apodoId: E.FUENTES[fuenteIdx].k,                            // texto del apodo: i18n
      cara: Math.floor(rng() * 4294967296),                       // semilla del retrato componible
      rasgo: { fuenteIdx, pct: RASGO_PCT[rareza] },
      contra,
    };
  }
  // Migrados (camareros de toda la vida, ver §6 del diseño): re-derivables del índice de bar.
  function migradoDe(barIdx) {
    const rng = rngDe(`personal:mig:${barIdx}`);
    return { id: `mig-${barIdx}`, rareza: 'comun',
      nombre: NOMBRES[Math.floor(rng() * NOMBRES.length)], apodoId: 'camarero',
      cara: Math.floor(rng() * 4294967296),
      rasgo: { fuenteIdx: 3, pct: RASGO_PCT.comun }, contra: null };
  }
  // id → ficha completa, o null si el id no deriva a nada legítimo.
  function fichaDe(id) {
    const mMig = /^mig-(\d{1,2})$/.exec(id || '');
    if (mMig) { const i = Number(mMig[1]); return i < E.N_BARES ? migradoDe(i) : null; }
    const m = /^e-(\d{4}-\d{2}-\d{2})-([0-4])$/.exec(id || '');
    return m ? candidatoDe(m[1], Number(m[2])) : null;
  }

  const bolsaDelDia = (fecha = fechaUTC(), { conLegendario = false } = {}) => {
    const n = conLegendario ? CANDIDATOS_DIA + 1 : CANDIDATOS_DIA;
    return Array.from({ length: n }, (_, i) => candidatoDe(fecha, i));
  };

  /* ---------- coste, huecos, nivel, multiplicadores ---------- */
  // `descuento` = gancho desacoplado para talentos futuros (ver diseño §7).
  const costeFichaje = (cand, tierMax, { descuento = 1 } = {}) =>
    Math.round(COSTE_BASE[cand.rareza] * (1 + 0.5 * Math.max(0, tierMax)) * descuento);
  // Huecos del bar: 1 + nivel de auto-camarero (fuente idx 6), máximo 3.
  const huecosDeBar = (barState) => barState?.ab ? Math.min(3, 1 + (Number(barState?.n?.[6]) || 0)) : 0;
  const huecosTotales = (bares) => { let s = BANQUILLO;
    for (let i = 0; i < E.N_BARES; i++) s += huecosDeBar(Array.isArray(bares) ? bares[i] : null); return s; };
  const nivelDe = (emp, ahora = Date.now()) =>
    Math.min(NIVEL_MAX, 1 + Math.floor(Math.max(0, ahora - (Number(emp?.fichadoEn) || ahora)) / (DIAS_POR_NIVEL * 86400000)));

  /* Matriz de multiplicadores por bar y fuente a partir de la plantilla serializada.
     La consumen el juego Y las cotas anti-cheat (economia.js la acepta como parámetro):
     una sola fórmula, cero duplicación. Ignora en silencio ids que no derivan. */
  function multiplicadoresDe(plantilla, ahora = Date.now()) {
    const m = {};
    for (const emp of Array.isArray(plantilla) ? plantilla : []) {
      const bar = emp?.asignadoA;
      if (!(Number.isInteger(bar) && bar >= 0 && bar < E.N_BARES)) continue;
      const f = fichaDe(emp.id); if (!f) continue;
      const pct = f.rasgo.pct + (nivelDe(emp, ahora) - 1) * PCT_POR_NIVEL;
      m[bar] = m[bar] || {};
      m[bar][f.rasgo.fuenteIdx] = (m[bar][f.rasgo.fuenteIdx] || 1) * (1 + pct / 100);
      if (f.contra) m[bar][f.contra.fuenteIdx] = (m[bar][f.contra.fuenteIdx] || 1) * (1 - f.contra.pct / 100);
    }
    return m;
  }

  /* ---------- migración (canónica: la ejecutan IGUAL cliente y servidor) ----------
     Partida sin plantilla: cada bar abierto con camarero (idx 3) ≥ 1 ficha gratis a su
     "camarero de toda la vida", asignado a ese bar. Producción estrictamente ≥ (mult ≥ 1). */
  function migrarPlantilla(state, ahora = Date.now()) {
    if (!state || typeof state !== 'object') return state;
    if (Array.isArray(state.plantilla)) return state;             // ya migrada / ya tiene
    state.plantilla = [];
    state.exPlantilla = Array.isArray(state.exPlantilla) ? state.exPlantilla : [];
    (Array.isArray(state.bares) ? state.bares : []).forEach((b, i) => {
      if (i < E.N_BARES && b?.ab && (Number(b?.n?.[3]) || 0) >= 1)
        state.plantilla.push({ id: `mig-${i}`, fichadoEn: ahora, asignadoA: i, asignadoTs: ahora });
    });
    return state;
  }

  /* ---------- saneado server-side de la plantilla entrante (filosofía del pase) ----------
     La EXISTENCIA la fija el servidor (`autorizados` = ids de su copia guardada): del cliente
     solo se acepta la ASIGNACIÓN de ids ya autorizados. Los inventados se descartan. */
  function sanearPlantilla(entrante, autorizados) {
    const porId = new Map();
    for (const emp of Array.isArray(entrante) ? entrante : []) {
      if (emp && autorizados.has(emp.id) && !porId.has(emp.id)) porId.set(emp.id, emp);
    }
    return porId;
  }

  raiz.Personal = { fechaUTC, RAREZAS, RASGO_PCT, PROB_CONTRA, CONTRA_PCT,
    NIVEL_MAX, DIAS_POR_NIVEL, PCT_POR_NIVEL, CANDIDATOS_DIA, SLOT_LEGENDARIO, BANQUILLO,
    candidatoDe, migradoDe, fichaDe, bolsaDelDia, costeFichaje,
    huecosDeBar, huecosTotales, nivelDe, multiplicadoresDe, migrarPlantilla, sanearPlantilla };
})(typeof window !== 'undefined' ? window : globalThis);
