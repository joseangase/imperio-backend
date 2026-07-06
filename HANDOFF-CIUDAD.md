# HANDOFF — Ciudad viva y editable (rama `feature/ciudad-editable`)

Trabajo autónomo del 2026-07-06. **Todo commiteado en `feature/ciudad-editable` (creada desde
`feature/publicacion`, porque el frontend versionado `web/` solo existe ahí) con `npm run smoke`
en VERDE (70 aserciones backend + 8 del modelo de ciudad). Sin fusionar a main: revísala tú.**

El diseño completo está en `ARQUITECTURA-CIUDAD.md` (fue el primer commit). Resumen de qué hay:

## (a) Qué se hizo y en qué archivos

| Qué | Archivos |
|---|---|
| **Modelo de mapa data-driven** (lógica pura, sin DOM): terreno como strings, bares = SOLO colocación `{x,y,puerta}` (el índice es el vínculo con la identidad económica, que NO se toca), deco con huellas/bloqueo declarados, colisión derivada, BFS de transitabilidad, mapa por defecto (manzanas 6×5, barrio barato junto al spawn → élite en la esquina opuesta) | `web/ciudad-modelo.js` (corre en navegador Y bajo Node) |
| **`state.mapa` + migración sin pérdida**: partidas viejas sin mapa reciben el mapa por defecto conservando TODO (probado con un guardado v4 real); `state.v` sigue en 4 (campo opcional, cliente viejo lo ignora) | `web/imperio-de-bares.html` (serializar/aplicarEstado, aplicarMapa, recargarCiudad) |
| **Fusión multi-dispositivo**: el mapa es PREFERENCIA por `ts` (gana entero el más reciente; nunca se mezclan dos mapas) | `src/lib/mergeEstado.js` + 3 pruebas en `test/smoke.mjs` |
| **Renderer por capas**: caché offscreen de lo estático (solo se redibuja al cambiar el mapa), capa dinámica (día/noche, halos, toldos, humo, peatones, jugador), overlay del editor. Cámara con clamping (sigue al jugador; libre en el editor) | `web/imperio-de-bares.html` |
| **Proveedor de arte INTERCAMBIABLE**: edificios con volumen (sombra lateral, cornisa saliente, bisel), planta baja con escaparate, ventanas con marco+cristal 2 tonos+reflejo, persianas al cerrar, 4 plantillas de casa, asfalto con ruido+carriles, pasos de cebra en las puertas, aceras con bordillo, sombras elípticas | `web/ciudad-arte.js` (contrato en ARQUITECTURA-CIUDAD.md §4) |
| **Efectos reutilizables** (los usará la fase de interiores): pulso, resplandor, humo por fuentes, dibujarPersona, colores | `web/efectos.js` |
| **Validación de transitabilidad como test**: mapa por defecto 20/20 alcanzable, aislar una puerta se detecta y se señala el bar, solapes rechazados, mover un bar legal sigue válido | `test/ciudad.mjs`, integrado en `npm run smoke` |
| **EDITOR dentro del juego** (botón 🏗️ del HUD): pintar terreno, colocar/quitar props y casas, mover bares y su puerta, snapping+fantasma, deshacer/rehacer, y al guardar BFS que NO deja guardar si un bar queda aislado (nombra cuáles) | `web/imperio-de-bares.html` (sección EDITOR) + i18n es/en |
| Compartir mapas en público | **SOLO DISEÑO** en `ARQUITECTURA-CIUDAD.md` §7 (endpoints + moderación) — sin implementar, requiere tus decisiones |

## (b) Cómo probar

Sirve la web (`python3 -m http.server 8124 --directory web`) y abre
`http://localhost:8124/imperio-de-bares.html` (con `npm start` si quieres nube). Tras cambiar de
rama, recarga DOS veces (el service worker sirve caché y actualiza de fondo).

1. **Editor**: botón 🏗️ del HUD. Pinta terreno arrastrando; flechas/dpad mueven la cámara.
2. **Mover un bar**: herramienta 🚚 → toca un bar (queda "en la mano", fantasma verde/rojo) →
   toca un hueco libre. La puerta se cambia con 🚪 tocando el borde inferior del bar.
3. **Intentar aislar un bar**: con 🌳 rodea la puerta de un bar y dale a 💾 → verás
   "⚠️ No se puede guardar: quedarían sin camino …" con los nombres. Quita árboles (🧽 o ↩️)
   y guarda: "✔ Ciudad guardada".
4. **Día/noche**: tecla `n` acelera el ciclo ×40 (otra vez `n` para volver). De noche: farolas
   con halo y ventanas de bares abiertos encendidas.
5. **Partida antigua no pierde nada**: en la consola,
   `aplicarEstado({v:4,dinero:5555,gemas:77,estrellas:3,totalGanado:99999,bares:[{ab:true,n:[2,0,0,0,0,0,0]}]})`
   → dinero/gemas/estrellas/niveles intactos y ciudad por defecto transitable (20/20 en consola).
6. **Tests**: `npm run smoke` (incluye los 8 del modelo de ciudad al final).

## (c) Pendientes que dependen de TI (por prioridad)

1. **Revisar y fusionar** `feature/publicacion` y luego `feature/ciudad-editable` (va encima).
   Y el push a GitHub de todas las ramas (sigue pendiente; sin credenciales aquí).
2. **Dirección de arte definitiva**: el proveedor por código ya da volumen/detalle, pero si
   quieres el salto a tileset dibujado (p. ej. Kenney, CC0), hay que ELEGIR tileset y licencia.
   Con el contrato de `ciudad-arte.js` es enchufable sin tocar el juego (y el código queda de
   fallback). Decisión tuya — no integré ninguno.
3. **Compartir mapas en público**: el diseño (endpoints, estados, cola de revisión, reportes,
   límites) está en ARQUITECTURA-CIUDAD.md §7. Antes de implementarlo debes decidir: criterio
   de aprobación, quién modera, umbral de reportes, y si hay ranking de mapas. NO lo actives
   sin moderación.
4. (Menor) El editor en móvil muy pequeño: la barra de herramientas envuelve a 2 filas; si
   quieres una UI más compacta (desplegable), dilo y se hace.

## Qué NO se ha tocado
Economía/temática/estado de bares, tutorial (EN PAUSA), claves/secretos, main.
