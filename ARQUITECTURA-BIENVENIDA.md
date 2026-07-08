# Arquitectura — BIENVENIDA DE VUELTA (el regreso del idle)

Rama `feature/bienvenida` desde `feature/sonido-juice`. Convierte el regreso al juego en un
momento con ceremonia + tablón de pendientes. **PRESENTA lo que ya se calcula; no recalcula
NADA.** Solo frontend.

## 1. El cálculo offline NO se toca (regla sagrada)
Hoy el único cálculo offline vive en el handler `visibilitychange` (cuando la pestaña vuelve a
verse tras estar oculta — el caso real del idle en web/PWA: app en segundo plano → primer
plano). `ultimaActividad` es de sesión (no se serializa; un reload entero lo resetea → no hay
regreso offline en un reload, solo en el foreground). La fórmula, **byte a byte intacta**:
```
g = floor( ingresosPorSeg() * min(seg, topeOfflineHoras*3600 + efT.topeOfflineExtraSeg) * multPasivo() )
```
(tope 10h + talentos IMPERIO ya incluidos). La pantalla recibe ESE `g` y ESE `seg` ya
calculados; el dinero se aplica EXACTAMENTE donde y como ahora (`dinero/totalGanado/totalRun +=
g`). La bienvenida es puro `<div>`: no suma ni un céntimo. Test: lo mostrado === lo aplicado.

## 2. Cuándo aparece
- Solo si `seg > UMBRAL` (por defecto **600 s = 10 min**; `UMBRAL_BIENVENIDA`, configurable).
- **Jamás en la primera sesión / onboarding**: guard `tutorialHecho` (el tutorial EN PAUSA irá
  ahí; no interferimos). Una cuenta nueva tiene ~0 ingreso → `g=0` de todos modos.
- Ausencias de 10 s–10 min: el dinero se aplica IGUAL (sin cambio de economía), pero sin modal
  (antes mostraba un modal simple hasta para 15 s — eso era spam; ahora silencioso). No es un
  cambio de economía, solo de presentación.
- Preferencia **"no mostrar resumen"** en ajustes (`state.ajustes.sinBienvenida`, opcional,
  ts-merge como el resto): quien no lo quiera, solo ve el dinero aplicarse en el HUD.

## 3. Qué muestra (máx 5 líneas, sin spam — línea ausente si no hay novedad)
Por orden de importancia:
1. **💰 Ganado offline**: contador ANIMADO subiendo de 0 a `g`, con "🔝 tope alcanzado" si
   `seg >= tope` (incentivo honesto: "vuelve más a menudo", sin dark patterns).
2. **👨‍🍳 Candidatos nuevos**: bolsa del día con huecos libres y candidatos sin fichar.
3. **📋 Misiones por reclamar**: nº de diarias completadas y no reclamadas.
4. **🎁 Racha diaria**: si `!diarioHoy`.
5. **🎪 Evento activo** / **🍻 Bote del clan cerca de la meta** / **🔥 Hora punta inminente**:
   se muestran si aplican, respetando el tope de 5 líneas (prioridad en ese orden).

Cada línea tiene **deep-link** a su pantalla (abrirCandidatos / abrirMisiones / abrirDiario /
abrirPase / abrirRanking) y cierra la bienvenida al ir.

## 4. Fuentes de datos (sin endpoints nuevos salvo uno justificado)
Todo local/derivado de lo que el cliente ya sabe: `g`/`seg` (del handler), `Personal.bolsaDelDia`
+ `huecosTotales` + `plantilla`, `misiones` (completadas sin reclamar), `diarioHoy`, `EVENTOS`
(ya cargado al arrancar), `Economia.puntaDelSlot` (próxima punta). **El bote del clan** es el
único dato no-local: usa `GET /clans/mio` (endpoint EXISTENTE, auth estándar) en modo
best-effort (si falla o no hay clan, esa línea simplemente no sale). No se crea nada nuevo.

## 5. Módulo `web/bienvenida.js` (pure, testable bajo Node)
- `Bienvenida.debeMostrar({ segAusente, umbral, tutorialHecho, gananciaOffline, sinBienvenida })`
  → bool (la política de aparición, sin DOM).
- `Bienvenida.novedades(datos)` → array ordenado, filtrado (sin vacíos) y CAPADO a 5, de
  `{ tipo, icono, i18nKey, args, accion }`. Puro: recibe un `datos` plano que el inline llena
  desde el estado del juego. Testable: mismos datos → mismas líneas.
El inline (imperio-de-bares.html) hace el DOM: contador animado (requestAnimationFrame ~800 ms
con easing), botones deep-link, y sonido/juice por el registro central (`Juego.evento('moneda')`
durante el conteo, cierre con `ui`). Respeta los ajustes de audio (ya lo hace el registro).

## 6. Qué NO cambia
Economía, cálculo offline, backend, tutorial (EN PAUSA). Diseño ESTETICA.md, i18n es/en,
cerrable con un toque (la ✕ de siempre), texto legible.
