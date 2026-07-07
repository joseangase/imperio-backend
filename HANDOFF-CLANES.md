# HANDOFF — Clanes vivos (rama `feature/clanes`)

Trabajo autónomo del 2026-07-07. **Todo commiteado en `feature/clanes` (sobre
`feature/eventos-temporadas`) con `npm run smoke` en VERDE (suites de backend + ciudad +
live-ops + 37 pruebas nuevas de clanes). Sin fusionar a main.** Diseño: `ARQUITECTURA-CLANES.md`.

## (a) Qué se hizo y dónde

| Qué | Archivos |
|---|---|
| **Objetivo cooperativo semanal**: bote del clan (meta = 2500 × miembros × liga), aportes que GASTAN dinero en mano del state (jamás `totalGanado` → el ranking individual es intocable, probado), verificación 100% server-side, bono del 25% al cumplir la meta (una vez/semana, mutex por PK) | `src/lib/clanes.js`, `src/routes/clans.js`, `src/db.js` (clan_aportes, clan_bonos_semana) |
| **Concurrencia segura**: todo el ciclo leer-cobrar-sumar en UNA transacción `BEGIN IMMEDIATE`; probado con 10 aportes simultáneos (bote y carteras EXACTOS) | `src/routes/clans.js`, prueba en `test/clanes.mjs` |
| **Anti-abuso**: tope semanal por jugador (5.000 + 10% del total AUTORITATIVO de la BD, nunca del cliente), dinero del state verificado, cantidades enteras positivas, recompensas solo en gemas (cosmético) con anti-duplicado por PK | `src/lib/clanes.js`, `src/routes/clans.js` |
| **Ligas**: Bronce→Plata→Oro→Diamante, temporada mensual UTC, puntos = aportes + bonos, liquidación PEREZOSA con mutex en BD (sin cron; la dispara cualquier endpoint de clanes): ascienden ceil(20%) con puntos, descienden ceil(20%), historial por temporada | `src/lib/clanes.js` (veredictosDivision, liquidarTemporadaSiToca), `src/db.js` (ligas_historial, temporadas_liga) |
| **Recompensas de temporada**: ascendiste o top-3 de tu división → gemas (40+10×liga), una vez por jugador, ventana = la temporada siguiente | `src/routes/clans.js` (liga_recompensas) |
| **Ranking estacional**: `GET /clans-leaderboard?periodo=temporada[&liga=N]` (el acumulado de siempre sigue igual) | `src/routes/clans.js` |
| **Muro del clan (APAGADO por flag)**: publicar/leer/reportar con filtro básico es/en (leetspeak y letras separadas incluidos), 1 msg/30 s, solo miembros, auto-oculto a los 3 reportes (queda en BD para tu revisión). Los NOMBRES de clan pasan por el mismo filtro | `src/lib/filtroTexto.js`, `src/routes/clans.js`, `src/db.js` (clan_muro, muro_reportes) |
| **Migración sin pérdida**: clanes de BDs viejas (sin columnas de liga) entran en Bronce con sus datos intactos — probado con una BD vieja real en los tests | `src/db.js` (ALTER condicional), `test/clanes.mjs` |
| **UI mínima**: sección "🍻 Mi clan" en el modal de Ranking (división, bote con barra, aportar, premio semanal, liga por temporada; crear/unirse si no tienes clan) | `web/imperio-de-bares.html`, `web/i18n/es.js`/`en.js` |

## (b) Cómo probar

Backend: `npm start`. Juego: `python3 -m http.server 8124 --directory web` →
`http://localhost:8124/imperio-de-bares.html` (recarga 2 veces tras cambiar de rama, por el SW).

- **Objetivo cooperativo**: crea cuenta → botón 🏆 (Ranking) → "🍻 Mi clan" → crea un clan →
  aporta desde el campo de € (verás bajar tu dinero del HUD: lo cobra el servidor). Con 1
  miembro la meta es 2.500€: al pasarla aparece "🎁 ¡Meta cumplida!" → Reclamar (+💎).
  Reintenta reclamar: `ya_reclamada`.
- **Anti-abuso**: intenta aportar más de lo que tienes (`dinero_insuficiente`) o más de
  5.000+10% de tu total ganado en una semana (`tope_semanal`). Con curl es directo:
  `curl -X POST localhost:3000/api/clans/aportar -H "authorization: Bearer TOKEN" -H "content-type: application/json" -d '{"cantidad":999999}'`.
- **Ligas**: la temporada es el mes natural. Para verlo sin esperar: en la BD,
  `UPDATE clans SET temporada='2026-06'` y toca cualquier endpoint de clanes → liquidación
  (historial en `ligas_historial`, ligas nuevas, puntos a 0). Las 37 pruebas de
  `test/clanes.mjs` cubren ascenso/descenso/cupos exactos.
- **Concurrencia**: `npm run smoke` (prueba de 10 aportes simultáneos con sumas exactas).

## (c) Muro: cómo activarlo cuando TÚ decidas ⚠️

1. **Decisiones que te quedan ANTES de activar** (documentadas, no tomadas por mí):
   - Política de moderación: qué se permite, sanciones, quién revisa los mensajes ocultos
     (están en la tabla `clan_muro` con `oculto=1`) y los reportes.
   - Si la lista del filtro básico (`src/lib/filtroTexto.js`) te vale como primera barrera o
     quieres ampliarla/sustituirla. Es DELIBERADAMENTE corta y flagrante.
   - Si el umbral de auto-ocultado (3 reportes) y el ritmo (1 msg/30 s) te encajan.
2. **Activar**: edita `config/remota.json` → `"muroClanActivo": true` → guarda (en caliente,
   sin reiniciar). Apagar = volver a `false` (también en caliente, para emergencias).
3. La UI del juego NO pinta el muro todavía (a propósito): cuando lo actives, pide la vista
   y se añade en una tarde — el backend está completo y probado.

## (d) Pendientes que dependen de TI (por prioridad)

1. **Push a GitHub y revisión de la cadena**: `feature/publicacion` → `feature/ciudad-editable`
   → `feature/backend-autoritativo` → `feature/eventos-temporadas` → `feature/clanes`.
2. **Decisión del muro** (ver (c)): política + activar cuando quieras + pedir la UI.
3. **Ajuste de números si lo ves necesario** tras el primer mes real: meta semanal
   (2500×miembros×liga), tope de aporte (5000+10%), cupo de ascenso (20%), premios en gemas —
   todos viven en `src/lib/clanes.js` con nombres claros.
4. (Futuro) Membresía histórica de clanes si quieres recompensas de temporada exactas aunque
   el jugador cambie de clan justo al cierre (limitación documentada en ARQUITECTURA §3).

## Qué NO se ha tocado
Ranking individual por euros GANADOS (probado intacto tras aportar), gemas solo cosméticos,
tutorial (EN PAUSA), main, claves. La autoridad económica sigue en `shadow`.
