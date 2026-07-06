# HANDOFF — Preparación para publicar (rama `feature/publicacion`)

Trabajo autónomo del 2026-07-06. **Todo está commiteado en `feature/publicacion` con
`npm run smoke` en verde (59/59). La rama NO está fusionada a `main`: revísala tú.**

> **Decisión importante que debes conocer**: el frontend ahora vive VERSIONADO en `web/`
> dentro de este repo (copiado desde `~/Downloads`; los originales de Downloads quedaron
> intactos pero YA NO se actualizan — a partir de ahora edita/sirve `web/`). Era necesario
> para poder commitear el trabajo PWA y para que Capacitor tenga un webDir.

## (a) Qué se ha hecho y dónde

| Qué | Archivos |
|---|---|
| **PWA instalable + offline**: manifest, service worker (juego jugable sin conexión; el guardado ya reintentaba solo al volver la red), botón "Instalar" en la Tienda, metas iOS | `web/manifest.json`, `web/sw.js`, `web/imperio-de-bares.html` (head + sección PWA + Tienda) |
| **Iconos/splash placeholder** (jarra pixel-art, paleta ESTETICA.md) en todos los tamaños PWA/Play/App Store, generados por código sin dependencias | `scripts/generar-iconos.mjs` → `web/iconos/*`, `web/splash/*` (tabla de tamaños en `EMPAQUETADO.md`) |
| **Capa de monetización** (interfaz única; anuncio/compra siguen simulados): `mostrarAnuncioRecompensado()`, `comprar(id)`, `quitarAnuncios()`. Regla documentada: el dinero real jamás compra producción | `web/monetizacion.js` (TODOs de AdMob/Billing/StoreKit dentro), llamadas en `web/imperio-de-bares.html` |
| **Notificaciones locales**: permiso solo con gesto explícito (botón en Tienda), recordatorio "bote lleno" a las 10 h de dejar la app, hook documentado para FCM | `web/notificaciones.js`, `web/sw.js` (showNotification + click), Tienda |
| **Config remota**: `GET /api/config` sirve flags (tutorial/eventos/anuncios/notificaciones) + balance (boost, tope offline) desde un JSON editable EN CALIENTE; el juego los lee al arrancar con las constantes actuales como fallback | `src/routes/remoteConfig.js`, `config/remota.json`, `src/config.js`, `src/server.js`, juego (`CFG`), README (sección "Config remota"), 2 pruebas en `test/smoke.mjs` |
| **Empaquetado nativo (Capacitor)**: proyectos `android/` e `ios/` generados, appId placeholder, sync de la web, permisos mínimos (solo INTERNET) | `app-nativa/` (+ `EMPAQUETADO.md` con tus pasos exactos) |
| **Docs de tienda/cumplimiento** | `docs/PRIVACIDAD-BORRADOR.md`, `docs/TIENDA-CHECKLIST.md` |
| **.env.example** ampliado (config remota + placeholders de claves futuras, sin claves reales) | `.env.example` |

La versión web sigue funcionando sola: doble clic en `web/imperio-de-bares.html` (file://,
sin service worker) o servida por http (con PWA completa).

## (b) Cómo probar cada cosa

Prepara una vez: `npm start` (backend en :3000) y sirve la web:
`python3 -m http.server 8124 --directory web` → abre `http://localhost:8124/imperio-de-bares.html`.

- **PWA instalable**: en Chrome/Edge de escritorio verás el icono de instalar en la barra de
  direcciones, y dentro del juego, Tienda → sección "📲 App" → fila "Instalar" (aparece solo si
  el navegador ofrece la instalación). En iPhone: Safari → Compartir → Añadir a pantalla de inicio.
