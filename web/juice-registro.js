/* ============================================================================
   JUICE-REGISTRO — el ÚNICO mapa evento-de-juego → sonido + juice visual.
   Ver ARQUITECTURA-SONIDO.md §4. El juego llama `Juego.evento('servir', {...})`
   en los puntos de enganche; aquí se decide qué suena y qué se dibuja. Nada de
   Audio.play/Juice.* disperso por el código. Un evento desconocido se ignora.
   Depende de window.Audio y window.Efectos/Juice (cargar después de ambos).
   ============================================================================ */
(function (raiz) {
  'use strict';
  const A = raiz.Audio, J = raiz.Juice;

  // Cada entrada: { sonido, visual(opts) }. `opts` trae coords de pantalla (x,y) y datos.
  const MAPA = {
    servir:      { sonido: 'servir',    visual: o => { if (o.texto != null && J) J.numeroFlotante(o.x, o.y, '+' + o.texto, '#ffe9a8'); } },
    mejora:      { sonido: 'mejora',    visual: o => { if (J && o.x != null) J.particulas(o.x, o.y, 8, '#e8b84b'); } },
    abrir_bar:   { sonido: 'abrir_bar', visual: o => { if (J && o.x != null) J.particulas(o.x, o.y, 14, '#5ad1e8'); } },
    moneda:      { sonido: 'moneda',    visual: o => { if (o.texto != null && J) J.numeroFlotante(o.x, o.y, o.texto, '#ffd35a'); } },
    reforma:     { sonido: 'reforma',   visual: () => { if (J) J.confeti(50); } },
    punta_on:    { sonido: 'punta_on',  visual: null },
    pedido_ok:   { sonido: 'pedido_ok', visual: o => { if (J && o.x != null) J.particulas(o.x, o.y, 10, '#ff8844'); } },
    receta:      { sonido: 'receta',    visual: null },
    coleccion:   { sonido: 'coleccion', visual: () => { if (J) J.confeti(60); } },
    pase_nivel:  { sonido: 'pase_nivel',visual: () => { if (J) J.confeti(30); } },
    error:       { sonido: 'error',     visual: null },
    ui:          { sonido: 'ui',        visual: null },
    propina:     { sonido: 'propina',   visual: null },
  };

  const Juego = {
    evento(id, opts = {}) {
      const e = MAPA[id]; if (!e) return;         // desconocido → ignorar (tolerante)
      if (e.sonido && A) A.play(e.sonido);
      if (e.visual) try { e.visual(opts); } catch {}
    },
    IDS: Object.keys(MAPA),
  };
  raiz.Juego = Juego;

  // Debug: probar un sonido desde la consola (documentado en HANDOFF-SONIDO.md).
  raiz._probarSonido = (id) => { if (A) { A.despertar(); A.play(id); } return A ? A.IDS : []; };
})(typeof window !== 'undefined' ? window : globalThis);
