# Arquitectura — Backend autoritativo de la economía

Diseño previo a la implementación (rama `feature/backend-autoritativo`, creada desde
`feature/ciudad-editable` porque el frontend versionado `web/` y el módulo compartido de
ciudad solo existen en esa línea). Objetivo: que el servidor pueda recalcular la economía por
sí mismo desde el `state` guardado y sea la fuente de la verdad del ranking, con transición
GRADUAL y REVERSIBLE (off → shadow → enforce), sin que ningún jugador pierda nada.

---

## 1. Fuente única de la economía (matar la duplicación)

Nuevo módulo canónico **`web/economia.js`** — mismo patrón dual que `ciudad-modelo.js`
(IIFE sobre `globalThis`, sin DOM ni node:sqlite):
- **Navegador**: `<script src="economia.js">` → global `Economia`. El juego deja de definir
  `G_UP`/`FUENTES`/`multPasivo`/tope offline/boost inline y los toma de ahí (alias).
- **Node**: `import '../../web/economia.js'` → `globalThis.Economia`. `src/lib/economySim.js`
  pasa a ser un ADAPTADOR fino que re-exporta del canónico con los mismos nombres de siempre
  (`missions.js`, `save.js` y el smoke no cambian sus imports).

Contenido canónico: `G_UP`, `FUENTES` (7 fuentes con cant/coste), `N_BARES`, `TRASPASO`,
prestigio (`multPasivo`, fórmula de estrellas por reforma), topes (`MAX_CLICS_POR_SEG`,
`MULT_BOOST_MAX`, `TOPE_OFFLINE_SEG` = 10 h), y el recálculo:
- `ingresoPasivoTotalPorSeg(bares)` — €/s reales de las mejoras guardadas.
- `techoIngresoPorSeg(state, historico)` — cota superior (pasivo + clics máx.) × prestigio × boost.
- `progresoPlausible(state, dtSeg)` — **nuevo, para la autoridad**: cuánto podría haber
  crecido `totalGanado` de verdad en `dtSeg`, contando el tope offline: si `dtSeg` supera una
  sesión razonable, el ingreso pasivo solo computa `min(dtSeg, techos por sesión)`… ver §2.

> Nota alcance: el catálogo de MISIONES sigue duplicado (juego ↔ `src/lib/missions.js`).
> Unificarlo usa el mismo patrón (módulo dual) pero es un refactor grande de la UI del juego;
> queda documentado como siguiente paso en HANDOFF-BACKEND.md, no se hace en esta tarea para
> no mezclar riesgos. La parte de misiones que SÍ toca economía (recompensas recalculables)
> ya usa economySim en el backend y pasará por el canónico automáticamente.

## 2. Recalculo del servidor: modelo

El servidor NO conoce el historial de ticks del cliente; trabaja con cotas por intervalo
entre guardados (`dt` = ahora − updated_at del jugador):

- **Cota vigente (legacy, ya en producción hoy)**: `anterior + techoIngresoPorSeg(state) × dt`
  — generosa: asume clics máximos y boost permanente. SE MANTIENE SIEMPRE (en todos los
  modos): quitarla sería una regresión.
- **Cota refinada (nueva)**: igual pero descontando lo que el juego NO da:
  `pasivo × min(dt, SESION_MAX + TOPE_OFFLINE_SEG)` + `clics × min(dt, SESION_MAX)` donde
  `SESION_MAX` (config, por defecto 8 h) acota el juego activo continuado entre guardados —
  con autosave cada 45 s, un dt de días significa que el jugador NO estaba jugando: el juego
  real solo le habría dado el tope offline de 10 h. El boost solo multiplica el tramo activo.
  Es una cota, no contabilidad exacta: sigue siendo generosa, pero ya no infinitamente.

Ambas usan la gracia del primer guardado que ya existe (`primerGuardadoGraciaSeg`, 48 h).

## 3. Máquina de estados del flag (`autoridadEconomia`)

Fuente del flag, por prioridad: 1) env `AUTORIDAD_ECONOMIA`, 2) `config/remota.json` →
`flags.autoridadEconomia` (editable EN CALIENTE, releído por petición — es el interruptor de
emergencia), 3) por defecto **`shadow`**.