- **Offline**: carga el juego una vez; para el servidor web (Ctrl-C) o usa DevTools → Network →
  Offline; recarga la pestaña → el juego abre y se juega igual. Al volver la red, el guardado
  pendiente se reenvía solo (cola que ya existía; DevTools → Application → Service Workers para
  ver el SW activo, y Cache Storage → `imperio-v1` para ver el shell cacheado).
  ⚠️ Tras editar cualquier archivo del juego, sube `VERSION` en `web/sw.js` y recarga dos veces
  (la primera sirve la caché vieja y actualiza de fondo).
- **Config remota**: edita `config/remota.json` → `"anunciosActivos": false` → guarda (SIN
  reiniciar el servidor) → recarga el juego → en la Tienda desaparecen "Ver anuncio corto" y la
  sección Turbo. Vuelve a `true` al acabar. Igual con `eventosActivos` (oculta el botón 📋).
- **Notificación de bote lleno**: Tienda → "🔔 Avisarme cuando el bote esté lleno" → Activar
  (concede el permiso). Para no esperar 10 h: en la consola del navegador
  `Notificaciones.programarBoteLleno({titulo:'🍺 ¡Tu bote está lleno!',cuerpo:'Prueba'}, 5000)`
  y cambia de pestaña → notificación a los 5 s. Limitación honesta (documentada en
  `web/notificaciones.js`): sin push real, el recordatorio solo sobrevive mientras el navegador
  mantenga viva la página; para fiabilidad con la app cerrada hace falta FCM o notificaciones
  locales nativas de Capacitor (pendiente 5).
- **Monetización**: Tienda → "Ver anuncio corto" (+8 💎 tras 1,5 s simulados) y packs de gemas
  (compra simulada) — ahora pasan por `window.Monetizacion`, compruébalo en consola:
  `await Monetizacion.comprar('pack_gemas_120')`.
- **App nativa**: `cd app-nativa && npm run sincronizar && npx cap open android` (o `ios`).
- **Smoke**: `npm run smoke` → 59/59 en verde.

## (c) PENDIENTES que dependen de ti (por prioridad)

1. **Push a GitHub** (sigue pendiente de la sesión anterior): `git push -u origin main` y
   ahora también `git push -u origin feature/publicacion`. La CI correrá el smoke.
2. **Revisar y fusionar esta rama** cuando te convenza: `git merge feature/publicacion` en main.
3. **Backend público con HTTPS** (necesario para PWA real y apps): Cloudflare Tunnel (README),
   cambiar `API_BASE` en `web/imperio-de-bares.html` y `CORS_ORIGIN` en `.env`. Sin esto, la
   PWA instalada solo funciona en tu red local.
4. **appId definitivo + arte final**: cambia `com.CAMBIAME.imperiodebares` en
   `app-nativa/capacitor.config.json` y sustituye los iconos/splash placeholder
   (`EMPAQUETADO.md` §0 tiene los pasos y tamaños).
5. **Cuentas de desarrollador**: Google Play Console (~25 USD una vez) y Apple Developer
   (99 USD/año). Después sigue `EMPAQUETADO.md` §1–2 (keystore, .aab, TestFlight).
6. **Firebase/FCM** (push real): crea el proyecto, mete las claves en `.env` (placeholders ya
   listos) y entonces se implementa `registrarPush()` — los puntos de enganche están marcados
   con TODO en `web/notificaciones.js` y `web/sw.js`.
7. **AdMob + Play Billing/StoreKit** (dinero real): crea las cuentas/productos (mismos ids que
   `web/monetizacion.js`: pack_gemas_120/700/2000) y se reimplementa SOLO `monetizacion.js` +
   un endpoint de validación de recibos en el backend. Recuerda la regla: nada de pago da
   ventaja de producción.
8. **Política de privacidad**: rellena los `[CORCHETES]` de `docs/PRIVACIDAD-BORRADOR.md`,
   revísala (mejor con asesoría) y publícala en una URL. Obligatoria para ambas tiendas.
9. **Decisiones de ficha**: edad mínima, nombre definitivo, capturas — checklist completo en
   `docs/TIENDA-CHECKLIST.md`.
