# HANDOFF — Backend autoritativo de la economía (rama `feature/backend-autoritativo`)

Trabajo autónomo del 2026-07-07. **Todo commiteado (rama creada desde `feature/ciudad-editable`)
con `npm run smoke` en VERDE (~95 aserciones backend + 8 de ciudad). El flag de autoridad queda
en `shadow` (por defecto): NADIE nota ningún cambio, el servidor solo observa y registra.
Sin fusionar a main.** Diseño completo en `ARQUITECTURA-BACKEND.md` (primer commit).

## (a) Qué se hizo y dónde

| Qué | Archivos |
|---|---|
| **Fuente única de la economía** (adiós a la duplicación): G_UP, FUENTES, TRASPASO, prestigio, topes y el recálculo desde `state`, compartidos por el juego (`<script>`) y el backend (import) | `web/economia.js` (canónico) · `src/lib/economySim.js` (ahora adaptador fino) · el juego usa `Economia.*` |
| **Cota REFINADA** `progresoPlausible(state, dt)`: cuánto pudo crecer `totalGanado` DE VERDAD (sesión activa ≤8 h con clics+boost, + tope offline de 10 h de pasivo) — la legacy de siempre se mantiene en todos los modos | `web/economia.js` |
| **Autoridad off/shadow/enforce en PUT /save** (shadow por defecto; el primer guardado conserva su gracia y no se juzga; enforce recorta el número pero JAMÁS rechaza el guardado: el progreso del state se fusiona igual) | `src/lib/autoridad.js`, `src/routes/save.js`, `config/remota.json` (flags.autoridadEconomia) |
| **Registro de discrepancias** (shadow/enforce) + contadores diarios | `src/db.js` (tablas `discrepancias`, `metricas_eventos` — `CREATE IF NOT EXISTS`, migra sola sin tocar datos) |
| **Recuperación de contraseña** con código de un solo uso (hash sha256 en BD, caduca 30 min, revoca TODAS las sesiones al usarse) y **transporte de email abstracto** que NO envía (loguea; inyectable en tests) | `src/routes/accounts.js` (`/password/olvidada`, `/password/restablecer`), `src/lib/mailer.js`, tabla `password_resets` |
| **Rate limit extra** para `/login`, `/register`, `/password/*` + JSON malformado = 400 (no 500) | `src/server.js`, `src/config.js` (RATE_AUTH_*) |
| **Concurrencia**: transacción `BEGIN IMMEDIATE` en todo el ciclo leer-fusionar-escribir de /save; anti-replay = fusión idempotente | `src/db.js` (`enTransaccion`), `src/routes/save.js` |
| **Observabilidad**: `npm run metricas` (jugadores, guardados/día, discrepancias con ratios y top jugadores, errores 5xx) | `scripts/metricas.mjs` |
| **Pruebas** (~26 nuevas): modos off/shadow/enforce, gracia, guardado legítimo sin falsos positivos, flujo completo del reset de contraseña, 429, guardados simultáneos y replay | `test/smoke.mjs` |

## (b) Cómo probar cada cosa

- **Todo**: `npm run smoke` (verde, incluye ciudad).
- **Shadow en vivo**: `npm start`, juega y guarda normal → nada cambia para el jugador. Si un
  cliente reclama más de lo plausible, aparece en `npm run metricas` (sección Discrepancias).
- **Ver discrepancias**: `npm run metricas` — ratio ≈1 significa que el modelo del servidor casi
  cuadra con lo real; ratios altos son reclamos imposibles. También muestra jugadores con más
  avisos y las últimas 5 con detalle.
- **Probar enforce sin tocar nada** (solo en local): `AUTORIDAD_ECONOMIA=enforce npm start` y
  reproduce un reclamo imposible → el guardado responde `flag: "recortado_por_autoridad"`.
- **Reset de contraseña en desarrollo**: `POST /api/password/olvidada {email}` → el "email" sale
  por la CONSOLA del servidor (transporte de desarrollo); copia el código y
  `POST /api/password/restablecer {token, password}`. Las sesiones antiguas quedan revocadas.
- **Rate limit**: martillea `POST /api/login` (>50 en 15 min) → 429.

## (c) Los pasos EXACTOS para pasar a "enforce" (cuando TÚ decidas)

1. Deja el servidor en `shadow` (como está) durante un periodo con tráfico real (1–2 semanas).
2. Revisa `npm run metricas`:
   - **Si hay discrepancias con ratio < ~1.5 de jugadores normales** → el modelo está apretando
     de más; dímelo antes de imponerlo (se ajusta `SESION_MAX_SEG`/topes en `web/economia.js`).
   - **Si solo hay ratios altos (×5, ×100…) y pocos jugadores** → es trampa clara; adelante.
3. Activa enforce EN CALIENTE: edita `config/remota.json` →
   `"flags": { "autoridadEconomia": "enforce" }` y guarda (sin reiniciar). O por entorno:
   `AUTORIDAD_ECONOMIA=enforce` (la env manda sobre el JSON).
4. Vigila `npm run metricas` los primeros días (las discrepancias pasarán a `APLICADA`).
5. **Rollback en cualquier momento**: pon el flag en `"shadow"` (deja de recortar) o `"off"`
   (apaga hasta el recálculo). En caliente, sin desplegar nada. Ningún dato se pierde en ningún
   modo: solo se recorta el número del ranking hacia lo plausible, nunca el progreso guardado.

## (d) Pendientes que dependen de TI (por prioridad)

1. **Revisar/fusionar las ramas en orden**: `feature/publicacion` → `feature/ciudad-editable` →
   `feature/backend-autoritativo` (cada una va encima de la anterior). Y el push a GitHub.
2. **Decisión de enforce** (pasos arriba) tras un periodo en shadow con tráfico real.
3. **Proveedor de email real** para el reset de contraseña: elegir servicio (Resend/Postmark/
   SES/SMTP), credenciales en `.env` (placeholders listos) e implementar `mailerReal` en
   `src/lib/mailer.js` (TODO marcado). El flujo ya funciona entero; solo falta el transporte.
4. **Producción** (HTTPS/Cloudflare Tunnel, backups de `data/imperio.db`) — sin cambios aquí,
   sigue pendiente de antes; la migración real la supervisas tú.
5. (Documentado, no urgente) El catálogo de MISIONES sigue duplicado juego↔backend; el patrón
   para unificarlo es el mismo que `economia.js` (módulo dual). Las recompensas recalculables
   ya pasan por el canónico vía economySim.

## Qué NO se ha tocado
Formato de guardado (state.v sigue 4), tablas existentes de la BD, el tutorial (EN PAUSA),
gemas=solo cosméticos, ranking por euros GANADOS. Ninguna clave/secreto real.
