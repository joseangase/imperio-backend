/* ============================================================================
   NOTIFICACIONES — recordatorios locales (sin infraestructura externa)
   ============================================================================
   Qué hace HOY (solo con la Notifications API del navegador + service worker):
   - Permiso SIEMPRE con gesto explícito del jugador (botón en la Tienda);
     jamás se pide al cargar la página.
   - "Bote lleno": el juego acumula ganancia offline hasta un tope de 10 h
     (ver "Offline (máx 10 h)" en imperio-de-bares.html). Al ocultarse la app
     se programa un recordatorio para ese momento: "tu bote está lleno, ven a
     cobrar". Si el jugador vuelve antes, se cancela.

   LIMITACIÓN HONESTA de la web: sin push real, un setTimeout solo sobrevive
   mientras el navegador mantenga viva la página/SW (en escritorio suele
   funcionar; en móvil, el sistema puede matar la pestaña y el recordatorio se
   pierde). Para recordatorios fiables con la app cerrada hace falta push real
   (FCM) o notificaciones locales nativas (Capacitor) — ver el hook de abajo.

   TODO [PUSH REAL / FCM] — cuando el dueño tenga proyecto de Firebase:
     1. Guardar las claves en variables de entorno (ver .env.example), nunca aquí.
     2. Implementar `Notificaciones.registrarPush()`: pedir la suscripción push
        (PushManager.subscribe con la VAPID key), mandarla a un endpoint nuevo
        del backend (p. ej. POST /api/push/registrar) y que el backend envíe
        por FCM cuando toque (el backend sabe el ritmo €/s del jugador).
     3. En el sw.js ya hay marcado dónde van los listeners 'push'.
     4. En app nativa (Capacitor), alternativa más simple sin servidor:
        @capacitor/local-notifications programa la notificación en el sistema
        y sobrevive con la app cerrada.
   ============================================================================ */
(function(){
  'use strict';

  const TOPE_OFFLINE_MS = 36000 * 1000;    // 10 h — MISMO valor que el tope del juego
  const CLAVE_ACTIVAS = 'imperio_notif_activas'; // preferencia del jugador ('1' = quiere avisos)
  let temporizador = null;

  async function mostrar(titulo, cuerpo, tag){
    // Preferimos el SW (obligatorio en Android); `new Notification` como fallback de escritorio.
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg && reg.active) { reg.active.postMessage({ tipo: 'notificar', titulo, cuerpo, tag }); return true; }
    } catch {}
    try { new Notification(titulo, { body: cuerpo, icon: 'iconos/icono-192.png', tag }); return true; }
    catch { return false; }
  }

  const Notificaciones = {
    soportadas(){ return 'Notification' in window; },
    permiso(){ return this.soportadas() ? Notification.permission : 'unsupported'; },
    activadas(){ return this.permiso() === 'granted' && localStorage.getItem(CLAVE_ACTIVAS) === '1'; },

    /* Llamar SOLO desde un gesto del usuario (click en el botón de la Tienda). */
    async pedirPermiso(){
      if (!this.soportadas()) return 'unsupported';
      const r = await Notification.requestPermission();
      if (r === 'granted') localStorage.setItem(CLAVE_ACTIVAS, '1');
      return r;
    },
    desactivar(){ localStorage.removeItem(CLAVE_ACTIVAS); this.cancelarBoteLleno(); },

    notificar(titulo, cuerpo, tag){ if (this.activadas()) mostrar(titulo, cuerpo, tag); },

    /* Programa el aviso de "bote lleno" para dentro de `msHasta` (por defecto,
       el tope offline completo de 10 h). El juego lo llama al ocultarse. */
    programarBoteLleno(textos, msHasta = TOPE_OFFLINE_MS){
      if (!this.activadas()) return;
      this.cancelarBoteLleno();
      temporizador = setTimeout(() => {
        mostrar(textos.titulo, textos.cuerpo, 'bote-lleno');
      }, msHasta);
    },
    cancelarBoteLleno(){ if (temporizador) { clearTimeout(temporizador); temporizador = null; } },

    TOPE_OFFLINE_MS,
  };

  window.Notificaciones = Notificaciones;
})();
