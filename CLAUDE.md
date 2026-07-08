# Imperio de Bares — Backend (contexto para Claude Code)

## Qué es esto
Backend del juego idle "Imperio de Bares". Node.js + Express + **node:sqlite** (SQLite integrado, sin
compilar nada). Da: cuentas (email + consentimiento RGPD), guardado de partida, ranking mundial/por país
y clanes. Pensado para correr en el PC del dueño y poder migrar a un servidor externo.

## Requisitos
- **Node.js ≥ 22.5** (obligatorio: usa `node:sqlite`). Comprueba con `node -v`.

## Comandos
- `npm install` — instalar dependencias.
- `npm start` — arrancar en http://localhost:3000 (usa el flag `--experimental-sqlite`, ya está en el script).
- `npm run smoke` — la SUITE DE CALIDAD completa (9 bloques, `test/suite.mjs`): API end-to-end,
  guardia de lógica duplicada juego↔backend, balance económico con rangos-contrato, migraciones
  sin pérdida (+ alarma de campo olvidado en la fusión), concurrencia/anti-replay, ciudad (BFS),
  live-ops, clanes y seguridad básica (secretos + npm audit). **Ejecútala siempre antes de dar
  algo por bueno**; tabla de qué atrapa cada bloque en el README. Un bloque suelto:
  `node --experimental-sqlite test/<bloque>.mjs`.

## Integración continua
`.github/workflows/ci.yml` — en cada push (cualquier rama) y cada pull request: `npm ci` + `npm run
smoke` en Node 22.5.0 (Ubuntu). Si las pruebas fallan, el workflow sale en rojo. Badge de estado en
el README (`README.md`, hay que sustituir `TU-USUARIO/TU-REPO` por el repo real de GitHub en cuanto
exista). Es el mismo gate de siempre ("`npm run smoke` en verde antes de dar algo por bueno"), solo
que ahora también corre automáticamente en GitHub, no solo cuando alguien se acuerda de ejecutarlo
en local.

## Estructura
- `web/` — **el juego (frontend), ahora versionado AQUÍ** (antes vivía suelto en ~/Downloads;
  esa copia quedó congelada el 2026-07-06 y ya no se actualiza). `imperio-de-bares.html` sigue
  abriéndose solo con doble clic; servido por http además es PWA instalable y jugable offline
  (`manifest.json` + `sw.js` — al cambiar el juego hay que subir `VERSION` en sw.js).
  `monetizacion.js` y `notificaciones.js` son las capas de plataforma: el juego solo usa sus
  interfaces; los SDKs reales (AdMob/Billing/StoreKit/FCM) se enchufarán dentro de esos
  archivos sin tocar el juego. Iconos/splash PLACEHOLDER en `web/iconos|splash`
  (regenerables con `node scripts/generar-iconos.mjs`).
- `app-nativa/` — envoltorio Capacitor (Android/iOS) aparte, con sus propias dependencias.
  `npm run sincronizar` copia `web/` a `www/` y hace `cap sync`. appId placeholder
  `com.CAMBIAME.imperiodebares`. Pasos del dueño en `EMPAQUETADO.md`.
- `config/remota.json` — config remota servida por `GET /api/config` (flags de features +
  balance), releída en cada petición: editar+guardar = cambio en caliente sin reiniciar.
  El juego lleva los mismos valores como fallback (constante `CFG`). ⚠️ `boostMult` está
  espejado en `MULT_BOOST_MAX` de economySim.js (lógica duplicada, cambiar los dos).
- `HANDOFF-PUBLICACION.md` — qué quedó hecho en la rama feature/publicacion, cómo probarlo,
  y los pendientes que dependen del dueño (cuentas, claves, dinero).
- `docs/` — borrador de política de privacidad y checklist de ficha de tienda.
- `src/config.js` — configuración por variables de entorno (.env).
- `src/db.js` — TODA la lógica de datos (esquema + consultas). Migrar a Postgres = tocar solo este archivo.
- `src/lib/economySim.js` — recalcula/acota cuánto puede haber ganado un jugador a partir de su
  propio `state` (mejoras por bar + prestigio), con las mismas fórmulas que el juego (G_UP, FUENTES).
  Reutilizable por el backend o por cualquier script de balance. **Si cambias FUENTES/G_UP en
  `imperio-de-bares.html`, actualiza también este archivo** (no hay import compartido).
