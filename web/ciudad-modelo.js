/* ============================================================================
   CIUDAD-MODELO — modelo de datos del mapa (LÓGICA PURA, sin DOM ni canvas)
   ============================================================================
   Ver ARQUITECTURA-CIUDAD.md §1-2. Este módulo corre en dos entornos:
   - Navegador: cargado con <script src="ciudad-modelo.js"> → global `CiudadModelo`.
   - Node (tests): `import '../web/ciudad-modelo.js'` → `globalThis.CiudadModelo`.
   Por eso: sin `window`, sin DOM, sin dependencias. Solo datos y funciones puras.

   El mapa vive en `state.mapa` y separa:
   - terreno: strings (1 char = 1 tile): '.'=césped 'a'=asfalto 'c'=acera 'p'=plaza
   - bares[i] = {x,y,puerta}: SOLO colocación; el índice i es la identidad (economía intacta)
   - deco: entidades decorativas {t,x,y,v}
   La colisión NO se serializa: se deriva aquí (una sola fuente de verdad). */
(function (raiz) {
  'use strict';

  const ANCHO = 63, ALTO = 48;
  const TAM_BAR = { w: 5, h: 4 };
  const N_BARES = 20;
  const TERRENOS = new Set(['.', 'a', 'c', 'p']);
  /* Huella y colisión de cada tipo decorativo. La maceta no bloquea (decorado pisable). */
  const DECO_TIPOS = {
    casa:   { w: 5, h: 4, bloquea: true, variantes: 4 },
    arbol:  { w: 1, h: 1, bloquea: true },
    farola: { w: 1, h: 1, bloquea: true },
    banco:  { w: 1, h: 1, bloquea: true },
    maceta: { w: 1, h: 1, bloquea: false },
  };

  const huellaDe = (e) => e.t ? DECO_TIPOS[e.t] : TAM_BAR; // entidad deco o bar
  const dentro = (x, y) => x >= 0 && y >= 0 && x < ANCHO && y < ALTO;

  /* ---------- mapa por defecto ----------
     Reproduce la ciudad actual: 6×5 parcelas de 7×6 tiles separadas por calles de 3,
     20 bares en orden raster (barato arriba-izq junto al spawn → élite abajo-der),
     8 casas + 2 plazas intercaladas, farolas en los cruces, anillo de árboles de borde. */
  const COLS_MANZANAS = 6, FILAS_MANZANAS = 5, PARCELA_W = 7, PARCELA_H = 6, CALLE_W = 3, MX = 2, MY = 2;
  const PARCELAS_ESPECIALES = { 2: 'casa', 5: 'casa', 8: 'plaza', 11: 'casa', 14: 'casa',
    16: 'casa', 19: 'casa', 21: 'plaza', 23: 'casa', 25: 'casa' };

  function crearMapaPorDefecto() {
    const terreno = Array.from({ length: ALTO }, () => Array(ANCHO).fill('.'));
    const deco = [], bares = [];

    // calles (bandas completas entre parcelas)
    for (let r = 0; r < FILAS_MANZANAS - 1; r++) { const y0 = MY + r * (PARCELA_H + CALLE_W) + PARCELA_H;
      for (let y = y0; y < y0 + CALLE_W; y++) for (let x = 1; x < ANCHO - 1; x++) terreno[y][x] = 'a'; }
    for (let c = 0; c < COLS_MANZANAS - 1; c++) { const x0 = MX + c * (PARCELA_W + CALLE_W) + PARCELA_W;
      for (let x = x0; x < x0 + CALLE_W; x++) for (let y = 1; y < ALTO - 1; y++) terreno[y][x] = 'a'; }
    // farolas en el centro de cada cruce
    for (let r = 0; r < FILAS_MANZANAS - 1; r++) for (let c = 0; c < COLS_MANZANAS - 1; c++)
      deco.push({ t: 'farola', x: MX + c * (PARCELA_W + CALLE_W) + PARCELA_W + 1, y: MY + r * (PARCELA_H + CALLE_W) + PARCELA_H + 1 });
    // anillo de árboles de borde (bloquean la salida del mapa y visten el límite)
    for (let x = 0; x < ANCHO; x++) { deco.push({ t: 'arbol', x, y: 0 }); deco.push({ t: 'arbol', x, y: ALTO - 1 }); }
    for (let y = 1; y < ALTO - 1; y++) { deco.push({ t: 'arbol', x: 0, y }); deco.push({ t: 'arbol', x: ANCHO - 1, y }); }

    let siguienteBar = 0, casas = 0;
    for (let idx = 0; idx < COLS_MANZANAS * FILAS_MANZANAS; idx++) {
      const r = Math.floor(idx / COLS_MANZANAS), c = idx % COLS_MANZANAS;
      const x = MX + c * (PARCELA_W + CALLE_W) + 1, y = MY + r * (PARCELA_H + CALLE_W) + 1;
      const tipo = PARCELAS_ESPECIALES[idx];
      if (tipo === 'plaza') {
        for (let yy = y; yy < y + TAM_BAR.h; yy++) for (let xx = x; xx < x + TAM_BAR.w; xx++) terreno[yy][xx] = 'p';
        deco.push({ t: 'banco', x: x + 1, y: y + TAM_BAR.h - 1 }, { t: 'banco', x: x + TAM_BAR.w - 2, y: y + TAM_BAR.h - 1 });
        deco.push({ t: 'maceta', x, y }, { t: 'maceta', x: x + TAM_BAR.w - 1, y });
        continue;
      }
      if (tipo === 'casa') { deco.push({ t: 'casa', x, y, v: (casas++) % DECO_TIPOS.casa.variantes }); }
      else if (siguienteBar < N_BARES) bares.push({ x, y, puerta: 2 }), siguienteBar++;
      // acera: anillo alrededor de la huella del edificio (bar o casa)
      if (tipo !== 'plaza') for (let yy = y - 1; yy <= y + TAM_BAR.h; yy++) for (let xx = x - 1; xx <= x + TAM_BAR.w; xx++)
        if (dentro(xx, yy) && terreno[yy][xx] === '.' && (yy < y || yy >= y + TAM_BAR.h || xx < x || xx >= x + TAM_BAR.w))
          terreno[yy][xx] = 'c';
    }
    return { v: 1, ancho: ANCHO, alto: ALTO, terreno: terreno.map(f => f.join('')), bares, deco };
  }

  /* ---------- validación estructural ---------- */
  function validarMapa(mapa) {
    const errores = [];
    if (!mapa || typeof mapa !== 'object') return { ok: false, errores: ['mapa ausente'] };
    if (mapa.v !== 1) errores.push('versión de mapa desconocida');
    if (mapa.ancho !== ANCHO || mapa.alto !== ALTO) errores.push('dimensiones inválidas');
    if (!Array.isArray(mapa.terreno) || mapa.terreno.length !== ALTO ||
        mapa.terreno.some(f => typeof f !== 'string' || f.length !== ANCHO || [...f].some(ch => !TERRENOS.has(ch))))
      errores.push('terreno malformado');
    if (!Array.isArray(mapa.bares) || mapa.bares.length !== N_BARES) errores.push(`hacen falta exactamente ${N_BARES} bares`);
    if (!Array.isArray(mapa.deco)) errores.push('deco malformado');
    if (errores.length) return { ok: false, errores };

    // huellas dentro del mapa + puertas válidas
    mapa.bares.forEach((b, i) => {
      if (!dentro(b.x, b.y) || !dentro(b.x + TAM_BAR.w - 1, b.y + TAM_BAR.h)) errores.push(`bar ${i}: fuera del mapa`);
      if (!(b.puerta >= 0 && b.puerta < TAM_BAR.w)) errores.push(`bar ${i}: puerta inválida`);
    });
    mapa.deco.forEach((e, i) => {
      const h = DECO_TIPOS[e.t];
      if (!h) { errores.push(`deco ${i}: tipo desconocido '${e.t}'`); return; }
      if (!dentro(e.x, e.y) || !dentro(e.x + h.w - 1, e.y + h.h - 1)) errores.push(`deco ${i} (${e.t}): fuera del mapa`);
    });
    if (errores.length) return { ok: false, errores };

    // solapes entre huellas que ocupan sitio (bares, casas y props que bloquean)
    const ocupado = new Set();
    const marca = (e, nombre) => { const h = huellaDe(e);
      for (let yy = e.y; yy < e.y + h.h; yy++) for (let xx = e.x; xx < e.x + h.w; xx++) {
        const k = yy * ANCHO + xx;
        if (ocupado.has(k)) { errores.push(`solape en (${xx},${yy}) con ${nombre}`); return; }
        ocupado.add(k);
      } };
    mapa.bares.forEach((b, i) => marca(b, `bar ${i}`));
    mapa.deco.forEach((e, i) => { if (DECO_TIPOS[e.t].bloquea) marca(e, `deco ${i} (${e.t})`); });
    return { ok: errores.length === 0, errores };
  }

  /* ---------- colisión derivada ----------
     Devuelve {bloqueado(x,y), puertaEn(x,y)→índice de bar | -1}. La casilla de puerta es la
     de DELANTE del bar (una fila bajo su huella): pisarla = entrar al bar. */
  function calcularColision(mapa) {
    const b = new Uint8Array(ANCHO * ALTO);
    const puertas = new Map();
    for (const e of mapa.deco) { const h = DECO_TIPOS[e.t]; if (!h.bloquea) continue;
      for (let yy = e.y; yy < e.y + h.h; yy++) for (let xx = e.x; xx < e.x + h.w; xx++) if (dentro(xx, yy)) b[yy * ANCHO + xx] = 1; }
    mapa.bares.forEach((bar, i) => {
      for (let yy = bar.y; yy < bar.y + TAM_BAR.h; yy++) for (let xx = bar.x; xx < bar.x + TAM_BAR.w; xx++)
        if (dentro(xx, yy)) b[yy * ANCHO + xx] = 1;
      const px = bar.x + bar.puerta, py = bar.y + TAM_BAR.h;
      if (dentro(px, py)) puertas.set(py * ANCHO + px, i);
    });
    return {
      bloqueado: (x, y) => !dentro(x, y) || b[y * ANCHO + x] === 1,
      puertaEn: (x, y) => (dentro(x, y) && puertas.has(y * ANCHO + x)) ? puertas.get(y * ANCHO + x) : -1,
    };
  }

  /* Punto de aparición: delante de la puerta del bar 0 (una casilla más abajo si está libre;
     si no, la propia casilla de puerta). */
  function spawnDe(mapa) {
    const b = mapa.bares[0], col = calcularColision(mapa);
    const px = b.x + b.puerta, py = b.y + TAM_BAR.h;
    return (dentro(px, py + 1) && !col.bloqueado(px, py + 1)) ? { x: px, y: py + 1 } : { x: px, y: py };
  }

  /* ---------- transitabilidad (BFS, mismas reglas que el movimiento) ----------
     TODAS las puertas (también de bares cerrados: se abren después) deben ser alcanzables a
     pie desde el spawn. Devuelve los índices de bar inaccesibles ([] si todo bien). */
  function transitabilidad(mapa) {
    const col = calcularColision(mapa);
    const inicio = spawnDe(mapa);
    if (col.bloqueado(inicio.x, inicio.y)) return { ok: false, inaccesibles: mapa.bares.map((_, i) => i) };
    const visto = new Uint8Array(ANCHO * ALTO);
    visto[inicio.y * ANCHO + inicio.x] = 1;
    const cola = [inicio];
    while (cola.length) { const { x, y } = cola.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!dentro(nx, ny) || col.bloqueado(nx, ny) || visto[ny * ANCHO + nx]) continue;
        visto[ny * ANCHO + nx] = 1; cola.push({ x: nx, y: ny });
      } }
    const inaccesibles = [];
    mapa.bares.forEach((b, i) => {
      const px = b.x + b.puerta, py = b.y + TAM_BAR.h;
      if (!dentro(px, py) || !visto[py * ANCHO + px]) inaccesibles.push(i);
    });
    return { ok: inaccesibles.length === 0, inaccesibles };
  }

  raiz.CiudadModelo = {
    ANCHO, ALTO, TAM_BAR, N_BARES, DECO_TIPOS, TERRENOS,
    crearMapaPorDefecto, validarMapa, calcularColision, spawnDe, transitabilidad,
  };
})(typeof window !== 'undefined' ? window : globalThis);
