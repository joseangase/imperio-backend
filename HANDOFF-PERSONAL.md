# HANDOFF — PERSONAL: empleados con nombre, cara y rasgos (rama `feature/personal`)

Trabajo autónomo del 2026-07-07. **Suite completa en VERDE (11 bloques; el de personal con 30
aserciones). Sin fusionar a main.**

> ⚠️ **`feature/talentos` NO existe en este repo** (el encargo pedía nacer de ella y leer
> ARQUITECTURA-TALENTOS.md; verificado: cero rastro en ramas/historial/archivos). La rama nace
> de `integracion` y la sinergia quedó como GANCHO desacoplado (parámetro `descuento` en
> `Personal.costeFichaje`) — si esa rama existe en otra máquina, encaja sin tocar nada.

## Qué hay (diseño completo en ARQUITECTURA-PERSONAL.md)

| Pieza | Dónde |
|---|---|
| Modelo canónico (navegador+Node): bolsa diaria determinista de 4 candidatos (+5º slot solo-evento), rareza 74/22/4, rasgos como datos sobre las fuentes (+8/15/25% +2/nivel por antigüedad, contra −5%), TODO re-derivable del id | `web/personal.js` |
| Retrato pixel componible por código (4 pieles × 6 pelos × 3 formas × 4 accesorios × 6 camisas) | `web/efectos.js` (`dibujarRetrato`) |
| Fórmulas con multiplicadores de plantilla — la MISMA matriz alimenta juego y cotas anti-cheat (una plantilla falsa NO infla el techo: solo cuenta la autorizada) | `web/economia.js` (+ save.js) |
| Fichaje verificado (coste re-derivado 500/2.500/12.000 × 1+0,5·tierMax en € DEL JUEGO — jamás gemas/dinero real), huecos = 1+nivel auto (máx 3) + banquillo 2, anti-replay | `src/routes/personal.js` |
| Saneado en /save (existencia = servidor; del cliente solo asignaciones/despidos de ids legítimos), lápidas de despido, fusión unión+preferencia por ts, antigüedad = mínimo | `src/routes/save.js`, `src/lib/mergeEstado.js` |
| Migración: partidas con camarero ≥1 reciben su "camarero de toda la vida" (mig-*, re-derivable) asignado a su bar — producción estrictamente ≥ (probado 20,0→21,3 €/s) | `web/personal.js` (`migrarPlantilla`, cliente Y servidor) |
| UI: botón "👨‍🍳 Personal" en el panel del bar (plantilla, asignar/banquillo, despedir con confirmación sin reembolso) + "Candidatos de hoy" con retratos | juego + i18n es/en |
| Misión 15 "Ficha a un empleado" en LOS DOS catálogos + efecto de evento `candidato_legendario` (5º slot garantizado; clientes viejos lo ignoran) | `src/lib/missions.js`, HTML, `src/lib/eventos.js` |
| Pruebas (30): determinismo, pesos honestos medidos, fichaje válido/inválido/replay, falsificación descartada, lápidas anti-resurrección, cotas con plantilla, migración local y vía API, misión 15 y evento | `test/personal.mjs` (bloque 9 de la suite) |

## Cómo probar (2 min)
`npm start` + `python3 -m http.server 8124 --directory web` → `http://localhost:8124/imperio-de-bares.html`
(recarga 2 veces por el service worker). Crea cuenta → entra en Bar Paco → **👨‍🍳 Personal** →
"Candidatos de hoy" → ficha (verás bajar tu dinero: lo cobra el SERVIDOR) → "Aquí" para
asignarlo → el ritmo €/s sube exactamente su rasgo. Despedir pide confirmación y no reembolsa.
Bolsa nueva cada día UTC. Evento legendario: pon en `config/eventos.json` un evento activo con
`"efectos":[{"tipo":"candidato_legendario"}]` → la bolsa muestra un 5º candidato ★.

## Números elegidos (y por qué) — recalibrables en ARQUITECTURA-PERSONAL.md §10
Pesos 74/22/4 (legendario ≈ 1 cada 6 días de bolsa) · rasgo máx +33% a UNA fuente de UN bar
(legendario nv.5: notable sin romper la curva — el arnés de balance sigue en verde SIN tocar
rangos porque la simulación base no ficha: los empleados solo aceleran el juego medio) ·
coste que escala con tierMax (fichar nunca es trivial) · huecos ligados al auto-camarero.

## Pendientes tuyos
1. Revisar/fusionar (va encima de `integracion`). 2. Decidir si `feature/talentos` existe en
algún sitio y conectar el `descuento`. 3. El retrato en la escena interior del bar cuando esa
fase exista (hoy: retratos en el modal; el gancho `dibujarRetrato` ya es reutilizable).
4. Si algún día quieres re-balancear rasgos/costes: `web/personal.js` (catálogos) y §10.
