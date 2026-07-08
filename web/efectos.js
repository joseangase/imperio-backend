/* ============================================================================
   EFECTOS — helpers de dibujo/animación REUTILIZABLES (sin lógica de juego)
   ============================================================================
   Los usa la vista de ciudad y los REUTILIZARÁ la fase de interiores de los 20
   bares. Nada aquí conoce el estado del juego: reciben contexto/coordenadas/
   tiempos y dibujan. Cargado como <script src="efectos.js"> → global `Efectos`.

   Catálogo:
   - pulso(t, periodoMs)            → oscilación suave 0..1 (balanceo, parpadeo)
   - oscurecer(hex, f) / mezclarColor(a, b, t) / hexConAlpha(hex, a)
   - resplandor(g, x, y, radio, colorHex, intensidad)  → halo radial (luces, neón)
   - crearFuenteHumo() / actualizarHumo(fuente, dt) / dibujarHumo(g, fuente, x, y)
   - dibujarPersona(g, x, y, skin, mirando, bob)       → jugador, peatones, clientes
   ============================================================================ */
(function (raiz) {
  'use strict';

  const pulso = (t, periodoMs) => (Math.sin((t / periodoMs) * Math.PI * 2) + 1) / 2;

  function oscurecer(hex, f) { const n = parseInt(hex.slice(1), 16);
    return `rgb(${Math.round(((n >> 16) & 255) * f)},${Math.round(((n >> 8) & 255) * f)},${Math.round((n & 255) * f)})`; }
  function mezclarColor(hexA, hexB, t) { const a = parseInt(hexA.slice(1), 16), b = parseInt(hexB.slice(1), 16);
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, az = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bz = b & 255;
    return `rgb(${Math.round(ar + (br - ar) * t)},${Math.round(ag + (bg - ag) * t)},${Math.round(az + (bz - az) * t)})`; }
  function hexConAlpha(hex, a) { const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }

  /* Halo radial (farolas de noche, ventanas encendidas, neón de interiores futuros). */
  function resplandor(g, x, y, radio, colorHex, intensidad) { if (intensidad <= 0) return;
    const grad = g.createRadialGradient(x, y, 0, x, y, radio);
    grad.addColorStop(0, hexConAlpha(colorHex, intensidad)); grad.addColorStop(1, hexConAlpha(colorHex, 0));
    g.fillStyle = grad; g.beginPath(); g.arc(x, y, radio, 0, Math.PI * 2); g.fill(); }

  /* Humo por partículas. Cada emisor lleva SU fuente (crearFuenteHumo) para que sus partículas
     vivan independientes; actualizar cada frame con dt y dibujar donde toque. */
  const crearFuenteHumo = () => ({ particulas: [], acumulador: Math.random() * 900 });
  function actualizarHumo(fuente, dt) { fuente.acumulador += dt;
    if (fuente.acumulador > 950) { fuente.acumulador = 0;
      fuente.particulas.push({ dx: (Math.random() - .5) * 4, edad: 0, vida: 2000 + Math.random() * 700 }); }
    if (fuente.particulas.length) { fuente.particulas.forEach(p => p.edad += dt);
      fuente.particulas = fuente.particulas.filter(p => p.edad < p.vida); } }
  function dibujarHumo(g, fuente, x, y) { fuente.particulas.forEach(p => {
    const t = p.edad / p.vida, alpha = (1 - t) * .3; if (alpha <= 0) return;
    g.fillStyle = `rgba(210,206,198,${alpha.toFixed(3)})`;
    g.beginPath(); g.arc(x + p.dx * (1 + t * 2), y - t * 24, 3 + t * 5, 0, Math.PI * 2); g.fill(); }); }

  /* Persona genérica (32px de celda): jugador, peatones decorativos y, mañana, clientes de bar.
     `skin` = {piel, camisa, pelo, delantal}; `mirando` = 'up'|'down'|'left'|'right'. */
  function dibujarPersona(g, jx, jy, skin, mirando, bob) { jy += bob || 0;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(jx + 16, jy + 29, 10, 4, 0, 0, 7); g.fill();
    g.fillStyle = '#2a2320'; g.fillRect(jx + 10, jy + 26, 4, 4); g.fillRect(jx + 18, jy + 26, 4, 4);
    g.fillStyle = skin.delantal; g.fillRect(jx + 8, jy + 16, 16, 12);
    g.fillStyle = skin.camisa; g.fillRect(jx + 8, jy + 13, 16, 5);
    const up = mirando === 'up'; g.fillStyle = up ? skin.pelo : skin.piel; g.fillRect(jx + 10, jy + 4, 12, 10);
    g.fillStyle = skin.pelo; g.fillRect(jx + 9, jy + 3, 14, 4);
    if (!up) { g.fillStyle = '#2a2320';
      const oj = { down: [[12, 10], [18, 10]], left: [[11, 10]], right: [[17, 10]] }[mirando] || [];
      for (const [ox, oy] of oj) g.fillRect(jx + ox, jy + oy, 3, 3); } }

  /* Retrato pixel COMPONIBLE por código (empleados — ARQUITECTURA-PERSONAL.md §1): todo sale
     de la `semilla` (entero del modelo Personal), sin imágenes externas. Combinaciones: 4 pieles
     × 6 colores × 3 formas de pelo × 4 accesorios × 6 camisas. `t` = lado en px (cuadrado). */
  const PIELES = ['#e6b58a', '#d9a06b', '#c98a56', '#8a5a3a'];
  const PELOS = ['#3a2a1c', '#1a1a1a', '#7a4a2b', '#b8860b', '#888888', '#a52a2a'];
  const CAMISAS = ['#f2e9d8', '#2f7ac0', '#6a8f2f', '#c0532f', '#8f2f7a', '#2f9a8f'];
  function dibujarRetrato(g, x, y, semilla, t = 32) {
    const n = semilla >>> 0, u = t / 32;                      // diseñado a 32px, escalable
    const piel = PIELES[n % 4], pelo = PELOS[(n >> 2) % 6], forma = (n >> 5) % 3;
    const acc = (n >> 7) % 4, camisa = CAMISAS[(n >> 9) % 6];
    g.fillStyle = '#241c14'; g.fillRect(x, y, t, t);                    // marco
    g.fillStyle = camisa; g.fillRect(x + 2 * u, y + 24 * u, 28 * u, 6 * u);   // hombros
    g.fillStyle = piel; g.fillRect(x + 9 * u, y + 6 * u, 14 * u, 16 * u);     // cara
    g.fillStyle = pelo;
    if (forma === 0) g.fillRect(x + 8 * u, y + 4 * u, 16 * u, 5 * u);         // flequillo
    else if (forma === 1) { g.fillRect(x + 8 * u, y + 4 * u, 16 * u, 4 * u);  // melena
      g.fillRect(x + 6 * u, y + 6 * u, 3 * u, 12 * u); g.fillRect(x + 23 * u, y + 6 * u, 3 * u, 12 * u); }
    else { g.fillRect(x + 10 * u, y + 3 * u, 12 * u, 3 * u); }                // rapado
    g.fillStyle = '#2a2320'; g.fillRect(x + 12 * u, y + 13 * u, 3 * u, 3 * u); g.fillRect(x + 18 * u, y + 13 * u, 3 * u, 3 * u);
    if (acc === 1) { g.strokeStyle = '#111'; g.lineWidth = u;                 // gafas
      g.strokeRect(x + 11 * u, y + 12 * u, 5 * u, 5 * u); g.strokeRect(x + 17 * u, y + 12 * u, 5 * u, 5 * u); }
    else if (acc === 2) { g.fillStyle = '#c0532f'; g.fillRect(x + 13 * u, y + 24 * u, 6 * u, 3 * u); } // pajarita
    else if (acc === 3) { g.fillStyle = '#4a3220'; g.fillRect(x + 7 * u, y + 2 * u, 18 * u, 4 * u);    // gorro
      g.fillRect(x + 5 * u, y + 5 * u, 22 * u, 2 * u); }
  }

  /* Icono de receta componible (RECETARIO): vaso × licor × adorno derivados de la semilla.
     `t` = lado en px. Sin imágenes externas; paleta cálida de ESTETICA.md. */
  const LICORES = ['#e8b84b', '#c0532f', '#5ad1e8', '#6a8f2f', '#8f2f7a', '#f2e9d8'];
  function dibujarReceta(g, x, y, semilla, t = 32) {
    const n = semilla >>> 0, u = t / 32;
    const vaso = n % 3, licor = LICORES[(n >> 2) % 6], adorno = (n >> 5) % 4;
    g.fillStyle = '#241c14'; g.fillRect(x, y, t, t);
    g.strokeStyle = '#d8d2c4'; g.lineWidth = 2 * u;
    if (vaso === 0) {            // copa
      g.beginPath(); g.moveTo(x + 8 * u, y + 8 * u); g.lineTo(x + 24 * u, y + 8 * u);
      g.lineTo(x + 16 * u, y + 18 * u); g.lineTo(x + 16 * u, y + 26 * u); g.stroke();
      g.fillStyle = licor; g.beginPath(); g.moveTo(x + 10 * u, y + 10 * u);
      g.lineTo(x + 22 * u, y + 10 * u); g.lineTo(x + 16 * u, y + 17 * u); g.closePath(); g.fill();
      g.strokeRect(x + 11 * u, y + 26 * u, 10 * u, 2 * u);
    } else if (vaso === 1) {     // tubo
      g.strokeRect(x + 11 * u, y + 7 * u, 10 * u, 20 * u);
      g.fillStyle = licor; g.fillRect(x + 12 * u, y + 13 * u, 8 * u, 13 * u);
    } else {                     // jarra
      g.strokeRect(x + 9 * u, y + 9 * u, 12 * u, 18 * u);
      g.strokeRect(x + 21 * u, y + 13 * u, 4 * u, 8 * u);
      g.fillStyle = licor; g.fillRect(x + 10 * u, y + 14 * u, 10 * u, 12 * u);
      g.fillStyle = '#f2e9d8'; g.fillRect(x + 10 * u, y + 10 * u, 10 * u, 4 * u); // espuma
    }
    if (adorno === 1) { g.fillStyle = '#ffd35a'; g.beginPath(); g.arc(x + 23 * u, y + 8 * u, 3.5 * u, 0, 7); g.fill(); } // limón
    else if (adorno === 2) { g.fillStyle = '#c0532f'; g.beginPath(); g.moveTo(x + 20 * u, y + 4 * u);                    // sombrilla
      g.lineTo(x + 28 * u, y + 8 * u); g.lineTo(x + 22 * u, y + 10 * u); g.closePath(); g.fill(); }
    else if (adorno === 3) { g.fillStyle = '#3f6b3a'; g.beginPath(); g.arc(x + 10 * u, y + 7 * u, 2.5 * u, 0, 7); g.fill(); } // oliva
  }

  raiz.Efectos = { pulso, oscurecer, mezclarColor, hexConAlpha, resplandor,
    crearFuenteHumo, actualizarHumo, dibujarHumo, dibujarPersona, dibujarRetrato, dibujarReceta };

  /* ============================================================================
     JUICE VISUAL (ver ARQUITECTURA-SONIDO.md §3): números flotantes, partículas y
     confeti, con TOPE global de piezas y cola que descarta las más viejas. Sin DOM:
     se dibuja sobre el mismo canvas del mundo. Coordenadas EN PANTALLA (no de mundo)
     para números/partículas de la UI; el confeti cae por toda la pantalla.
     ============================================================================ */
  const MAX_PIEZAS = raiz.navigator && /Mobi|Android/i.test(raiz.navigator.userAgent) ? 60 : 140;
  let piezas = [];  // {clase, x, y, vx, vy, edad, vida, ...}
  const enCola = (p) => { if (piezas.length >= MAX_PIEZAS) {
      // descarta la más vieja de la clase menos importante (confeti < particula < numero)
      const prio = { confeti: 0, particula: 1, numero: 2 };
      let idx = 0, peor = Infinity;
      for (let i = 0; i < piezas.length; i++) { const s = prio[piezas[i].clase] * 1e6 - piezas[i].edad;
        if (s < peor) { peor = s; idx = i; } }
      piezas.splice(idx, 1);
    } piezas.push(p); };

  const Juice = {
    numeroFlotante(x, y, texto, color = '#f2e9d8') {
      enCola({ clase: 'numero', x, y, vy: -0.04, edad: 0, vida: 750, texto, color }); },
    particulas(x, y, n = 8, color = '#e8b84b') {
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.random();
        enCola({ clase: 'particula', x, y, vx: Math.cos(a) * (0.05 + Math.random() * 0.08),
          vy: Math.sin(a) * (0.05 + Math.random() * 0.08) - 0.03, edad: 0, vida: 450 + Math.random() * 200, color }); } },
    confeti(n = 40) {
      const cols = ['#e8b84b', '#c0532f', '#5ad1e8', '#6a8f2f', '#f2e9d8', '#ffd35a'];
      const cap = Math.min(n, MAX_PIEZAS - 10);
      // coords normalizadas [0,1]; velocidades por MILISEGUNDO (frame-rate independiente): cae de
      // arriba (~0) hasta pasar el borde en ~1.7 s con deriva y giro suaves.
      for (let i = 0; i < cap; i++) enCola({ clase: 'confeti', x: Math.random(), y: -0.05 - Math.random() * 0.1,
        vx: (Math.random() - 0.5) * 0.00012, vy: 0.0007 + Math.random() * 0.0005, edad: 0, vida: 1500 + Math.random() * 600,
        color: cols[i % cols.length], giro: Math.random() * 6, vgiro: (Math.random() - 0.5) * 0.004 }); },
    hayConfeti() { return piezas.some(p => p.clase === 'confeti'); },
    actualizar(dt) {
      for (const p of piezas) { p.edad += dt;
        if (p.clase === 'confeti') { p.x += p.vx * dt; p.y += p.vy * dt; p.giro += p.vgiro * dt; }
        else { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.00012 * dt; } }
      piezas = piezas.filter(p => p.edad < p.vida); },
    dibujar(g, W, H) {
      for (const p of piezas) { const t = p.edad / p.vida, alpha = 1 - t;
        if (p.clase === 'numero') { g.globalAlpha = Math.max(0, alpha);
          g.font = "9px 'Press Start 2P', monospace"; g.textAlign = 'center';
          g.fillStyle = 'rgba(0,0,0,.5)'; g.fillText(p.texto, p.x + 1, p.y + 1);
          g.fillStyle = p.color; g.fillText(p.texto, p.x, p.y); g.textAlign = 'left'; }
        else if (p.clase === 'particula') { g.globalAlpha = Math.max(0, alpha); g.fillStyle = p.color;
          g.fillRect(p.x - 2, p.y - 2, 4, 4); }
        else { g.globalAlpha = Math.max(0, alpha); g.fillStyle = p.color;   // confeti: coords normalizadas
          g.save(); g.translate(p.x * W, p.y * H); g.rotate(p.giro); g.fillRect(-3, -4, 6, 8); g.restore(); } }
      g.globalAlpha = 1; },
    _piezas() { return piezas; },
  };
  raiz.Juice = Juice;
})(typeof window !== 'undefined' ? window : globalThis);
