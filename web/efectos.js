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

  raiz.Efectos = { pulso, oscurecer, mezclarColor, hexConAlpha, resplandor,
    crearFuenteHumo, actualizarHumo, dibujarHumo, dibujarPersona };
})(typeof window !== 'undefined' ? window : globalThis);
