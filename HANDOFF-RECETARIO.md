# HANDOFF — RECETARIO coleccionable (rama `feature/recetario`)

Trabajo autónomo del 2026-07-07. **Suite completa en VERDE (14 bloques; el de recetario con
15 aserciones). Sin fusionar a main.** Diseño en `ARQUITECTURA-RECETARIO.md`.

## Qué hay
- **40 recetas (2/bar)** con nombre con gracia (castizo, sin traducir — regla del proyecto) e
  **icono pixel componible** (`Efectos.dibujarReceta`: vaso × licor × adorno). Se DESCUBREN
  jugando, jamás con dinero real: condiciones como datos, todas verificables contra el
  guardado del SERVIDOR (abrir bares, niveles de fuente, racha, estrellas, plantilla, total
  histórico de pedidos — sinergia directa con horas punta — y regalo del efecto de evento
  nuevo `regalo_receta`, validado).
- **Bonus micro**: +2% de pasivo al bar temático; **colección completa** (Barrio/Centro/Élite):
  +3% global multiplicativo + 10 💎 una sola vez. **TECHO DECLARADO: completarlo TODO =
  ×1,126, contrato `RECETARIO_MULT_MAX=1.15`** vigilado por test y aplicado en las DOS cotas
  anti-cheat (el pasivo con recetas legítimas cabe; inflar un bonus pone la suite en rojo).
  Los rangos de balance no se movieron (la simulación base no descubre recetas).
- **Autoridad**: `state.recetario` es 100% server-owned — el descubrimiento SOLO entra por
  `POST /recetario/descubrir` (valida la condición contra SU guardado, replay 409); `/save`
  lo repone (probado inyectando las 40 → queda solo lo sellado); fusión = unión.
- **UI**: botón 📖 del HUD → libro por colecciones con progreso ("te faltan N"), no
  descubiertas como **"???" + pista sin spoiler** (7 plantillas i18n), toast al descubrir y
  celebración al completar. Detector automático: el cliente ve la condición cumplida y pide
  el sello al servidor (1 cada 5 s como mucho). **Misión 17** en ambos catálogos (guardia a 17).

## Cómo descubrir 2-3 recetas rápido (2 min)
Servidores de siempre → recarga DOS veces (SW v10). Crea cuenta y en consola:
```js
DEF_BARES[0].ups[1].n=5; guardarNube()        // → "Caña al Vuelo" sola en ~5 s (Estanco nv.3)
DEF_BARES[0].ups[1].n=8; guardarNube()        // → "Tapa del Abuelo" (nivel 8)
dinero=99999; // abre el bar 2 desde su panel → "Tinto Bravo" al pagar el traspaso
```
El toast salta solo y el 📖 muestra el progreso. Verás el pasivo subir +2% por receta.

## Pendientes tuyos
1. Revisar/fusionar (encima de `feature/horas-punta`; la cadena entera sigue esperando desde
   `integracion`). 2. Sabor: nombres/condiciones/bonus en `Economia.RECETAS` — el contrato del
   techo te obliga a recalibrar conscientemente si lo subes. 3. `r19b` es la exclusiva de
   evento: prográmala en un evento real con `{"tipo":"regalo_receta","receta":"r19b"}` cuando
   quieras estrenarla.
