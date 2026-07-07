/* ============================================================================
   MONETIZACIÓN — capa de abstracción única (sin SDKs reales todavía)
   ============================================================================
   El juego SOLO habla con `Monetizacion.*`. Hoy la implementación es la de
   siempre (anuncio simulado, compra simulada); mañana se enchufan AdMob y
   Google Play Billing / StoreKit reescribiendo SOLO este archivo, sin tocar
   el resto del juego.

   REGLA DE DISEÑO (decidida, ver CLAUDE.md "Reglas de diseño"):
   Nada que se pague con dinero real puede dar ventaja de PRODUCCIÓN, porque
   el ranking va por euros GANADOS jugando y debe seguir siendo justo:
   - Las gemas (compradas o no) solo compran COSMÉTICOS (skins, temas,
     renombrar). Jamás producción.
   - El boost ×2 (30 min) solo se obtiene viendo un anuncio recompensado:
     es gratis, igual para todos, y el servidor ya lo acota (MULT_BOOST_MAX=2
     en economySim.js). NO debe convertirse nunca en producto de pago.
   - "Quitar anuncios" (producto futuro) eliminaría interstitials/banners si
     algún día existen, pero NO regala los premios de los anuncios
     recompensados: quien pague seguirá viendo el anuncio si quiere el boost
     o las gemas gratis. Si no, pagar = producir más = ranking roto.
   ============================================================================ */
(function(){
  'use strict';

  /* Catálogo de productos de pago. `tipo` documenta qué da cada uno y permite
     auditar de un vistazo que ninguno es de producción. */
  const PRODUCTOS = {
    pack_gemas_120:  { gemas: 120,  precio: '0,99 €', tipo: 'moneda-cosmetica' },
    pack_gemas_700:  { gemas: 700,  precio: '3,99 €', tipo: 'moneda-cosmetica' },
    pack_gemas_2000: { gemas: 2000, precio: '8,99 €', tipo: 'moneda-cosmetica' },
    quitar_anuncios: { precio: '2,99 €', tipo: 'sin-anuncios', disponible: false }, // futuro; ver regla arriba
    // Pase de temporada premium (live-ops): SOLO cosméticos en su carril — jamás producción.
    // El servidor marca el premium en POST /api/pase/premium (hoy stub; TODO recibo real allí).
    pase_premium: { precio: '4,99 €', tipo: 'pase-cosmetico' },
  };

  /* ------------------------------------------------------------------
     TODO [ADMOB] — anuncios reales. Cuando el dueño tenga cuenta de AdMob:
       1. App ID de AdMob → capacitor.config + AndroidManifest / Info.plist
          (NUNCA aquí en claro; ver .env.example y EMPAQUETADO.md).
       2. Unidad de anuncio recompensado (rewarded) → sustituir el cuerpo de
          mostrarAnuncioRecompensado() por la carga+show del SDK
          (p. ej. plugin @capacitor-community/admob).
       3. En web sin app nativa no hay AdMob: dejar el simulado como fallback
          o usar AdSense H5 si algún día compensa.
     TODO [COMPRAS] — Google Play Billing (Android) / StoreKit (iOS):
       1. Crear los productos EXACTOS del catálogo de arriba en Play Console
          y App Store Connect (mismos IDs).
       2. Sustituir el cuerpo de comprar() por el flujo del plugin de compras
          y VALIDAR el recibo en el backend antes de dar las gemas
          (endpoint nuevo, p. ej. POST /api/iap/verificar — no existe aún).
       3. En web: Payment Request API o simplemente no vender packs en web.
     ------------------------------------------------------------------ */

  let anuncioEnCurso = false;

  const Monetizacion = {
    PRODUCTOS,

    /* ¿Hay anuncios operativos? Hoy: sí si el flag remoto no los apaga
       (el juego pasa el flag; este módulo no conoce la config remota). */
    anunciosDisponibles(flagRemoto = true){ return !!flagRemoto; },

    /* Muestra un anuncio recompensado y resuelve {ok:true} si el jugador lo
       completó. `motivo` ('gemas' | 'boost') sirve para métricas futuras.
       HOY: simulado con un retardo de 1,5 s (misma UX que el stub anterior). */
    mostrarAnuncioRecompensado(motivo){
      if (anuncioEnCurso) return Promise.resolve({ ok: false, error: 'en_curso' });
      anuncioEnCurso = true;
      return new Promise(resolve => setTimeout(() => {
        anuncioEnCurso = false;
        resolve({ ok: true, motivo });                 // TODO [ADMOB]: resultado real del SDK
      }, 1500));
    },

    /* Compra un producto del catálogo y resuelve {ok, producto}.
       HOY: simulada, éxito inmediato (igual que el stub anterior). */
    comprar(idProducto){
      const p = PRODUCTOS[idProducto];
      if (!p || p.disponible === false) return Promise.resolve({ ok: false, error: 'no_disponible' });
      return Promise.resolve({ ok: true, idProducto, producto: p }); // TODO [COMPRAS]: flujo real + validar recibo en backend
    },

    /* Producto futuro "quitar anuncios" (ver regla de diseño en la cabecera). */
    quitarAnuncios(){ return this.comprar('quitar_anuncios'); },
  };

  window.Monetizacion = Monetizacion;
})();