- `src/lib/missions.js` — catálogo de 14 tipos de misión diaria/semanal, rotación determinista por
  fecha UTC, y verificación de reclamos (usa economySim.js para lo recalculable; el resto son
  contadores de eventos que se confían pero con recompensa fija y acotada). El progreso vive dentro
  del propio `state` (clave `misiones`), no hay tablas nuevas. **Esta lógica también está duplicada
  en `imperio-de-bares.html`** (mismo motivo que economySim.js: el juego es un HTML suelto) — si
  cambias el catálogo, las fórmulas de objetivo/recompensa o la rotación, actualiza los dos sitios.
- `src/lib/mergeEstado.js` — fusiona el `state` entrante de `PUT /save` con el que ya hubiera
  guardado (multi-dispositivo / mala conexión). Ver regla completa más abajo.
- `src/routes/` — accounts (registro/consentimiento/RGPD), save (usa economySim.js), leaderboard,
  clans, missions (solo `POST /missions/claim`; el resto de la UI de misiones se calcula en el
  cliente a partir del `state` ya sincronizado).
- `src/server.js` — monta Express, seguridad y rutas. Exporta `createApp(db)` para tests.
- `test/smoke.mjs` — pruebas.
- `client-sdk.js` — SDK para conectar el juego HTML.

## Reglas de diseño (no romper)
- El ranking va por `total_ganado` = **euros GANADOS jugando**, nunca comprados. Las gemas del juego solo
  compran cosméticos, jamás producción → así el ranking es justo. Mantener esa separación.
- La capa de datos vive aislada en `src/db.js`.
- Antes de considerar terminada una tarea: `npm run smoke` en verde.

## Estado actual (MVP funcionando y probado)
- **BACKEND AUTORITATIVO (rama `feature/backend-autoritativo`, 2026-07-07)** — ver
  `ARQUITECTURA-BACKEND.md` (diseño) y `HANDOFF-BACKEND.md` (cómo probar, cómo pasar a enforce,
  pendientes del dueño). En corto:
  - **Fuente única de la economía**: `web/economia.js` (módulo dual navegador/Node, como
    ciudad-modelo.js). El juego la carga como `<script>` y `src/lib/economySim.js` es solo un
    adaptador que re-exporta — la lógica económica YA NO está duplicada. (El catálogo de
    misiones sí sigue duplicado; mismo patrón pendiente.)
  - **Autoridad off/shadow/enforce en PUT /save** (`src/lib/autoridad.js`): env
    `AUTORIDAD_ECONOMIA` > `config/remota.json` flags.autoridadEconomia (EN CALIENTE) >
    `shadow` por defecto. La cota legacy de siempre sigue en todos los modos; la REFINADA
    (`progresoPlausible`: sesión ≤8h + tope offline 10h) en shadow solo REGISTRA discrepancias
    (tabla `discrepancias`, ver `npm run metricas`) y en enforce recorta el número del ranking
    (nunca rechaza el guardado ni toca el progreso). **El paso a enforce lo decide el dueño.**
    El primer guardado conserva su gracia y no se juzga.
  - **Reset de contraseña**: `/password/olvidada` + `/password/restablecer` (código de un solo
    uso guardado por hash, 30 min, revoca todas las sesiones). Transporte de email ABSTRACTO
    (`src/lib/mailer.js`): el de defecto NO envía (loguea); el proveedor real = pendiente del
    dueño. Rate limit extra en `/login`, `/register`, `/password/*`.
  - **Concurrencia**: /save entero en transacción BEGIN IMMEDIATE; anti-replay = fusión
    idempotente (probado con guardados simultáneos).
  - Tablas nuevas (`discrepancias`, `password_resets`, `metricas_eventos`) con CREATE IF NOT
    EXISTS: una BD vieja migra sola, cero cambios en tablas existentes.
- Registro, guardado/carga, ranking mundial+país, clanes, y derechos RGPD (exportar/borrar/retirar consentimiento).
- Auth = **email + contraseña** (hash con `scrypt` de `node:crypto`, sin dependencias nativas que compilar).
  `POST /register` exige contraseña; `POST /login` emite un token nuevo por cada
  inicio de sesión (tabla `tokens`), así una misma cuenta puede tener varios dispositivos conectados a la vez.
  Cuentas creadas antes de este cambio no tienen contraseña y no podrán usar `/login` hasta que se les añada
  un flujo de "establecer contraseña" (no implementado todavía).