| Modo | Cota legacy | Recalculo refinado | Efecto |
|---|---|---|---|
| `off` | ✅ se aplica | ❌ no se ejecuta | Comportamiento EXACTO de hoy. Es el ROLLBACK: si el recálculo nuevo diera problemas, `off` lo apaga sin desplegar nada. |
| `shadow` (defecto) | ✅ se aplica | ✅ se ejecuta y COMPARA | Registra cada discrepancia (tabla `discrepancias`: jugador, dt, Δ cliente, techo refinado, ratio) **sin rechazar ni recortar nada nuevo**. Para que el dueño valide el modelo con datos reales antes de imponerlo. |
| `enforce` | ✅ se aplica | ✅ SE IMPONE | `total = min(propuesto, cota legacy, cota refinada)`; se sigue registrando la discrepancia con `aplicado=1`. Nunca rechaza el guardado entero (recorta el número, el progreso de `state` se fusiona igual): un tramposo pierde el exceso, un legítimo no pierde jamás la partida. |

**El paso a `enforce` lo decide el dueño** tras revisar las discrepancias de shadow
(`node scripts/metricas.mjs`). Documentado en HANDOFF-BACKEND.md.

## 4. Qué es autoridad del servidor y qué sigue siendo del cliente

| Del SERVIDOR (valida/sella) | Del CLIENTE (se respeta) |
|---|---|
| `total_ganado` (el número del ranking) — no baja, cota legacy, y en enforce la refinada | Cosméticos: skins/temas poseídos y equipados |
| Estrellas plausibles (ya acotadas por `estrellasMaximasPlausibles`) | Preferencias: nombres de bares, idioma, mapa de ciudad |
| Recompensas recalculables de misiones (ya en `missions.js`) | Contadores de evento no recomputables (clics…) — confiados pero con recompensa fija y acotada |
| Fusión multi-dispositivo del `state` (mergeEstado) | El `dinero` mostrado en pantalla (es vista; el ranking no lo usa) |

## 5. Concurrencia y anti-replay

- `node:sqlite` (`DatabaseSync`) es SÍNCRONO y Node es de un solo hilo: el ciclo
  leer-fusionar-escribir de PUT /save no tiene `await` en medio, así que dos peticiones no se
  intercalan dentro del handler. Aún así se envuelve en **transacción BEGIN IMMEDIATE/COMMIT**
  (cinturón y tirantes: si mañana aparece un `await` o se migra de driver, sigue siendo atómico).
- **Anti-replay = fusión idempotente**: reenviar el mismo guardado N veces no cambia nada
  (máximo/unión por campo; los contadores de misión usan máximo, no suma — decisión ya
  tomada y documentada en mergeEstado.js). El `ts` del cliente solo desempata preferencias.
- Prueba nueva en smoke: dos PUT /save simultáneos (Promise.all) con estados divergentes del
  mismo jugador → el resultado final contiene el máximo/unión de ambos, sin pérdida ni duplicación.

## 6. Auth endurecida

- **Recuperación de contraseña**: `POST /password/olvidada {email}` → token aleatorio de un
  solo uso (se guarda su HASH sha256, nunca el token), caducidad 30 min, tabla nueva
  `password_resets`. Respuesta SIEMPRE 200 (sin revelar si el email existe).
  `POST /password/restablecer {token, password}` → valida hash+caducidad+un-solo-uso, cambia
  el hash scrypt y REVOCA todas las sesiones (tabla `tokens`) del jugador.
- **Transporte de email abstracto** (`src/lib/mailer.js`): interfaz `enviar({para,asunto,texto})`.
  La implementación por defecto NO envía: loguea el enlace (desarrollo). `createApp(db,{mailer})`
  lo acepta inyectado (los tests capturan el enlace así). TODO claro de dónde enchufar el
  proveedor real (decisión/credenciales del dueño).
- **Rate-limiting por endpoint sensible**: limitador extra para `/login`, `/register` y
  `/password/*` (config `rateAuthMax`/`rateAuthWindowMs`), además del global. Validación de
  entradas revisada en esos endpoints. Pruebas de 429 con una app de límite pequeño.

## 7. Migración y rollback

- **BD**: solo tablas NUEVAS (`discrepancias`, `password_resets`, `metricas_eventos`) con
  `CREATE TABLE IF NOT EXISTS` — una BD antigua migra sola al arrancar y una nueva nace igual;
  cero cambios en tablas existentes ⇒ sin riesgo para partidas.
- **Formato de guardado**: sin cambios (`state.v` sigue 4).
- **Rollback**: 1) `flags.autoridadEconomia:"off"` en `config/remota.json` (en caliente, sin
  reiniciar) desactiva todo el recálculo nuevo; 2) las tablas nuevas son inertes si nadie las
  escribe; 3) volver a la rama anterior no pierde datos (las tablas extra no molestan).
- El juego sigue funcionando como HTML suelto (file://): `economia.js` se carga como script,
  igual que i18n/ciudad-modelo.
