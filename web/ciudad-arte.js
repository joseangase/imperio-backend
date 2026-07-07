/* ============================================================================
   CIUDAD-ARTE — proveedor de arte de la vista de ciudad (INTERCAMBIABLE)
   ============================================================================
   Interfaz (ver ARQUITECTURA-CIUDAD.md §4). El renderer del juego SOLO llama a
   estas funciones; para pasar mañana a un tileset/spritesheet (p. ej. CC0 de
   Kenney — decisión del dueño, ver HANDOFF-CIUDAD.md) se escribe OTRO objeto
   con este mismo contrato que haga drawImage(), delegando en ESTE proveedor de
   código como fallback si un asset falta. Nada del resto del juego cambia.

     ArteCiudad.dibujarTile(g, tipo, sx, sy, x, y, terrenoEn)
       tipo: 'cesped'|'asfalto'|'acera'|'plaza'; (x,y) tile; terrenoEn(dx,dy)→char vecino
     ArteCiudad.dibujarPasoCebra(g, sx, sy, altoPx)      franja vertical de paso de cebra
     ArteCiudad.dibujarEdificioBar(g, {sx,sy,w,h,color,abierto,puertaSx})
     ArteCiudad.dibujarCasa(g, {sx,sy,w,h,variante})     4 plantillas (variante 0..3)
     ArteCiudad.dibujarProp(g, tipo, sx, sy, variante)   'arbol'|'farola'|'banco'|'maceta'

   Todo en píxeles de mundo (TILE=32). Paleta: ESTETICA.md §2 (obligatoria).
   Depende solo de Efectos (oscurecer/mezclarColor). Sin estado, sin DOM.
   ============================================================================ */