- **Anti-cheat económico**: `PUT /save` ya no se fía de un tope genérico; recalcula con `economySim.js`
  el ingreso máximo plausible (€/s) que el propio `state` guardado (mejoras por bar + prestigio) podría
  generar, y recorta cualquier salto de `totalGanado` que lo supere en el tiempo transcurrido desde el
  último guardado. El PRIMER guardado de una cuenta (antes de que exista ninguna fila en `saves`) usa un
  margen fijo y generoso (`config.primerGuardadoGraciaSeg`, 48h por defecto) en vez del segundo transcurrido
  desde el registro, para no penalizar a quien jugó un buen rato en local antes de registrarse; a partir
  del segundo guardado se vuelve al tiempo real transcurrido, como siempre (la trampa solo se beneficia una
  vez, no de forma repetida).
- **Misiones diarias/semanales**: 14 tipos fijos (`src/lib/missions.js`), 3 diarias + 1-2 semanales,
  rotación determinista por fecha/semana UTC (misma fecha = mismas misiones para todos; el objetivo/
  recompensa sí se escala por jugador, con una foto de su progreso tomada al asignarse). Botón 📋 en
  el HUD del juego abre el modal con barra de progreso y botón "Reclamar". El progreso vive dentro de
  `state.misiones`, sin tablas nuevas; `POST /missions/claim` es el único endpoint nuevo y es donde se
  verifica de verdad (recalcula lo recalculable — ritmo €/s, nivel de fuente, bares abiertos, estrellas,
  racha — e ignora el contador del cliente para esos casos; el resto de contadores de evento se confían
  pero con recompensa fija y acotada, y cada misión solo se puede reclamar una vez).
- **Responsive** (`imperio-de-bares.html`, solo frontend, no toca el backend): `#juego` se mide a su
  tamaño natural y se escala con un único `transform:scale()` (JS: `ajustarEscalaJuego`, se recalcula
  en resize/orientationchange) para que quepa entero en alto en ventanas bajas, sin deformar el pixel
  art. En landscape corto y ancho (`@media (max-height:520px) and (min-width:600px)`) el mando pasa a ir
  al lado del canvas en vez de debajo, para no encoger los botones por debajo de un tamaño cómodo al
  tacto (~44px). Notch/barra de estado: `viewport-fit=cover` + `env(safe-area-inset-*)` como padding
  del `body`, para que el HUD nunca dibuje debajo. `#tutorial` vive fuera de `#juego` (hermano en el
  `<body>`) para que su `position:fixed` no se vea afectado por ese `transform`.
