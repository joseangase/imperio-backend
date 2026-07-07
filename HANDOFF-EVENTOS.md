# HANDOFF — Live-ops: eventos, temporadas y pase (rama `feature/eventos-temporadas`)

Trabajo autónomo del 2026-07-07. **Todo commiteado en `feature/eventos-temporadas` (creada desde
`feature/backend-autoritativo`) con `npm run smoke` en VERDE (backend + ciudad + 29 pruebas
nuevas de live-ops). Sin fusionar a main.** Diseño completo: `ARQUITECTURA-EVENTOS.md`.

## (a) Qué se hizo y dónde

| Qué | Archivos |
|---|---|
| **Lenguaje de eventos** (5 tipos de efecto acotados y validados; entradas malas se descartan una a una con aviso, nunca 500; recompensas SOLO cosméticas — euros rechazados por el validador) | `src/lib/eventos.js`, plantilla en `config/eventos.json` |
| **GET /api/eventos** (público): activos + próximos + temporada, releyendo el archivo EN CALIENTE; incluye el reloj del servidor para la cuenta atrás | `src/routes/eventos.js` |
| **Pase de temporada verificado en servidor**: XP solo lo concede el servidor (hook en `/missions/claim` + `/pase/mision` recalculando la clase contra el state guardado); `/pase/reclamar` free/premium con anti-duplicado y gracia de 3 días; `/pase/premium` stub | `src/lib/pase.js`, `src/routes/pase.js`, `src/routes/missions.js` |
| **Blindajes**: `/save` ignora cualquier `state.pase` del cliente (premium/XP falsificados no entran por la fusión); el pase se fusiona multi-dispositivo sin retroceder (xp máx, reclamos unión, premium OR) | `src/routes/save.js`, `src/lib/mergeEstado.js` |
| **Cotas anti-cheat × eventos**: `mult_ingresos` entra en las cotas del servidor (legacy y refinada) como DATO del mismo JSON — sin fórmula duplicada | `web/economia.js` (param `multEvento`), `src/routes/save.js` |
| **Cliente genérico**: intérprete que aplica efectos leyendo SOLO el JSON (tipos desconocidos se ignoran → compat hacia delante), banner del HUD con cuenta atrás (reloj del servidor), modal del pase (XP, misiones de evento, niveles free/premium), descuentos en Tienda/Decorar, regalo diario, bares tematizados | `web/imperio-de-bares.html` (sección LIVE-OPS), `web/monetizacion.js` (producto `pase_premium`), `web/i18n/es.js`/`en.js` |
| **Pruebas** (29, en `npm run smoke`): validación del lenguaje, activación/caducidad deterministas, API en caliente, pase completo (sin XP → no; verificado → sí; duplicados → no; premium gating; pase falsificado → ignorado), enforce×evento | `test/eventos.mjs` |

## (b) Cómo lanzar un evento de PRUEBA (sin re-publicar nada)

1. Edita `config/eventos.json`: en `eventos[0]` y/o `temporada`, pon `inicio` en el pasado y
   `fin` en el futuro (formato ISO, p. ej. `"2026-07-07T00:00:00Z"` → `"2026-07-20T00:00:00Z"`).
2. Guarda. Ya está: el servidor lo relee en cada petición (`curl localhost:3000/api/eventos`).
3. Abre el juego (servido por http con el backend arrancado): verás el banner con la cuenta
   atrás, el ×1.5 en el HUD, los bares en el color del evento y el descuento en la Tienda.
   Clic en el banner → pase de temporada.
4. Para pararlo: vuelve a poner las fechas en el pasado (la plantilla se entrega caducada).

Tipos de efecto y límites: tabla en `ARQUITECTURA-EVENTOS.md` §1. Si escribes algo mal, ese
evento se descarta solo y el motivo sale en la consola del servidor.

## (c) Cómo probar el pase

1. Con temporada activa (paso b), juega con una cuenta conectada.
2. XP: reclama misiones diarias (+10) / semanales (+25) en 📋, o la misión del evento en el
   modal del pase (el servidor recalcula el objetivo desde tu partida guardada: si no llegas,
   devuelve `objetivo_no_cumplido`).
3. Reclama niveles Gratis al alcanzar su XP; los Premium piden desbloquear el pase
   (`Monetizacion` stub → confirma al instante; el endpoint tiene el TODO del recibo real).
4. Duplicados imposibles: los botones quedan "Reclamado" y el servidor responde `ya_reclamado`.
5. Caducidad: al pasar `fin`, los efectos se apagan solos; los reclamos siguen 3 días más
   (aviso "la temporada terminó…" en el modal) y después se cierran.

## (d) Pendientes que dependen de TI (por prioridad)

1. **Push a GitHub y revisión de la cadena de ramas**: `feature/publicacion` →
   `feature/ciudad-editable` → `feature/backend-autoritativo` → `feature/eventos-temporadas`
   (cada una va encima de la anterior; revísalas/fusiónalas en ese orden).
2. **Primer evento real**: decidir fechas/contenido y editar `config/eventos.json` (paso b).
   Recomendación: empezar solo con `bar_tematico` + `descuento_cosmeticos` (cero impacto en
   ranking) y probar `mult_ingresos` después — la autoridad económica sigue en `shadow`, así
   que revisa `npm run metricas` durante el primer evento con multiplicador.
3. **Cosméticos de pago reales + recibo del pase premium**: crear el producto `pase_premium`
   en las tiendas (mismos ids que `web/monetizacion.js`) y implementar la validación de recibo
   en `POST /api/pase/premium` (TODO marcado). Hasta entonces el premium es stub.
4. (Diseño futuro) Más tipos de efecto si los necesitas — añadirlos al validador + intérprete;
   los clientes viejos los ignorarán sin romperse.

## Qué NO se ha tocado
Economía/ranking justo (gemas siguen siendo solo cosméticos; recompensas del pase idem),
tutorial (EN PAUSA), main, claves. La autoridad económica sigue en `shadow` como la dejó la
rama anterior.
