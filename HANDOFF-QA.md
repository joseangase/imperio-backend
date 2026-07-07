# HANDOFF — Suite de calidad (rama `feature/qa-suite`)

Trabajo autónomo del 2026-07-07. **Suite entera en VERDE (9 bloques, ~150 aserciones),
commiteada en `feature/qa-suite` (sobre `feature/clanes`, la punta de la cadena — por eso NO
hay tests "saltados": todas las features existen en esta rama). Sin fusionar a main.**

## Cómo ejecutarla
```bash
npm run smoke                                     # los 9 bloques (mismo gate de siempre)
node --experimental-sqlite test/duplicacion.mjs   # un bloque suelto, el que sea
```
En CI corre entera en cada push/PR (workflow actualizado); en rojo si CUALQUIER bloque falla.

## Qué cubre cada bloque (y por qué existe)

| Bloque | Cubre | El fallo sutil que atrapa |
|---|---|---|
| `smoke.mjs` (ya existía) | API E2E completa | regresiones funcionales |
| `duplicacion.mjs` | **Guardia del talón de Aquiles**: extrae la sección de misiones del HTML, la EJECUTA con node:vm y la compara contra `src/lib/missions.js` (rotación en 400 fechas, objetivos/recompensas en 672 combinaciones); el HTML debe consumir `Economia.*` sin re-definir fórmulas; `economySim.js` debe re-exportar el canónico con identidad exacta; defectos CFG cliente = servidor | tocar una fórmula en un solo lado y que juego y servidor calculen distinto |
| `balance.mjs` | Simulador determinista de un jugador razonable con las fórmulas canónicas; hitos con rangos-contrato: bar 2 en 2–25 min (hoy 4.6), bar 5 en 15 min–3 h (hoy 31 min), bar 10 en 2 h–2 días (hoy 16.8 h), 1ª estrella alcanzable en 1–30 min (hoy 2.8) | un cambio "pequeño" de balance que vuelve el juego trivial o imposible. Si cambias balance A PROPÓSITO: recalibra los rangos en el mismo commit |
| `migracion.mjs` | Fixtures de las 3 épocas del formato de guardado contra la API; BD con el esquema de la primera versión + datos → `migrate()` sin pérdida; **alarma de campo olvidado** (parsea `serializarEstado()` del HTML y falla si el juego serializa un campo que la fusión no contempla) | el modo de pérdida silenciosa más peligroso: añadir un campo al juego y olvidar `mergeEstado.js` |
| `concurrencia.mjs` | 8 guardados simultáneos divergentes (máximo/unión, nada pisado); doble disparo y replay de reclamos de misión; XP del pase una sola vez; pase falsificado ignorado; doble reclamo del pase | duplicación de recompensas y corrupción multi-dispositivo |
| `ciudad.mjs` (ampliado) | + casos límite: mapa sin decorado, densidad máxima de árboles (602 props), bar pegado al borde, sellado detectado señalando exactamente al bar | mapas de jugador que dejan bares inalcanzables |
| `eventos.mjs` (ya existía) | live-ops y pase | — |
| `clanes.mjs` (ya existía) | clanes, aportes concurrentes, ligas | — |
| `seguridad.mjs` | Escáner de secretos (AWS/GitHub/Slack/API/PEM/JWT + contraseñas literales en producción; fixtures de test excluidas); `.env` en .gitignore; `npm audit --omit=dev` fallando con high/critical (sin red se omite con aviso; en CI corre) | subir una clave real por accidente; dependencia vulnerable |

## 🐛 BUGS REALES encontrados (y corregidos, con la prueba en rojo→verde)

**`POST /missions/claim` era vulnerable a replay y a falsificación de pase** (commit
`6c1f160`, verificado en rojo sin el fix): reclamaba sobre el `state` del cliente tal cual y
lo persistía sin fusionar con el guardado del servidor. Un cliente (o una carrera de dos
peticiones simultáneas) podía **cobrar la misma misión varias veces reenviando un state viejo**
— inflando el `totalGanado` del ranking — y colar un `pase` premium falsificado saltándose el
strip de `/save`. Arreglo: el reclamo se evalúa sobre `fusionarEstados(guardado_servidor,
state_cliente)` con el `pase` eliminado del state entrante (propiedad del servidor). Es el
mismo principio de autoridad del servidor del resto del proyecto, aplicado a la ruta que se
había quedado atrás.

Además, dos hallazgos menores sin cambio de lógica: los rangos del arnés destaparon que la
1ª estrella es alcanzable en ~2.8 min (es el diseño actual: umbral 10.000€ — queda ahora como
contrato explícito), y el filtro de texto de clanes pilla también "f u c k" con separadores
(comportamiento correcto que el test inicial asumía mal).

## Tests "saltados"
Ninguno. La rama nace de la punta de la cadena (`feature/clanes`), así que ciudad, live-ops,
clanes y autoridad están presentes y sus bloques corren de verdad. Si fusionas las ramas en
otro orden, los bloques de features aún no fusionadas fallarán al importar — el orden de
fusión recomendado sigue siendo el de la cadena (ver CLAUDE.md).

## Pendientes que dependen de ti
1. Push a GitHub de la cadena entera y revisión/fusión en orden (esta rama la última).
2. Decidir si `npm audit` debe correr también con dependencias de desarrollo (hoy: solo
   producción, deliberadamente — menos ruido).
3. Los rangos-contrato de `balance.mjs` son tuyos: si un día cambias el balance a propósito,
   recalibra los rangos en el mismo commit (el test te lo recordará poniéndose rojo).