- **Tutorial de onboarding**: hay una primera versión funcional (burbuja flotante, 5 pasos, "Saltar
  tutorial" siempre visible, flag `tutorialHecho` en `state`) pero **está en pausa** — el dueño va a
  rehacer la estética del juego primero y no quiere pulir el tutorial hasta que eso esté decidido.
  No tocar su diseño visual sin que lo pida explícitamente.
- **Guardado robusto multi-dispositivo / mala conexión**: `PUT /save` ya no sobrescribe el `state`
  sin más — lo FUSIONA con lo que ya hubiera guardado (`src/lib/mergeEstado.js`), campo a campo, con
  la regla acordada con el dueño: **"fusionar, nunca retroceder"** (no "descartar el perdedor
  entero", que es más simple pero puede tirar progreso real). No hace falta detectar un conflicto
  aparte: fusionar siempre ES la solución, y converge sola venga en el orden que venga (importante
  para cuando un móvil offline reenvía guardados atrasados).
  - Progreso (dinero, gemas, estrellas, boostHasta, totalRun, racha, niveles de mejora por bar,
    tutorialHecho) → **máximo** por campo (o unión si es un conjunto: skins/temas poseídos, misiones
    reclamadas, logros). Contadores de misiones del día → máximo, no suma (sumar sería explotable
    si un guardado se reintenta creyendo que falló pero el servidor sí lo había recibido; máximo es
    idempotente, reenviar el mismo guardado nunca cambia nada).
  - Preferencias puras sin "más correcto" posible (nombre de un bar, skin/tema equipados) → gana el
    `state` con el `ts` (timestamp del cliente) más reciente.
  - Trade-off asumido: dinero/gemas y niveles de mejora se fusionan cada uno por su cuenta (máximo),
    así que el resultado puede quedar algo más generoso que la suma real de lo gastado en cualquiera
    de los dos sitios por separado. Nunca castiga al jugador; encaja con que el resto del anti-cheat
    ya es aproximado, no una contabilidad exacta.
  - `totalGanado` no cambia de lógica: sigue las reglas de siempre (no baja, tope de `economySim.js`);
    el `state.totalGanado` embebido se fija después al mismo valor autoritativo, para que no se quede
    desincronizado tras un recorte.
  - Cliente: cada `guardarNube()` marca el guardado como "pendiente" en `localStorage` ANTES de
    enviarlo y lo limpia solo si el servidor confirma; si falla (sin red), se reintenta al reconectar
    (evento `online`) o al abrir la app. Como el `state` es siempre la foto completa (no un evento
    suelto), solo hace falta guardar el ÚLTIMO intento — reintentarlo, aunque esté desfasado o se
    repita, es seguro porque la fusión en el servidor es idempotente.
- **Rediseño estético (en curso)**: hay un documento `ESTETICA.md` junto al HTML del juego con el
  lenguaje visual aprobado por el dueño (paleta, radios, bordes, sombras, tipografía, espaciado) —
  cualquier cambio visual del juego debe cumplirlo. Bloque 1 ya hecho: tokens CSS en `:root`
  (`--r-panel:8px/--r-control:6px/--r-chip:4px`, `--b-panel:3px/--b-control:2px`, colores de sombra
  por botón, escala tipográfica `--t-titulo:15px` → `--t-mini:7px`, escala de espaciado
  `--sp-1:4px` → `--sp-5:20px`) y TODOS los paneles/botones del HTML unificados a esos tokens
  (radios que antes eran 6/7/10px sueltos ahora son 8/6/4 según el rol; `line-height` del cuerpo a
  1.7; estado `:disabled` de botón unificado en una única regla `#juego button:disabled, #tutorial
  button:disabled` en vez de duplicado por botón). Solo CSS: no toca lógica de juego, backend,
  guardado ni i18n.
  Bloque 2 ya hecho (vista de ciudad, `dibujarSuelo()`/`dibujarEdificio()` en el HTML): los
  edificios/bares cerrados ya no son gris frío (`#6d6d6d`/`#4a4a4a`/`#3a3a3a`) sino tierra cálida
  (`COL.casa=['#c9a97a','#b08a5e','#d9b98a']` de fachada, `COL.tejado=['#8b3a2f','#7a4a2b']` de
  tejado, rotando por índice de bar para dar textura a la manzana); los bares abiertos siguen
  usando su color de identidad de `PALETA[]` igual que antes. Se añadió `COL.acera` (`#9a948a`):
  un anillo de acera de 1 casilla pegado a cada fachada (función `esAcera(x,y)`, mira los 4 vecinos
  en `mapa` buscando una casilla de edificio), visualmente distinto del asfalto de calzada — solo
  afecta al render, no toca `mapa` ni la colisión (`BLOQUEA`).
  Bloque 3 ya hecho (repaso final contra el checklist de §9 de `ESTETICA.md`, con capturas en
  todos los paneles: HUD, Tienda, Misiones, panel de bar, Renombrar, Decorar, Reforma, Ranking,
  Recompensa diaria, registro). Se encontraron y corrigieron valores sueltos que se habían escapado
  del bloque 1: `#barRitmo` (ritmo €/s del panel de bar) usaba `font-size:8px` fijo — ahora usa
  `var(--t-mini)` (7px), que es justo el ejemplo textual que pone `ESTETICA.md` para "meta muy
  densa (ritmo /s)"; varios `gap`/`margin-top` sueltos (6/8px inline en misiones, renombrar,
  reforma) pasaron a `var(--sp-2)`; y dos textos secundarios que se atenuaban con `opacity:.55`/
  `.7` (país en el ranking, contador de progreso de misión) se cambiaron a
  `color:var(--texto-atenuado)` porque esa opacidad, sobre el fondo oscuro de `.fila`, bajaba del
  mínimo de contraste que fija el propio documento (§3.5). El rediseño estético de "chrome" (los 3
  bloques) queda así completo y verificado en navegador; cualquier cambio visual futuro debe seguir
  cumpliendo `ESTETICA.md`.
- **CIUDAD EDITABLE (rama `feature/ciudad-editable`, 2026-07-06)** — supera y absorbe el
  rediseño de 3 partes de abajo. Diseño completo en `ARQUITECTURA-CIUDAD.md`; cómo probar y
  pendientes del dueño en `HANDOFF-CIUDAD.md`. En corto:
  - `web/ciudad-modelo.js` (lógica pura, también corre bajo Node para `test/ciudad.mjs`, que va
    dentro de `npm run smoke`): el mapa vive en `state.mapa` (terreno strings + colocaciones);
    los bares del mapa son SOLO `{x,y,puerta}` — la identidad/economía sigue en `DEF_BARES` y
    NADA del mapa/editor la toca. Migración sin pérdida: partida sin `state.mapa` → mapa por
    defecto, resto intacto (`state.v` sigue en 4). En `mergeEstado.js` el mapa es PREFERENCIA
    por `ts` (gana entero el más reciente, jamás se mezclan dos mapas).
  - `web/efectos.js` (pulso/resplandor/humo/dibujarPersona — los reutilizarán los interiores) y
    `web/ciudad-arte.js` (proveedor de arte INTERCAMBIABLE: contrato en ARQUITECTURA §4;
    edificios con volumen, escaparate, ventanas 2 tonos+reflejo, 4 casas, carriles, cebras,
    bordillos; para pasar a un tileset se sustituye SOLO este archivo, con el código de fallback).
  - EDITOR en el juego (botón 🏗️): terreno/props/casas, mover bares y puertas, undo/redo,
    fantasma de colocación; al guardar, BFS del modelo — si un bar queda aislado NO deja
    guardar y nombra cuáles. El autoguardado nunca persiste la copia en edición sin validar.
  - Compartir mapas en público: SOLO diseño (ARQUITECTURA §7, con moderación) — decisión del dueño.
- **Rediseño de la VISTA DE CIUDAD** (histórico, absorbido por lo de arriba): plan de 3 partes
  (A estructura de manzanas → B calidad visual/vida/ciclo día-noche → C rendimiento).
  - **Parte A ya hecha**: el mapa ya no sale de un bucle fijo `COLS×ROWS`, sale de UNA matriz de
    parcelas (`PARCELAS_ESPECIALES`, por índice raster) recorrida por `construirCiudad()` — pensado
    para un futuro editor: mover un bar o cambiar qué hay en una parcela es solo tocar esos datos y
    volver a llamar a la función, nada de posiciones sueltas por el código. Mapa 63×48 tiles (antes
    38×35), 30 parcelas de 7×6 (20 bares + 8 casas decorativas + 2 plazas), calles de 3 tiles. Los
    bares llenan las parcelas libres en orden raster y, como ya estaban ordenados de barato (0) a
    élite (19) por su propio coste (`TRASPASO`), el barrio barato queda junto al spawn y el de élite
    en la esquina opuesta, sin "distritos" codificados a mano. Nueva función
    `verificarTransitabilidad()` (BFS desde el spawn con las mismas reglas de `BLOQUEA`) confirma
    en consola que las 20 puertas son alcanzables; se deja como red de seguridad permanente para
    cuando exista el editor. No toca guardado/backend: `serializarEstado()` nunca guardó posición,
    solo `{ab,tema,nom,n}` por bar.
  - **Partes B y C ya hechas.** Nueva sección `EFECTOS` (funciones reutilizables, sin lógica de
    juego dentro — pensadas para que la fase de interiores de bar las reaproveche): `pulso()`
    (oscilación suave), `resplandor()` (halo radial), `actualizarHumo()/dibujarHumo()` (partículas
    de humo por fuente), `cicloDiaNoche()` (curva 0..1, `CICLO_MS`=5 min), `dibujarPersona()`
    (silueta genérica que ahora comparten `dibujarJugador()` y los peatones).
    - **Bares**: fachada base (`dibujarEdificioCache`, estática/cacheada) con ventanas cálidas,
      letrero propio en el color de identidad del bar, y persiana con lamas cuando está cerrado.
      Cerrado ya NO usa el tono tierra genérico de las casas: se apaga hacia su propio color
      (`apagar(b.color)`, mezcla hacia un marrón cálido oscuro, nunca gris frío) para conservarlo
      como identificador, tal y como pidió el dueño en esta tarea — ligero ajuste sobre el bloque 2
      anterior, que sí sigue aplicando a las casas genéricas. Lo dinámico (`dibujarEdificioVida`,
      solo bares abiertos): balanceo del toldo (`pulso`), resplandor de ventana más intenso de
      noche, humo saliendo del tejado.
    - **Casas decorativas**: 3 variantes de fachada (color Y disposición de ventanas: 2 grandes /
      3 pequeñas / 1 central), no solo color.
    - **Mobiliario urbano**: farola en cada cruce de calles (poste estático + halo de noche
      dinámico), bancos y macetas en las 2 plazas (bancos bloquean 1 tile cada uno, en el borde de
      la parcela — nunca el centro, para no romper el paso).
    - **Ciclo día/noche** (~5 min, curva suave con coseno, nunca corte brusco): tinte general +
      farolas que se encienden + ventanas de bares abiertos más brillantes de noche. Tecla de
      debug **`n`** multiplica la velocidad ×40 para probarlo sin esperar (mensaje por consola al
      activar/desactivar).
    - **Vida sutil**: 3 peatones decorativos patrullando en línea recta por calles reales (sus
      coordenadas salen de `FAROLAS`, así siempre caen en una calle transitable) — sin IA, sin
      colisión, no interactúan.
    - **Rendimiento (Parte C)**: todo lo estático (suelo, edificios, casas, mobiliario) se pinta
      UNA vez en un canvas offscreen (`cacheCiudad`/`construirCacheCiudad()`); cada frame
      `dibujarMundo()` solo hace `drawImage` de la parte visible + dibuja encima lo dinámico
      (toldo, humo, resplandores, tinte, peatones, jugador). La caché se reconstruye entera (barato,
      ~30 edificios) solo cuando cambia qué bares están abiertos: al pagar un traspaso, en
      `hacerReforma()`, y dentro de `aplicarEstado()` (cubre carga inicial y fusión multi-dispositivo).
    - **Bug real encontrado y corregido durante la implementación**: las llamadas iniciales a
      `inicializarPeatones()`/`construirCacheCiudad()` estaban colocadas ANTES de que sus propias
      variables (`PEATONES`, `cacheCiudad`) se declarasen más abajo en el archivo — un `let/const`
      en TDZ que rompía la carga entera de la partida sin lanzar un error visible en consola de
      forma fiable. Se solucionó moviendo esas dos llamadas a después de la sección `DIBUJO`.
- **i18n (español/inglés)**, solo frontend, junto a `imperio-de-bares.html`:
  - `i18n/es.js` e `i18n/en.js` — cada uno añade su diccionario a `window.IDIOMAS.{es,en}` (mismas
    claves en los dos, anidadas por sección: `registro`, `tutorial`, `bar`, `tienda`, `misiones`...).
    Los textos con partes variables (misiones, "Reformar (+N ⭐)"...) son funciones, no strings.
  - El juego los carga con `<script src="i18n/es.js">`/`en.js"` ANTES del script principal — son
    archivos JS sueltos (no JSON+fetch) para que funcione también abriendo el HTML con doble clic
    (`file://`), sin servidor.
  - `L` (global) es el diccionario activo; toda la interfaz sale de `L.seccion.clave`, nunca hay
    texto suelto en el código. `idiomaActual` se detecta de `navigator.language` (con **español
    como idioma por defecto** si no reconoce el idioma) o se recupera de `localStorage`.
  - Selector manual dentro del modal de la Tienda (sección "🌐 Idioma"); `cambiarIdioma(nuevo)`
    cambia `L`, guarda la preferencia, y vuelve a pintar lo que esté abierto (`modalActivo` guarda
    qué `abrirX` re-ejecutar; también refresca el panel de bar y el tutorial si están visibles).
  - **No se traducen** (a propósito, por ahora): nombres de bares, mejoras (Grifo/Estanco/...),
    skins, temas, ni los bots del ranking — son "nombres propios", no interfaz.
  - Añadir un tercer idioma: crear `i18n/xx.js` con la misma forma que `es.js` (todas las claves),
    añadir `<script src="i18n/xx.js">` en el HTML, y sumar `'xx'` a `IDIOMAS_DISPONIBLES`. Nada más.

- **LIVE-OPS: eventos, temporadas y pase (rama `feature/eventos-temporadas`, 2026-07-07)** —
  diseño en `ARQUITECTURA-EVENTOS.md`, cómo lanzar/probar y pendientes en `HANDOFF-EVENTOS.md`.
  El servidor DESCRIBE eventos con datos (`config/eventos.json`, editable en caliente, servido
  por `GET /api/eventos`) y el cliente los interpreta de forma GENÉRICA (5 tipos de efecto
  acotados; tipos desconocidos se ignoran — se puede ampliar el lenguaje sin romper clientes
  viejos). `mult_ingresos` entra en las cotas anti-cheat como DATO compartido (param
  `multEvento` en `web/economia.js`) — no hay fórmula duplicada. Pase de temporada 100%
  verificado en servidor: XP solo en `/missions/claim` (hook) y `/pase/mision` (recalcula
  clases recalculables del state); recompensas SOLO cosméticas (validador rechaza euros);
  `/save` IGNORA cualquier `state.pase` del cliente (anti-falsificación); fusión sin retroceso
  en `mergeEstado.js`. Premium = stub de `Monetizacion` (`pase_premium`) con TODO de recibo
  real en `POST /api/pase/premium`. Pruebas en `test/eventos.mjs` (dentro de `npm run smoke`).
  La plantilla de `config/eventos.json` se entrega CADUCADA: lanzar = editar fechas.

- **CLANES VIVOS (rama `feature/clanes`, 2026-07-07)** — diseño en `ARQUITECTURA-CLANES.md`,
  pruebas y activación del muro en `HANDOFF-CLANES.md`. Objetivo cooperativo semanal (bote:
  meta 2500×miembros×liga; aportar GASTA `state.dinero`, jamás `totalGanado` → ranking
  individual intocable), todo verificado en servidor dentro de transacciones BEGIN IMMEDIATE
  (aportes concurrentes probados exactos). Anti-abuso: tope semanal 5000+10% del total
  AUTORITATIVO. Ligas Bronce→Diamante con temporada mensual, liquidación perezosa con mutex
  (sin cron), historial, y recompensas (siempre gemas) con anti-duplicado por PK. Ranking de
  clanes por temporada (`?periodo=temporada`) además del acumulado. Muro del clan con filtro
  básico (`src/lib/filtroTexto.js`, también filtra nombres de clan) y reportes con auto-oculto:
  **APAGADO tras `flags.muroClanActivo=false`** — activarlo y la política de moderación son
  DECISIÓN DEL DUEÑO. UI en el modal de Ranking (sección "🍻 Mi clan").

- **SUITE DE CALIDAD (rama `feature/qa-suite`, 2026-07-07)** — `npm run smoke` ahora ejecuta
  9 bloques (ver Comandos y README; detalles y bugs encontrados en `HANDOFF-QA.md`). Incluye
  la GUARDIA DE LÓGICA DUPLICADA (compara las misiones del HTML contra el backend ejecutando
  la sección duplicada con node:vm — si divergen, CI en rojo), el arnés de balance con
  rangos-contrato (si cambias balance a propósito, recalibra los rangos en el mismo commit),
  la alarma de campo olvidado en la fusión de guardado, y concurrencia/anti-replay. **Bug real
  corregido en esta rama**: `/missions/claim` permitía replay de recompensas (inflando el
  ranking) y colar un pase falsificado; ahora reclama sobre la fusión con el guardado del
  servidor, con el pase despojado (commit 6c1f160).

- **INTEGRACIÓN (rama `integracion`, 2026-07-07)** — las 6 ramas de features fusionadas en
  orden de cadena, sin conflictos, con la suite completa (10 bloques, incluye la prueba de
  SISTEMA end-to-end) en verde, flags en valor seguro y auditoría de seguridad hecha. Informe
  completo (integración + seguridad, hallazgos priorizados): `INFORME-INTEGRACION.md`. Tag de
  respaldo `pre-integracion` sobre main; main sin tocar.

- **PERSONAL (rama `feature/personal`, 2026-07-07)** — empleados con nombre, cara pixel y
  rasgos: bolsa diaria determinista, fichaje con € del juego verificado en servidor (existencia
  server-owned re-derivable del id; asignaciones del cliente), rasgos como datos sobre las
  fuentes con la MISMA matriz en juego y cotas, migración camareros→empleados sin pérdida,
  misión 15 en ambos catálogos y efecto de evento candidato_legendario. Ver
  ARQUITECTURA-PERSONAL.md y HANDOFF-PERSONAL.md. OJO: `feature/talentos` NO existe en este
  repo aunque el encargo la mencionaba — sinergia dejada como gancho `descuento`.

- **TALENTOS (rama `feature/talentos`, 2026-07-07)** — el prestigio como árbol de decisiones:
  la Solera (×1+0.05/estrella) queda intacta como base (nadie empeora al migrar) y cada
  estrella es además un punto para 3 ramas lineales × 7 nodos (GRIFO/IMPERIO/BARRIO, datos en
  `Economia.TALENTOS`). Respec gratis en cada Reforma (gen++ en la fusión), autoridad
  server-side (sanearTalentos contra estrellas plausibles), cotas anti-cheat conscientes del
  build, y el capstone b7 conecta el gancho `descuento` de PERSONAL. Contrato de poder del
  árbol en la suite. Ver ARQUITECTURA-TALENTOS.md y HANDOFF-TALENTOS.md. (Con esto queda
  RESUELTO el misterio de la misión PERSONAL: los encargos llegaron desordenados.)

- **HORAS PUNTA (rama `feature/horas-punta`, 2026-07-07)** — ráfagas activas sin castigar al
  idle: horas punta deterministas por slot UTC (motor en economia.js, servidor las re-deriva),
  pedidos especiales con reclamo verificado y anti-replay (premio server-side al total
  autoritativo), cota refinada con FACTOR_PUNTA_COTA=1.5 (test explícito de no-falsos-
  positivos + rango del enforce recalibrado a mano: 2.448.000), misión 16 en ambos catálogos,
  efecto de evento puntas_largas, GRIFO compone dentro de la ráfaga. Debug: _forzarPunta().
  Ver ARQUITECTURA-HORAS-PUNTA.md y HANDOFF-HORAS-PUNTA.md.

- **RECETARIO (rama `feature/recetario`, 2026-07-07)** — 40 recetas coleccionables que se
  descubren jugando (condiciones verificables contra el guardado; server-owned al 100%, solo
  sella POST /recetario/descubrir), +2% al bar temático y +3% global por colección (techo
  ×1.126 ≤ contrato 1.15 en las cotas), libro 📖 con pistas "???", misión 17, efecto de evento
  regalo_receta y sinergia con horas punta vía pedidos.total. Ver ARQUITECTURA-RECETARIO.md y
  HANDOFF-RECETARIO.md.

- **VISITAS (rama `feature/visitas`, 2026-07-07)** — visitar la ciudad de un compañero de
  clan en solo-lectura: proyección pública por LISTA BLANCA con test anti-fuga (riesgo nº1),
  autorización mismo-clan server-side, propina diaria mutua de 2 gemas fijas (jamás dinero ni
  totalGanado) con PK+tope+transacción, me-gusta persistente sin ranking de ciudades, y modo
  visita con economía/guardado pausados. Ver ARQUITECTURA-VISITAS.md y HANDOFF-VISITAS.md.

- **SONIDO/JUICE (rama `feature/sonido-juice`, 2026-07-07)** — vida sensorial por síntesis:
  web/audio.js (motor Web Audio, 13 sonidos de la misma familia, cero archivos, opt-in tras el
  primer gesto, ambiente de bar OFF por defecto), Juice en efectos.js (números flotantes,
  partículas, confeti con tope+cola sobre un overlay z-index 900), y web/juice-registro.js (mapa
  ÚNICO evento→sonido+visual, tolerante a desconocidos). Ajustes en la Tienda (efectos/ambiente/
  volumen) persistentes en localStorage + state.ajustes (opcional, ts-merge). Ver
  ARQUITECTURA-SONIDO.md y HANDOFF-SONIDO.md.

- **BIENVENIDA DE VUELTA (rama `feature/bienvenida`, 2026-07-07)** — pantalla de regreso del
  idle: el cálculo offline queda INTACTO (extraído a regresoOffline(); el modal solo presenta
  el mismo `g` — shown === applied, verificado). web/bienvenida.js (lógica pura: debeMostrar con
  umbral 10min + guards de onboarding/preferencia, novedades sin spam capadas a 5). Modal con
  contador animado + líneas con deep-link (candidatos/misiones/racha/evento/clan/punta), sonido
  por el registro central, preferencia "Resumen al volver" en ajustes. Debug _simularAusencia(min).
  Ver ARQUITECTURA-BIENVENIDA.md y HANDOFF-BIENVENIDA.md.

## Próximas tareas (por prioridad)
1. El dueño: revisar la rama `integracion` — AHORA CON LAS 11 FEATURES (2ª ronda del
   2026-07-07: personal, talentos, horas-punta, recetario y visitas fusionadas encima, cero
   conflictos, 15 bloques en verde; ver INFORME-INTEGRACION.md §Segunda ronda) — promoverla a main
   cuando convenza, y hacer el push de todo a GitHub. Después: los hallazgos abiertos de la
   auditoría (caducidad de tokens de sesión, el trade-off del merge generoso con los aportes).
2. El dueño: revisar discrepancias de la autoridad económica (`npm run metricas`) y decidir el
   paso de `shadow` a `enforce` (HANDOFF-BACKEND.md).
3. Retomar el tutorial de onboarding cuando la estética del juego esté decidida.
4. Preparar despliegue seguro (HTTPS, Cloudflare Tunnel) y backups del archivo `data/imperio.db`.
5. Más adelante: Postgres para escala; push real (FCM); monetización real (AdMob/Billing/
   StoreKit + recibo del pase premium — TODOs en `web/monetizacion.js` y `src/routes/pase.js`).

## Cumplimiento
Guardamos emails → hay que tener política de privacidad y almacenamiento seguro. Endpoints de derechos
RGPD ya implementados. No es asesoría legal.