(function (raiz) {
  'use strict';
  const T = 32;
  const E = raiz.Efectos;
  const P = {
    cesped: '#3f6b3a', cesped2: '#396235', asfalto: '#6f6a60', asfalto2: '#78736a',
    acera: '#9a948a', bordillo: '#7d7870', plaza: '#a49a86', plaza2: '#9c9280',
    arbol: '#2e7d32', arbolT: '#1f5a23', tronco: '#5a3a22', farola: '#2b2b2b',
    casa: ['#c9a97a', '#b08a5e', '#d9b98a'], tejado: ['#8b3a2f', '#7a4a2b'],
    crema: '#f2e9d8', linea: 'rgba(240,235,220,.55)', cristalDia: '#ffe9a8', cristalDia2: '#f5cf76',
  };
  // Bar cerrado: su color de identidad "apagado" hacia marrón cálido (nunca gris frío — ESTETICA.md).
  const apagar = (hex) => E.mezclarColor(hex, '#3a2f24', .6);
  // Ruido determinista por tile (mismo dibujo en cada reconstrucción de la caché).
  const rnd = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + (s || 0) * 974634) ^ 0x5bf03635;
    h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

  function sombraSuelo(g, cx, cy, rx, ry) {
    g.fillStyle = 'rgba(0,0,0,.20)'; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill(); }

  /* Ventana con marco + cristal en 2 tonos + reflejo. `calida` = luz encendida (bar abierto). */
  function ventana(g, x, y, w, h, calida, persiana) {
    g.fillStyle = '#241c14'; g.fillRect(x - 2, y - 2, w + 4, h + 4);               // marco
    g.fillStyle = calida ? P.cristalDia : '#3a3f4a'; g.fillRect(x, y, w, h);       // cristal base
    g.fillStyle = calida ? P.cristalDia2 : '#2e3340';                              // segundo tono (diagonal)
    g.beginPath(); g.moveTo(x, y + h); g.lineTo(x + w, y); g.lineTo(x + w, y + h); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 2, y + 2, 3, h - 8);     // reflejo
    if (persiana) { g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2;
      for (let ly = y + 2; ly < y + h; ly += 4) { g.beginPath(); g.moveTo(x, ly); g.lineTo(x + w, ly); g.stroke(); } } }

  /* ---------- suelo ---------- */
  function dibujarTile(g, tipo, sx, sy, x, y, terrenoEn) {
    const par = (x + y) % 2 === 0;
    if (tipo === 'asfalto') {
      g.fillStyle = par ? P.asfalto : P.asfalto2; g.fillRect(sx, sy, T, T);
      for (let i = 0; i < 3; i++) { const r = rnd(x, y, i);                        // ruido sutil
        g.fillStyle = r > .5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.06)';
        g.fillRect(sx + Math.floor(rnd(x, y, i + 7) * 28), sy + Math.floor(rnd(x, y, i + 13) * 28), 3, 3); }
      const a = (dx, dy) => terrenoEn(dx, dy) === 'a';
      const centroH = a(0, -1) && a(0, 1) && !(a(0, -2) && a(0, 2));               // fila central de una calle horizontal (3 de ancho)
      const centroV = a(-1, 0) && a(1, 0) && !(a(-2, 0) && a(2, 0));
      if (centroH && !centroV) { g.fillStyle = P.linea; g.fillRect(sx + 3, sy + 14, 12, 3); }   // carril discontinuo
      if (centroV && !centroH) { g.fillStyle = P.linea; g.fillRect(sx + 14, sy + 3, 3, 12); }
      return;
    }
    if (tipo === 'acera') {
      g.fillStyle = P.acera; g.fillRect(sx, sy, T, T);
      g.strokeStyle = 'rgba(0,0,0,.10)'; g.lineWidth = 1;                          // juntas de losa
      g.strokeRect(sx + .5, sy + .5, T - 1, T - 1);
      const borde = (dx, dy, px, py, w, h) => { if (terrenoEn(dx, dy) === 'a') { g.fillStyle = P.bordillo; g.fillRect(px, py, w, h); } };
      borde(0, 1, sx, sy + T - 3, T, 3); borde(0, -1, sx, sy, T, 3);               // bordillo hacia la calzada
      borde(1, 0, sx + T - 3, sy, 3, T); borde(-1, 0, sx, sy, 3, T);
      return;
    }
    if (tipo === 'plaza') {
      g.fillStyle = par ? P.plaza : P.plaza2; g.fillRect(sx, sy, T, T);
      if (rnd(x, y, 3) > .6) { g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(sx + 8, sy + 12, 4, 3); }
      return;
    }
    g.fillStyle = par ? P.cesped : P.cesped2; g.fillRect(sx, sy, T, T);            // césped
    if ((x * 7 + y * 13) % 5 === 0) { g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(sx + 6, sy + 8, 3, 3); }
    if (rnd(x, y, 21) > .8) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(sx + 20, sy + 22, 3, 2); }
  }

  /* Paso de cebra vertical (de la acera de un bar a cruzar su calle). */
  function dibujarPasoCebra(g, sx, sy, altoPx) {
    for (let fy = 4; fy < altoPx - 2; fy += 9) { g.fillStyle = P.linea; g.fillRect(sx + 3, sy + fy, T - 6, 5); } }

  /* ---------- edificios ---------- */
  /* Bar 5×4 tiles (160×128): volumen (sombra lateral + cornisa saliente con sombra), planta baja
     diferenciada con escaparate, dos plantas de ventanas, letrero con el color de identidad. */
  function dibujarEdificioBar(g, o) {
    const { sx, sy, w, h, abierto, puertaSx } = o;
    const base = abierto ? o.color : apagar(o.color);
    const lateral = E.oscurecer(base, .78), cornisa = E.oscurecer(base, .64);
    sombraSuelo(g, sx + w / 2 + 5, sy + h + 2, w / 2, 6);
    g.fillStyle = base; g.fillRect(sx, sy + 12, w, h - 12);                        // fachada
    g.fillStyle = lateral; g.fillRect(sx + w - 9, sy + 12, 9, h - 12);             // volumen lateral
    g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(sx, sy + 12, 3, h - 12);     // bisel de luz
    g.fillStyle = cornisa; g.fillRect(sx - 3, sy, w + 6, 12);                      // cornisa saliente
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(sx, sy + 12, w, 4);                // sombra bajo cornisa
    // planta baja diferenciada
    const pbY = sy + h - 36;
    g.fillStyle = E.oscurecer(base, .88); g.fillRect(sx, pbY, w, 36);
    g.fillStyle = 'rgba(0,0,0,.20)'; g.fillRect(sx, pbY, w, 3);
    // dos plantas de ventanas (encendidas si está abierto; con persiana si está cerrado)
    for (const vy of [sy + 22, sy + 52]) { ventana(g, sx + 14, vy, 18, 16, abierto, !abierto);
      ventana(g, sx + w - 32, vy, 18, 16, abierto, !abierto); }
    // escaparate de la planta baja (a la izquierda de la puerta si cabe, si no a la derecha)
    const escX = puertaSx - sx > 60 ? sx + 10 : sx + w - 54;
    ventana(g, escX, pbY + 8, 44, 20, abierto, !abierto);
    // puerta (hueco con retranqueo) + escalón
    g.fillStyle = '#2a1c12'; g.fillRect(puertaSx + 6, pbY + 6, T - 12, 30);
    g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(puertaSx + 6, pbY + 6, T - 12, 3);
    g.fillStyle = P.bordillo; g.fillRect(puertaSx + 4, sy + h - 3, T - 8, 3);
    // letrero con el color de identidad, colgado sobre la puerta
    g.fillStyle = E.oscurecer(o.color, .4); g.fillRect(puertaSx - 1, pbY - 8, T + 2, 3);
    g.fillStyle = o.color; g.fillRect(puertaSx + 2, pbY - 6, T - 4, 8);
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 1; g.strokeRect(puertaSx + 2.5, pbY - 5.5, T - 5, 7);
    if (!abierto) { g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2;             // persiana del hueco de puerta
      for (let k = pbY + 8; k < pbY + 34; k += 5) { g.beginPath(); g.moveTo(puertaSx + 6, k); g.lineTo(puertaSx + T - 6, k); g.stroke(); } }
  }

  /* Casa decorativa 5×4 tiles, 4 plantillas. Sin puerta funcional ni economía. */
  function dibujarCasa(g, o) {
    const { sx, sy, w, h } = o, v = o.variante % 4;
    const facha = P.casa[v % 3], tej = P.tejado[v % 2];
    const lateral = E.oscurecer(facha, .8);
    sombraSuelo(g, sx + w / 2 + 5, sy + h + 2, w / 2, 6);
    g.fillStyle = facha; g.fillRect(sx, sy + 12, w, h - 12);
    g.fillStyle = lateral; g.fillRect(sx + w - 8, sy + 12, 8, h - 12);
    g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(sx, sy + 12, 3, h - 12);
    g.fillStyle = tej; g.fillRect(sx - 3, sy, w + 6, 12);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(sx, sy + 12, w, 4);
    if (v === 0) {                                                                  // 2 ventanas con contraventanas + puerta
      for (const vx of [sx + 16, sx + w - 36]) { ventana(g, vx, sy + 30, 20, 18, false, false);
        g.fillStyle = E.oscurecer(tej, .8); g.fillRect(vx - 7, sy + 28, 5, 22); g.fillRect(vx + 22, sy + 28, 5, 22); }
      g.fillStyle = E.oscurecer(facha, .4); g.fillRect(sx + w / 2 - 8, sy + h - 26, 16, 26);
    } else if (v === 1) {                                                           // 3 ventanas pequeñas + parapeto
      g.fillStyle = E.oscurecer(tej, .75); g.fillRect(sx - 3, sy + 9, w + 6, 3);
      for (const vx of [sx + 12, sx + w / 2 - 7, sx + w - 26]) ventana(g, vx, sy + 34, 14, 14, false, false);
      g.fillStyle = E.oscurecer(facha, .4); g.fillRect(sx + w / 2 - 8, sy + h - 24, 16, 24);
    } else if (v === 2) {                                                           // dos alturas: 2 filas de ventanas
      for (const vy of [sy + 22, sy + 54]) for (const vx of [sx + 16, sx + w - 34]) ventana(g, vx, vy, 18, 15, false, false);
      g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(sx, sy + 46, w, 3);               // línea de forjado
      g.fillStyle = E.oscurecer(facha, .4); g.fillRect(sx + w - 58, sy + h - 24, 14, 24);
    } else {                                                                        // ventanal alto central + jardinera
      ventana(g, sx + w / 2 - 12, sy + 26, 24, 34, false, false);
      g.fillStyle = P.tejado[0]; g.fillRect(sx + w / 2 - 14, sy + 62, 28, 6);
      g.fillStyle = P.arbol; g.fillRect(sx + w / 2 - 12, sy + 58, 24, 5);
      g.fillStyle = E.oscurecer(facha, .4); g.fillRect(sx + 12, sy + h - 26, 16, 26);
    }
  }

  /* ---------- props 1×1 ---------- */
  function dibujarProp(g, tipo, sx, sy) {
    if (tipo === 'arbol') {
      sombraSuelo(g, sx + T / 2 + 3, sy + 27, 11, 4);
      g.fillStyle = P.tronco; g.fillRect(sx + T / 2 - 3, sy + 16, 6, 12);
      g.fillStyle = P.arbolT; g.beginPath(); g.arc(sx + T / 2, sy + 13, 13, 0, 7); g.fill();
      g.fillStyle = P.arbol; g.beginPath(); g.arc(sx + T / 2 - 2, sy + 11, 9, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(sx + T / 2 - 5, sy + 8, 3, 0, 7); g.fill();
    } else if (tipo === 'farola') {
      sombraSuelo(g, sx + T / 2 + 2, sy + 28, 7, 3);
      g.fillStyle = P.farola; g.fillRect(sx + T / 2 - 2, sy + 6, 4, 22);
      g.fillRect(sx + T / 2 - 5, sy + 5, 10, 3);                                    // brazo
      g.fillStyle = '#4a463f'; g.beginPath(); g.arc(sx + T / 2, sy + 6, 5, 0, 7); g.fill(); // cabeza (la luz la pone la noche)
    } else if (tipo === 'banco') {
      sombraSuelo(g, sx + T / 2 + 2, sy + 28, 13, 3);
      g.fillStyle = E.oscurecer(P.tronco, .8); g.fillRect(sx + 4, sy + 19, 3, 8); g.fillRect(sx + 25, sy + 19, 3, 8);
      g.fillStyle = P.tronco; g.fillRect(sx + 2, sy + 14, 28, 4); g.fillRect(sx + 2, sy + 9, 28, 3); // asiento + respaldo
      g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(sx + 2, sy + 14, 28, 1);
    } else if (tipo === 'maceta') {
      sombraSuelo(g, sx + T / 2 + 2, sy + 29, 9, 3);
      g.fillStyle = P.tejado[0]; g.beginPath(); g.moveTo(sx + 9, sy + 18); g.lineTo(sx + 23, sy + 18);
      g.lineTo(sx + 20, sy + 30); g.lineTo(sx + 12, sy + 30); g.closePath(); g.fill();
      g.fillStyle = E.oscurecer(P.tejado[0], .75); g.fillRect(sx + 8, sy + 16, 16, 3);
      g.fillStyle = P.arbolT; g.beginPath(); g.arc(sx + 16, sy + 13, 8, 0, 7); g.fill();
      g.fillStyle = P.arbol; g.beginPath(); g.arc(sx + 14, sy + 11, 6, 0, 7); g.fill();
    }
  }

  raiz.ArteCiudad = { dibujarTile, dibujarPasoCebra, dibujarEdificioBar, dibujarCasa, dibujarProp, apagar };
})(typeof window !== 'undefined' ? window : globalThis);
