# Checklist de ficha de tienda (Google Play / App Store)

Preparación de los formularios y materiales que pedirán las tiendas. Los datos de "qué recoge
la app" de abajo reflejan lo que el juego hace HOY — si activas AdMob/analítica, hay que
actualizar TODO esto antes de publicar la versión.

## Materiales de la ficha (los dos)
- [ ] Nombre: **Imperio de Bares** (comprueba disponibilidad en cada tienda).
- [ ] Descripción corta (~80 caracteres) y larga.
- [ ] Icono final (Play: 512×512; App Store: 1024×1024 sin transparencia) — hoy hay placeholder.
- [ ] Capturas: Play pide mín. 2 (teléfono); App Store pide por tamaño de dispositivo
      (6.7" y 6.5" iPhone como mínimo práctico). Hazlas con el juego en español.
- [ ] URL de la **política de privacidad** publicada (ver `PRIVACIDAD-BORRADOR.md`) — obligatoria
      en ambas tiendas.
- [ ] Email de contacto de soporte.

## Clasificación por edad
- [ ] **Google Play**: cuestionario IARC en la consola. Datos relevantes del juego: referencias
      a alcohol/tabaco ambientadas (bares, estanco, vermutería) pero SIN consumo por el jugador;
      compras simuladas dentro del juego; sin violencia, sin apuestas con dinero real (la
      "tragaperras" es una mejora decorativa de ingresos, no un minijuego de azar — decláralo
      igualmente en la sección de temática de apuestas si el formulario pregunta por
      "referencias"). Resultado esperable: PEGI 12 por referencias a alcohol/tabaco
      [⚠️ decisión final del formulario, no la des por hecha].
- [ ] **App Store**: cuestionario de clasificación en App Store Connect (mismas respuestas;
      esperable 12+ por referencias a alcohol/tabaco).

## Data Safety (Google Play)
Declarar SOLO lo que el juego hace hoy:
- [ ] Recoge: **email** (obligatorio, para funcionalidad de la app), **id de usuario** (token),
      **progreso de juego**. País y nombre de jugador como "otra info".
- [ ] NO comparte datos con terceros. NO vende datos.
- [ ] Datos cifrados en tránsito (⚠️ solo cierto con HTTPS — publica el backend detrás de HTTPS
      antes de marcar esto).
- [ ] El usuario puede pedir el borrado: SÍ (dentro de la app). Google pide además una **URL de
      borrado de cuenta**: puedes crear una página simple que explique cómo borrarla en la app.
- [ ] Sin SDKs de terceros que recojan datos (hoy no hay AdMob ni analítica).

## Privacy nutrition labels (App Store)
- [ ] "Data linked to you": email, identificador de usuario, progreso.
- [ ] Sin "tracking" (definición de Apple: cruzar datos con terceros para publicidad) — hoy NO
      hay tracking, así que **no** hace falta ATT (App Tracking Transparency).
- [ ] Si algún día activas AdMob con anuncios personalizados: pasa a haber tracking → hay que
      añadir el aviso ATT en iOS y consentimiento UMP/TCF en la UE, y actualizar las etiquetas.

## Consentimientos dentro del juego (ya implementado, verificar antes de enviar)
- [ ] La casilla de publicidad por email es opcional y desmarcada por defecto. ✔ ya es así.
- [ ] No se activa ningún seguimiento por defecto. ✔ hoy no existe seguimiento.
- [ ] Notificaciones: solo con gesto explícito del jugador (botón en la Tienda). ✔ ya es así.

## Compras dentro de la app (cuando se activen de verdad)
- [ ] Declarar IAP en ambas fichas ("ofrece compras en la aplicación").
- [ ] Los packs de gemas deben crearse con los MISMOS ids que `web/monetizacion.js`
      (pack_gemas_120 / 700 / 2000) en Play Console y App Store Connect.
- [ ] Recuerda la regla de diseño: nada de pago da ventaja de producción (ranking justo) —
      documentada en `web/monetizacion.js`.
