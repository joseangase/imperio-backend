/* ============================================================================
   BIENVENIDA — política de aparición y tablón de novedades (LÓGICA PURA).
   Ver ARQUITECTURA-BIENVENIDA.md. Sin DOM, sin recalcular economía: recibe el
   `g`/`seg` YA calculados por el juego y un objeto `datos` plano, y decide qué
   mostrar. Testable bajo Node (globalThis.Bienvenida). El DOM/contador/juice
   viven en el inline del juego. ============================================ */
(function (raiz) {
  'use strict';

  const UMBRAL_DEFECTO = 600;   // 10 min — por debajo, el dinero se aplica igual pero sin modal
  const MAX_LINEAS = 5;         // no abrumar

  // ¿Se muestra la bienvenida? Política pura (la ganancia YA está aplicada por el juego).
  function debeMostrar({ segAusente, umbral = UMBRAL_DEFECTO, tutorialHecho, gananciaOffline, sinBienvenida }) {
    if (sinBienvenida) return false;              // el jugador la desactivó en ajustes
    if (!tutorialHecho) return false;             // jamás en el onboarding (tutorial EN PAUSA)
    if (!(segAusente > umbral)) return false;     // ausencia demasiado corta
    return (Number(gananciaOffline) || 0) > 0 || false; // sin ganancia offline no hay nada que celebrar
  }

  /* Construye las líneas de novedad a partir de un `datos` plano (el juego lo llena de su
     estado). Orden de importancia, sin líneas vacías, capado a MAX_LINEAS. Cada línea:
     { tipo, icono, i18nKey, args:[...], accion } — `accion` = nombre de la función deep-link. */
  function novedades(datos) {
    const d = datos || {};
    const L = [];
    // 1) ganancia offline (siempre la primera; el contador lo anima el DOM)
    L.push({ tipo: 'offline', icono: '💰', i18nKey: d.topeAlcanzado ? 'offlineTope' : 'offline',
      args: [d.gananciaOffline || 0], accion: null });
    // 2) candidatos nuevos con hueco libre
    if (d.candidatosNuevos > 0 && d.huecosLibres > 0)
      L.push({ tipo: 'candidatos', icono: '👨‍🍳', i18nKey: 'candidatos',
        args: [d.candidatosNuevos], accion: 'abrirCandidatos' });
    // 3) misiones diarias completadas sin reclamar
    if (d.misionesPorReclamar > 0)
      L.push({ tipo: 'misiones', icono: '📋', i18nKey: 'misiones',
        args: [d.misionesPorReclamar], accion: 'abrirMisiones' });
    // 4) racha diaria por reclamar
    if (d.diarioPendiente)
      L.push({ tipo: 'diario', icono: '🎁', i18nKey: 'diario', args: [], accion: 'abrirDiario' });
    // 5) evento activo
    if (d.eventoActivo)
      L.push({ tipo: 'evento', icono: '🎪', i18nKey: 'evento', args: [d.eventoNombre || ''], accion: 'abrirPase' });
    // 6) bote del clan cerca de la meta (≥70%) pero sin cumplir
    if (d.clanCercaMeta)
      L.push({ tipo: 'clan', icono: '🍻', i18nKey: 'clan', args: [d.clanPct || 0], accion: 'abrirRanking' });
    // 7) hora punta inminente (empieza en ≤ N seg)
    if (d.puntaEnSeg != null && d.puntaEnSeg >= 0)
      L.push({ tipo: 'punta', icono: '🔥', i18nKey: 'punta',
        args: [Math.ceil(d.puntaEnSeg / 60)], accion: null });
    return L.slice(0, MAX_LINEAS);
  }

  raiz.Bienvenida = { UMBRAL_DEFECTO, MAX_LINEAS, debeMostrar, novedades };
})(typeof window !== 'undefined' ? window : globalThis);
