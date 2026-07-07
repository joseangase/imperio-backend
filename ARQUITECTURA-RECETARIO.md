# Arquitectura — RECETARIO: colecciones que se descubren jugando

Diseño previo (rama `feature/recetario`, desde `feature/horas-punta` — la punta real).

## 1. Catálogo (40 recetas, 2 por bar, DATOS canónicos en `web/economia.js`)
- Ids `r<barIdx>a` / `r<barIdx>b`. Nombre con gracia bilingüe EN el catálogo (`{es,en}`,
  mismo patrón que los eventos); la PISTA sale de 7 plantillas i18n por tipo de condición
  (no 40 textos). Icono pixel COMPONIBLE (`Efectos.dibujarReceta`): vaso (copa/tubo/jarra)
  × licor (6 colores) × adorno (limón/sombrilla/oliva/nada), derivado del id — sin imágenes.
- **Colecciones por zona** (el motor de "me faltan 2"): Barrio (bares 0-6, 14 recetas),
  Centro (7-13, 14) y Élite (14-19, 12).

## 2. Vías de descubrimiento — SIEMPRE verificables contra el guardado del servidor
Condiciones como datos (`cond`), evaluadas por `condicionRecetaCumplida(receta, state, extras)`
(canónica, la usan cliente para avisar y servidor para VALIDAR — filosofía /missions/claim):
`abierto` (abre el bar X) · `nivel` (fuente F del bar X ≥ N) · `racha` (≥ N días) ·
`estrellas` (≥ N) · `empleados` (plantilla ≥ N) · `pedidos` (total histórico ≥ N — contador
NUEVO server-owned `state.pedidos.total`, lo incrementa /pedidos/reclamar: la hora punta
ACELERA el recetario, sinergia pedida) · `evento` (regalo del efecto NUEVO validado
`regalo_receta {receta}` — compatible con la regla cosmética porque el bonus es micro).

## 3. Bonus y TECHO TOTAL (declarado y metido en la cota)
- **Micro-bonus por receta**: +2% de pasivo AL BAR de su temática (máx. +4%/bar con las 2).
- **Premio por colección completa**: +3% de pasivo GLOBAL (multiplicativo) + 10 💎 una vez
  (server-side, marcado en `coleccionesPremiadas`).
- **Techo si alguien completa TODO**: por bar ×1,04 · global ×1,03³ ≈ ×1,093 → total ≤
  **×1,137**, redondeado a contrato `RECETARIO_MULT_MAX = 1.15`. Las cotas (`techoIngreso...`
  y `progresoPlausible`) aplican los efectos REALES del recetario saneado del state (y el
  contrato-test vigila que el catálogo nunca supere 1,15 sin recalibrar conscientemente).
- Los rangos-contrato de balance NO deberían moverse (la simulación base no descubre recetas);
  si se mueven, se recalibra en el mismo commit.

## 4. Serialización, fusión y autoridad
`state.recetario = { descubiertas: [ids], coleccionesPremiadas: [ids], recetasHoy… en
progresoDiario }` — **server-owned al 100%** (más estricto que talentos porque las condiciones
de evento no son re-verificables a posteriori): solo lo escribe `POST /recetario/descubrir`
(valida condición contra el guardado + anti-replay 409); `/save` lo repone desde la copia del
servidor (strip total, patrón pase); fusión multi-dispositivo = **unión** (ambos lados son
legítimos por construcción). El cliente detecta la condición localmente y llama al endpoint
(como el reclamo de pedidos).

## 5. Sinergias e integraciones
Hora punta → más pedidos → `pedidos.total` sube → recetas de tipo `pedidos` (acelerador
natural). El pase/evento puede regalar una exclusiva vía `regalo_receta`. **Misión 17
"Descubre una receta"** en AMBOS catálogos (contador `recetasHoy` server-side, rotación
variable `[13,14,15,16,17]`, la guardia se amplía a 17).

## 6. UI (ESTETICA.md, i18n)
Botón 📖 en el HUD → modal por colecciones: barra de progreso ("te faltan 2"), filas con
icono + nombre (o **"???"** + pista sin spoiler) + bonus. Descubrimiento → toast; colección
completa → celebración (modal con premio). Sin sonido (no hay ajuste de audio).
