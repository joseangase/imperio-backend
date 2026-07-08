# HANDOFF — SONIDO y JUICE (rama `feature/sonido-juice`)

2026-07-07. **Suite en VERDE (16 bloques; sonido con 8 aserciones bajo Node). Sin fusionar a
main.** Diseño en `ARQUITECTURA-SONIDO.md`. Todo frontend sensorial: no toca economía ni
backend (salvo el campo opcional `state.ajustes` y su regla de fusión).

## Qué hay
- **`web/audio.js`** — motor de síntesis Web Audio, CERO archivos externos. 13 sonidos de la
  MISMA familia tímbrica (ondas cálidas triangular/seno + una reverb corta compartida →
  "todo suena al mismo bar"). `AudioContext` SOLO nace tras el primer gesto del usuario
  (política de autoplay; un listener global que se autoretira). Ambiente de bar (murmullo de
  ruido rosa filtrado + pad que respira) OFF por defecto.
- **`web/efectos.js` → `Juice`** — números flotantes de €, partículas, confeti; TOPE global de
  piezas (`MAX_PIEZAS` 140 escritorio / 60 móvil) y cola que descarta las menos importantes;
  físicas frame-rate independientes. Overlay `#juiceCanvas` (z-index 900, no captura eventos)
  sobre panel y modales.
- **`web/juice-registro.js` → `Juego.evento(id, opts)`** — el ÚNICO mapa evento→sonido+visual.
  Nada de `Audio.play`/`Juice.*` disperso. Un evento desconocido se ignora sin lanzar.
- **Ajustes** en la Tienda (efectos ON/OFF, ambiente ON/OFF, volumen), i18n es/en, persistentes
  en `localStorage` + `state.ajustes` (opcional, fusión por `ts` como skinActual).

## Paleta sonora (por qué)
Familia coherente en vez de pitidos sueltos: ondas cálidas, reverb común, y una "gramática"
donde subir de tono = logro (mejora, pedido, receta), bajar suave = error, y arpegios mayores
para hitos (reforma, colección). **Música melódica descartada**: la síntesis melódica sale
robótica; en su lugar un AMBIENTE de bar (murmullo + pad) — más digno por síntesis, apagable.

## Volumen por defecto (conservador)
Tras el primer gesto: **efectos ON a 0.6, música OFF**. Para cambiarlo: `PREFS_DEFECTO` en
`web/audio.js`. La vibración NO se añade nueva: sigue atada al permiso de recordatorios de
horas punta (no se mete ruido sensorial sin opt-out).

## Cómo probar (a mano — el audio no se automatiza)
Backend + web de siempre; recarga 2 veces (SW v14). Haz UN clic en la página (despierta el
audio) y en la consola:
```js
_probarSonido('servir')   // → devuelve la lista de ids; prueba cualquiera:
// servir, mejora, abrir_bar, moneda, reforma, punta_on, pedido_ok,
// receta, coleccion, pase_nivel, error, ui, propina
```
En juego: toca "¡Sirve!" (sonido + número € flotante), compra una mejora (chispas), abre un
bar (swoosh), haz una Reforma (fanfarria + confeti). Tienda → 🔊 Sonido: apaga/sube volumen y
recarga → la preferencia persiste. `_forzarPunta()` dispara una ráfaga (sonido punta_on).

## Pendientes tuyos
1. Revisar/fusionar (encima de `integracion`; **la cadena ya suma 10 ramas de features
   esperando revisión**). 2. Si quieres MÚSICA melódica de verdad, haría falta un archivo de
   audio (rompe el "cero externos" — decisión tuya de licencia/peso) o un secuenciador más
   elaborado; hoy queda el ambiente. 3. Ajustar timbres/volúmenes a gusto en la tabla `SONIDOS`
   de `web/audio.js` (todo por código, sin recompilar nada).
