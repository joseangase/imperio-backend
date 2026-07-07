# HANDOFF — TALENTOS: el prestigio como árbol de decisiones (rama `feature/talentos`)

Trabajo autónomo del 2026-07-07. **Suite completa en VERDE (12 bloques; el de talentos con 17
aserciones). Sin fusionar a main.** Diseño en `ARQUITECTURA-TALENTOS.md`.

> Nota de cadena: la rama nace de `feature/personal` (la punta real) — el encargo decía
> "integracion o main", pero eso habría descartado la cadena y el gancho `descuento` que
> personal dejó esperando (y que el capstone b7 conecta por fin). El misterio de la misión
> anterior queda resuelto: los encargos llegaron desordenados.

## Qué hay

| Pieza | Dónde |
|---|---|
| **Transición del multiplicador plano**: la Solera (×1+0,05/estrella) queda INTACTA como base intrínseca y cada estrella es ADEMÁS un punto de talento → migración trivialmente segura (nadie empeora, testeado con fixture de 7 estrellas) | `web/economia.js`, test |
| **3 ramas lineales × 7 nodos** (GRIFO clic / IMPERIO pasivo+offline / BARRIO descuentos), costes 1/1/2/2/3/3/5 (17/rama, 51 total: elegir importa), capstones que definen builds | `Economia.TALENTOS` (datos, no código) |
| **Autoridad**: `sanearTalentos` recorta al prefijo válido cuyo coste cabe en las estrellas PLAUSIBLES — el cliente no puede inventarse nodos (probado con árbol inflado de 34 pts y 7 estrellas) | `/save` + `web/economia.js` |
| **Cotas anti-cheat conscientes**: un build legítimo de IMPERIO sube el techo (cero falsos positivos en shadow); uno falsificado no lo infla | `techoIngresoPorSeg` / `progresoPlausible` |
| **Respec gratis en CADA Reforma** (nunca de pago): puntos de vuelta y `gen`++; la fusión multi-dispositivo respeta el gen más alto entero y hace unión a gen igual | `hacerReforma`, `mergeEstado.js` |
| **Efectos en el bucle real** (solo vía economia.js): clic, pasivo, auto, coste de mejoras, traspasos (precio y cobro), tope offline, duración del boost, intervalo de gemas y **fichajes de Personal con −25% (b7) también en el servidor** | juego + `routes/personal.js` |
| **UI**: el modal ⭐ (La Reforma) incorpora el árbol — nodos con nombre/descripción/coste, ✔/comprable/🔒, confirmación y contador de puntos. i18n es/en de los 21 nodos | juego + i18n |
| **Contrato de poder del árbol** (nuevo, en la suite): pasivo ≤×1,80 · auto ≤×1,30 · clic ≤×9 · offline extra ≤12 h · descuentos acotados · coste total = 51 — inflar un nodo pone la suite en rojo | `test/talentos.mjs` |

## Balance: decisiones y rangos
**Los rangos-contrato de `test/balance.mjs` NO se movieron** (verificado en verde): la
simulación-contrato mide la partida ANTES de la primera Reforma, donde el árbol no existe.
Lo que sí cambia el juego medio/tardío queda acotado por el contrato de poder de arriba.
Presupuesto elegido: GRIFO completo ≈ clic ×8,8 (el clic es la parte menor del ingreso tardío),
IMPERIO ≈ pasivo ×1,74 + auto ×1,25 + offline hasta 22 h, BARRIO ≈ traspasos ×0,57 · mejoras
×0,81 · fichajes ×0,75. Para re-balancear: tocar `Economia.TALENTOS` y el contrato EN EL MISMO
COMMIT (el test te obliga).

## Cómo probar (2 min) + build de ejemplo
Servidores de siempre → recarga 2 veces (SW v8). En consola: `estrellas=12; recalcularTalentos()`
→ botón ⭐ → bajo la Reforma está el árbol con "Puntos: 12 libres de 12".
- **Build clicker**: compra g1→g4 (6 pts) y mide `porClic(DEF_BARES[0])` antes/después (×2,9).
- **Build idle**: i1→i4 → el HUD €/s sube ~21% y el auto un 25% extra; el tope offline pasa a 12 h.
- **Build barrio**: b1→b2 → el traspaso del siguiente bar y las mejoras salen más baratos en el panel.
- **Respec**: consigue reformar (totalRun alto) → tras la Reforma, puntos de vuelta y build nuevo.
- Autoridad: intenta `talentos={gen:0,gastados:['g7']}; guardarNube()` → el servidor lo devuelve vacío.

## Pendientes tuyos
1. Revisar/fusionar (encima de `feature/personal`). 2. Ajustes de sabor de nombres/números de
nodos si quieres (todo en `Economia.TALENTOS` + i18n). 3. Si algún día quieres un 4º rama o
nodos ramificados (no lineales), `sanearTalentos` es el único sitio que impone la linealidad.
