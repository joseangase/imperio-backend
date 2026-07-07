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
    // Talentos SANEADOS del propio state (el saneo impide inflar el techo con nodos inventados;
    // un build legítimo de IMPERIO/GRIFO no genera falsos positivos). autoMult multiplica el
    // pasivo entero: cota generosa a propósito (el auto es solo una parte).
    const efT = efectosTalentos(sanearTalentos(state?.talentos, estrellas));
    const mult = multPasivo(estrellas) * MULT_BOOST_MAX * Math.max(1, multEvento || 1);
    return (ingresoPasivoTotalPorSeg(state?.bares, multsPersonal) * efT.pasivoMult * efT.autoMult * factorRecetarioCota(state?.recetario)
          + porClicTotalDeAbiertos(state?.bares, multsPersonal) * MAX_CLICS_POR_SEG * efT.clicMult) * mult;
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
    const efT = efectosTalentos(sanearTalentos(state?.talentos, estrellas)); // talentos saneados (ver techo)
    const pasivo = ingresoPasivoTotalPorSeg(state?.bares, multsPersonal) * efT.pasivoMult * efT.autoMult * factorRecetarioCota(state?.recetario);
    const clic = porClicTotalDeAbiertos(state?.bares, multsPersonal) * MAX_CLICS_POR_SEG * efT.clicMult;
    const activo = Math.min(dt, SESION_MAX_SEG);
    const pasivoSeg = Math.min(dt, SESION_MAX_SEG + TOPE_OFFLINE_SEG + efT.topeOfflineExtraSeg);
    // FACTOR_PUNTA_COTA cubre horas punta (×2 por rachas) y el flujo máximo de pedidos en el
    // tramo ACTIVO (offline no hay puntas). Ver test explícito de no-falsos-positivos.
    const offlineSeg = Math.max(0, pasivoSeg - activo);
    return pasivo * (activo * FACTOR_PUNTA_COTA + offlineSeg) * base * MULT_BOOST_MAX
         + clic * activo * base * MULT_BOOST_MAX * FACTOR_PUNTA_COTA;
  }


  /* ---------- TALENTOS (árbol de prestigio — ARQUITECTURA-TALENTOS.md) ----------
     La Solera (×1+0.05·estrella, multPasivo) SIGUE INTACTA como base intrínseca; cada
     estrella es ADEMÁS un punto de talento. Ramas LINEALES (cada nodo exige el anterior).
     Efectos como DATOS; los agrega efectosTalentos() y los consumen el juego y las cotas.
     Los talentos JAMÁS se compran con gemas/dinero real: solo estrellas. */
  const TALENTOS = {
    grifo: [
      { id: 'g1', coste: 1, efecto: { clicMult: 1.25 } },
      { id: 'g2', coste: 1, efecto: { clicMult: 1.25 } },
      { id: 'g3', coste: 2, efecto: { clicMult: 1.25 } },
      { id: 'g4', coste: 2, efecto: { clicMult: 1.5 } },
      { id: 'g5', coste: 3, efecto: { boostExtraMs: 10 * 60000 } }, // dentro de MULT_BOOST_MAX: cota intacta
      { id: 'g6', coste: 3, efecto: { clicMult: 1.5 } },
      { id: 'g7', coste: 5, efecto: { clicMult: 2 } },              // capstone: ×2 por clic
    ],
    imperio: [
      { id: 'i1', coste: 1, efecto: { pasivoMult: 1.10 } },
      { id: 'i2', coste: 1, efecto: { topeOfflineExtraSeg: 2 * 3600 } },
      { id: 'i3', coste: 2, efecto: { pasivoMult: 1.10 } },
      { id: 'i4', coste: 2, efecto: { autoMult: 1.25 } },
      { id: 'i5', coste: 3, efecto: { topeOfflineExtraSeg: 4 * 3600 } },
      { id: 'i6', coste: 3, efecto: { pasivoMult: 1.15 } },
      { id: 'i7', coste: 5, efecto: { pasivoMult: 1.25, topeOfflineExtraSeg: 6 * 3600 } }, // capstone
    ],
    barrio: [
      { id: 'b1', coste: 1, efecto: { descMejoras: 0.95 } },
      { id: 'b2', coste: 1, efecto: { descTraspasos: 0.90 } },
      { id: 'b3', coste: 2, efecto: { descMejoras: 0.95 } },
      { id: 'b4', coste: 2, efecto: { gemasIntervaloMult: 0.8 } },  // gemas pasivas +25% más rápido (cosmético)
      { id: 'b5', coste: 3, efecto: { descTraspasos: 0.85 } },
      { id: 'b6', coste: 3, efecto: { descMejoras: 0.90 } },
      { id: 'b7', coste: 5, efecto: { descTraspasos: 0.75, descFichajes: 0.75 } }, // capstone: conecta PERSONAL
    ],
  };
  const EFECTOS_NEUTROS = { clicMult: 1, pasivoMult: 1, autoMult: 1, descMejoras: 1, descTraspasos: 1,
    gemasIntervaloMult: 1, descFichajes: 1, topeOfflineExtraSeg: 0, boostExtraMs: 0 };

  /* Sanea un state.talentos: por rama, toma el PREFIJO comprado en orden; corta cuando el
     coste acumulado supera las estrellas disponibles. El cliente no puede inventarse nada. */
  function sanearTalentos(talentos, estrellasDisponibles) {
    const gastadosIn = new Set(Array.isArray(talentos?.gastados) ? talentos.gastados : []);
    const out = []; let presupuesto = Math.max(0, Math.floor(estrellasDisponibles || 0));
    for (const rama of Object.values(TALENTOS)) {
      for (const nodo of rama) {
        if (!gastadosIn.has(nodo.id)) break;              // lineal: sin el anterior no hay siguiente
        if (nodo.coste > presupuesto) break;
        presupuesto -= nodo.coste; out.push(nodo.id);
      }
    }
    return { gen: Math.max(0, Math.floor(Number(talentos?.gen) || 0)), gastados: out };
  }
  const puntosGastados = (talentos) => {
    const ids = new Set(Array.isArray(talentos?.gastados) ? talentos.gastados : []);
    let s = 0; for (const rama of Object.values(TALENTOS)) for (const n of rama) if (ids.has(n.id)) s += n.coste;
    return s; };

  /* Agrega los efectos de los nodos comprados (SANEA antes quien no confíe en la entrada). */
  function efectosTalentos(talentos) {
    const ids = new Set(Array.isArray(talentos?.gastados) ? talentos.gastados : []);
    const ef = { ...EFECTOS_NEUTROS };
    for (const rama of Object.values(TALENTOS)) for (const n of rama) {
      if (!ids.has(n.id)) continue;
      for (const [k, v] of Object.entries(n.efecto))
        ef[k] = (k === 'topeOfflineExtraSeg' || k === 'boostExtraMs') ? ef[k] + v : ef[k] * v;
    }
    return ef;
  }


  /* ---------- HORAS PUNTA y PEDIDOS (ARQUITECTURA-HORAS-PUNTA.md) ----------
     Deterministas por slot UTC de 360 s: el cliente las pinta y el servidor las RE-DERIVA
     para verificar reclamos. Bonus de presencia puro: con la app cerrada no existen. */
  const PUNTA_SLOT_SEG = 360, PUNTA_MULT = 2;
  // La cota refinada multiplica el tramo ACTIVO por esto: domina el mejor caso legítimo
  // (×2 con duty máx 120/360 sobre TODO el ingreso ≈ ×1.33, + pedidos ≈ +8% → ≤ ×1.42).
  const FACTOR_PUNTA_COTA = 1.5;
  function hashSemillaEco(str) { let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function mulberry32Eco(seed) { let a = seed; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const slotDe = (msEpoch) => Math.floor(msEpoch / 1000 / PUNTA_SLOT_SEG);

  /* La hora punta del slot para ESTE state (elige entre sus bares abiertos). `largas` = efecto
     de evento puntas_largas (duración máxima). Consume el RNG en orden FIJO para que el
     determinismo no dependa de las opciones. Devuelve null sin bares abiertos. */
  function puntaDelSlot(slot, bares, { largas = false } = {}) {
    const rng = mulberry32Eco(hashSemillaEco('punta:' + slot));
    const durRnd = rng(), offRnd = rng(), barRnd = rng(), pedidoRnd = rng(), tipoRnd = rng();
    const abiertos = [];
    const arr = Array.isArray(bares) ? bares : [];
    for (let i = 0; i < N_BARES; i++) if (arr[i]?.ab) abiertos.push(i);
    if (!abiertos.length) return null;
    const dur = largas ? 120 : 60 + Math.floor(durRnd * 61);            // 60–120 s
    const offset = Math.floor(offRnd * (PUNTA_SLOT_SEG - dur));         // jamás solapa slots
    const inicioSeg = slot * PUNTA_SLOT_SEG + offset;
    const barIdx = abiertos[Math.floor(barRnd * abiertos.length)];
    const pedido = pedidoRnd < 0.5 ? { tipo: tipoRnd < 0.5 ? 'sirve' : 'gana' } : null;
    return { slot, barIdx, inicioSeg, finSeg: inicioSeg + dur, mult: PUNTA_MULT, pedido };
  }
  const puntaActivaEn = (msEpoch, bares, opts) => {
    const p = puntaDelSlot(slotDe(msEpoch), bares, opts);
    const seg = msEpoch / 1000;
    return p && seg >= p.inicioSeg && seg < p.finSeg ? p : null;
  };
  // Objetivo del pedido (para la UI; el reclamo no verifica clics: recompensa fija acotada).
  function objetivoPedido(pedido, state, barIdx) {
    let tierMax = 0; const arr = Array.isArray(state?.bares) ? state.bares : [];
    for (let i = 0; i < N_BARES; i++) if (arr[i]?.ab) tierMax = i + 1;
    if (pedido?.tipo === 'sirve') return { tipo: 'sirve', objetivo: 10 + tierMax };
    return { tipo: 'gana', objetivo: Math.max(30, Math.round(25 * pasivoBarPorSeg(barIdx, arr[barIdx]))) };
  }
  // Recompensa FIJA y acotada (la escribe el SERVIDOR en el claim): 30 s de ritmo + 1 gema.
  const recompensaPedido = (state) =>
    ({ euros: Math.max(50, Math.round(30 * ingresoPasivoTotalPorSeg(state?.bares))), gemas: 1 });


  /* ---------- RECETARIO (ARQUITECTURA-RECETARIO.md) ----------
     40 recetas (2/bar) que se DESCUBREN jugando (jamás dinero real). Condiciones verificables
     contra el guardado del servidor. Bonus micro: +2% pasivo al bar temático; colección
     completa: +3% global. Techo total ×1.137 < RECETARIO_MULT_MAX (contrato-test). */
  const RECETARIO_MULT_MAX = 1.15, RECETA_BONUS_BAR = 1.02, COLECCION_BONUS = 1.03;
  const NOMBRES_RECETAS_A = ['Caña al Vuelo','Vermut de Grifo','Tinto Bravo','Sol y Sombra','Piscina del Puerto',
    'Rebujito Eterno','Carajillo del Alba','Txakoli Salto','Clara de Verano','Caracol Picón',
    'Vermú de la Esquina','Callejón Oscuro','Esquinazo Doble','Cortado Central','Rubia de Barril',
    'Patio Andaluz','Terraza al Sol','Lola Flambé','Mesón Reserva','Cantina Imperial'];
  const NOMBRES_RECETAS_B = ['Tapa del Abuelo','Bravas Secretas','Tasca Trufada','Barra Libre Real','Chiringuito Ahumado',
    'Bodega Sumergida','Manolo Especial','Txoko Picante','Taberna Dorada','Caracoles a la Brasa',
    'Vermutería Fina','Farol del Callejón','Esquina Redonda','Central de Medianoche','Cervecera Antigua',
    'Patio de Estrellas','Terraza Privada','Casa Lola de Gala','Mesón del Peregrino','Cantina del Alcalde'];
  const NOMBRES_RECETAS_A_EN = NOMBRES_RECETAS_A, NOMBRES_RECETAS_B_EN = NOMBRES_RECETAS_B; // nombres propios: no se traducen (regla del proyecto)
  const RECETAS = [];
  for (let i = 0; i < N_BARES; i++) {
    RECETAS.push({ id: `r${i}a`, bar: i, nombre: NOMBRES_RECETAS_A[i],
      cond: i === 0 ? { tipo: 'nivel', bar: 0, fuente: 1, n: 3 } : { tipo: 'abierto', bar: i } });
    const variante = i % 5;
    const cond = i === 19 ? { tipo: 'evento' }
      : variante === 0 ? { tipo: 'nivel', bar: i, fuente: (i % 6) + 1, n: 8 }
      : variante === 1 ? { tipo: 'pedidos', n: 2 + Math.floor(i / 4) }
      : variante === 2 ? { tipo: 'racha', n: 3 + (i % 3) * 2 }
      : variante === 3 ? { tipo: 'estrellas', n: 2 + Math.floor(i / 3) }
      : { tipo: 'empleados', n: 1 + Math.floor(i / 8) };
    RECETAS.push({ id: `r${i}b`, bar: i, nombre: NOMBRES_RECETAS_B[i], cond });
  }
  const COLECCIONES = [
    { id: 'barrio', bares: [0, 1, 2, 3, 4, 5, 6] },
    { id: 'centro', bares: [7, 8, 9, 10, 11, 12, 13] },
    { id: 'elite',  bares: [14, 15, 16, 17, 18, 19] },
  ];
  const recetasDeColeccion = (col) => RECETAS.filter(r => col.bares.includes(r.bar));
  const coleccionCompleta = (col, descubiertas) => {
    const d = new Set(descubiertas || []); return recetasDeColeccion(col).every(r => d.has(r.id)); };

  /* Condición verificable contra el state GUARDADO (la usan cliente para avisar y servidor
     para validar). `regalosEvento` = ids regalados por un efecto regalo_receta activo. */
  function condicionRecetaCumplida(receta, state, { regalosEvento = [] } = {}) {
    const c = receta.cond, bares = Array.isArray(state?.bares) ? state.bares : [];
    switch (c.tipo) {
      case 'abierto': return !!bares[c.bar]?.ab;
      case 'nivel': return (Number(bares[c.bar]?.n?.[c.fuente]) || 0) >= c.n;
      case 'racha': return (Number(state?.racha) || 0) >= c.n;
      case 'estrellas': return (Number(state?.estrellas) || 0) >= c.n;
      case 'empleados': return (Array.isArray(state?.plantilla) ? state.plantilla.length : 0) >= c.n;
      case 'pedidos': return (Number(state?.pedidos?.total) || 0) >= c.n;
      case 'evento': return regalosEvento.includes(receta.id);
      default: return false;
    }
  }
  /* Efectos agregados del recetario (server-owned, ya saneado): por bar y global. */
  function efectosRecetario(recetario) {
    const d = new Set(Array.isArray(recetario?.descubiertas) ? recetario.descubiertas : []);
    const porBar = {}; let global = 1;
    for (const r of RECETAS) if (d.has(r.id)) porBar[r.bar] = (porBar[r.bar] || 1) * RECETA_BONUS_BAR;
    for (const col of COLECCIONES) if (coleccionCompleta(col, [...d])) global *= COLECCION_BONUS;
    return { porBar, global };
  }
  // Factor máximo (para las cotas): global × el mejor bar. Siempre ≤ RECETARIO_MULT_MAX.
  const factorRecetarioCota = (recetario) => { const ef = efectosRecetario(recetario);
    return ef.global * Math.max(1, ...Object.values(ef.porBar)); };

  raiz.Economia = {
    G_UP, FUENTES, N_BARES, TRASPASO,
    MAX_CLICS_POR_SEG, MULT_BOOST_MAX, TOPE_OFFLINE_SEG, SESION_MAX_SEG,
    multPasivo, estrellasPorReforma, estrellasMaximasPlausibles,
    porClicBar, pasivoBarPorSeg, ingresoPasivoTotalPorSeg,
    techoIngresoPorSeg, acotarTotalGanado, progresoPlausible,
    TALENTOS, EFECTOS_NEUTROS, sanearTalentos, puntosGastados, efectosTalentos,
    RECETAS, COLECCIONES, RECETARIO_MULT_MAX, RECETA_BONUS_BAR, COLECCION_BONUS,
    recetasDeColeccion, coleccionCompleta, condicionRecetaCumplida, efectosRecetario, factorRecetarioCota,
    PUNTA_SLOT_SEG, PUNTA_MULT, FACTOR_PUNTA_COTA, slotDe, puntaDelSlot, puntaActivaEn,
    objetivoPedido, recompensaPedido,
  };
})(typeof window !== 'undefined' ? window : globalThis);
