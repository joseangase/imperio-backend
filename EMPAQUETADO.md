# Empaquetado nativo (Android / iOS) y PWA — pasos para el dueño

La versión web (`web/imperio-de-bares.html`) sigue funcionando sola, como siempre: doble clic
o servida por http. Este documento cubre lo que hay MONTADO y lo que te queda a TI para
publicar en tiendas. Nada de esto se ha firmado, compilado en release ni enviado a ninguna
tienda (requiere tus cuentas).

## Qué hay montado ya

- **PWA instalable**: `web/manifest.json` + `web/sw.js` (juego jugable offline; el guardado
  ya reintenta solo al volver la conexión). Botón "Instalar" en la Tienda del juego cuando el
  navegador lo ofrece (Chrome/Edge/Android). En iPhone/iPad no existe ese aviso: se instala
  desde Safari → botón Compartir → **"Añadir a pantalla de inicio"**.
- **Iconos y splash PLACEHOLDER** (jarra pixel-art): generados por
  `node scripts/generar-iconos.mjs` en `web/iconos/` y `web/splash/`. Tamaños:
  | Archivo | Tamaño | Para qué |
  |---|---|---|
  | icono-192.png | 192×192 | PWA (mínimo Android/Chrome) |
  | icono-512.png | 512×512 | PWA + icono de ficha en Google Play |
  | icono-512-maskable.png | 512×512 | PWA maskable (Android lo recorta; lleva margen extra) |
  | icono-1024.png | 1024×1024 | App Store (sin transparencia) |
  | apple-touch-180.png | 180×180 | iOS "añadir a pantalla de inicio" |
  | favicon-32.png | 32×32 | pestaña del navegador |
  | splash-2732.png | 2732×2732 | splash universal de Capacitor (se recorta al centro) |
- **Proyecto nativo (Capacitor)** en `app-nativa/`: `android/` (Android Studio) e `ios/`
  (Xcode) ya generados. `npm run sincronizar` (dentro de `app-nativa/`) copia la web a `www/`
  y la vuelca a los dos proyectos nativos. El juego NO se renombra: se copia además como
  `index.html` porque Capacitor espera esa entrada.
- **Permisos declarados**: Android solo `INTERNET` (mínimo posible). iOS no declara ninguno
  especial. Si algún día añades notificaciones push nativas, habrá que añadir el permiso de
  notificaciones (Android 13+: `POST_NOTIFICATIONS`).

## Lo que te toca a ti, en orden

### 0. Decisiones previas
1. **appId definitivo**: hoy es `com.CAMBIAME.imperiodebares` (placeholder) en
   `app-nativa/capacitor.config.json`. Cámbialo por tu dominio invertido REAL antes del primer
   build (después de publicar ya no se puede cambiar en las tiendas). Tras cambiarlo, borra y
   regenera las plataformas: `rm -rf android ios && npx cap add android && npx cap add ios`.
2. **Arte final**: sustituye los PNG placeholder de `web/iconos/` y `web/splash/` por tu arte
   (mismos nombres y tamaños) y vuelve a ejecutar `npm run sincronizar`. Para los iconos
   NATIVOS (el icono de la app en el móvil), en Android Studio usa Image Asset Studio y en
   Xcode el AppIcon del asset catalog — o instala `@capacitor/assets` y deja que los genere.

### 1. Android (Google Play)
1. Cuenta: [Google Play Console](https://play.google.com/console) (pago único ~25 USD).
2. Instala Android Studio. Abre el proyecto: `cd app-nativa && npx cap open android`.
3. Prueba en un emulador/dispositivo (botón ▶). La app carga la web empaquetada (offline);
   apunta el juego a tu backend público (CORS_ORIGIN) antes del release.
4. Firma: Android Studio → Build → Generate Signed Bundle → crea tu **keystore**
   (⚠️ guárdalo y apunta las contraseñas: si lo pierdes, no podrás actualizar la app).
5. Genera el **.aab** (Android App Bundle) firmado y súbelo en Play Console.
6. Rellena la ficha (ver `docs/TIENDA-CHECKLIST.md`) y el formulario **Data Safety**.

### 2. iOS (App Store)
1. Cuenta: [Apple Developer Program](https://developer.apple.com/programs/) (99 USD/año).
   Necesitas un Mac con Xcode (ya lo tienes).
2. Abre el proyecto: `cd app-nativa && npx cap open ios`.
3. En Xcode → Signing & Capabilities: selecciona tu equipo (firma automática).
4. Prueba en simulador/dispositivo. Después: Product → Archive → distribuir por
   **TestFlight** primero, luego enviar a revisión.
5. Rellena las **privacy nutrition labels** (ver `docs/TIENDA-CHECKLIST.md`). Apple exige
   además que la app "haga algo más que la web" o al menos se sienta nativa — el juego
   completo offline cuenta a favor.

### 3. Backend público
Las apps instaladas necesitan tu backend accesible por HTTPS (Cloudflare Tunnel recomendado,
ver README). Cambia `API_BASE` en `web/imperio-de-bares.html` (hoy `http://localhost:3000/api`)
por tu dominio real y pon `CORS_ORIGIN` a ese dominio en el `.env` del servidor.

### 4. Monetización real (cuando toque)
Los TODOs exactos están en `web/monetizacion.js` (AdMob / Play Billing / StoreKit) y las
claves van SIEMPRE en config nativa o variables de entorno, nunca en el código. Ver
`HANDOFF-PUBLICACION.md` → pendientes.

## Flujo de trabajo diario (cuando cambies el juego)
```bash
# 1. Edita web/imperio-de-bares.html como siempre (y sube VERSION en web/sw.js)
# 2. Vuelca a las apps nativas:
cd app-nativa && npm run sincronizar
# 3. Abre/compila si quieres probar en móvil:
npx cap open android   # o: npx cap open ios
```
