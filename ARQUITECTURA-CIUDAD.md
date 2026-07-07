# Arquitectura — Ciudad viva y editable

Diseño previo a la implementación (rama `feature/ciudad-editable`, creada desde
`feature/publicacion` porque el frontend versionado `web/` solo existe ahí).
Objetivo: convertir la ciudad en un SISTEMA data-driven con editor dentro del juego,
validación de transitabilidad, renderer por capas con arte intercambiable, y mapas
personalizados guardados en la cuenta del jugador — sin romper ninguna partida existente.

---

## 1. Modelo de datos del mapa (serializable en `state.mapa`)

```js
state.mapa = {
  v: 1,                      // versión del FORMATO de mapa (independiente de state.v)
  ancho: 63, alto: 48,       // tiles
  terreno: [                 // alto strings de ancho chars: 1 char = 1 tile
    "..aaac....",            // '.'=césped  'a'=asfalto  'c'=acera  'p'=plaza (suelo)
    ...
  ],
  bares: [                   // ÍNDICE = identidad del bar (0..19). SOLO colocación:
    { x, y, puerta },        // esquina sup-izq de la huella 5×4; puerta = offset X (0..4)
    ...                      //   dentro del borde inferior del edificio
  ],
  deco: [                    // entidades decorativas, editables y sin economía
    { t: 'casa',   x, y, v }, // huella 5×4, v = variante de plantilla (0..3)
    { t: 'arbol',  x, y },    // huella 1×1, bloquea
    { t: 'farola', x, y },    // 1×1, bloquea, emite luz de noche
    { t: 'banco',  x, y },    // 1×1, bloquea
    { t: 'maceta', x, y },    // 1×1, NO bloquea (decorado pisable)
  ],
}
```

Decisiones:
- **Terreno como strings** (1 char/tile): legible, compacto (63×48 ≈ 3 KB) y muy por debajo
  del límite de 256 KB del body del backend. Sin RLE: no hace falta.
- **La acera es terreno explícito** (la pinta el editor), no derivada como hasta ahora — el
  mapa por defecto la genera alrededor de los edificios para conservar el aspecto actual.
- **La colisión NO se serializa**: se deriva (`calcularColision`) de terreno + entidades.
  Una sola fuente de verdad, imposible desincronizarla.

### Separación identidad ↔ colocación (CLAVE)
- **Identidad de bar** (economía): nombre, temática, abierto/cerrado, niveles, coste de
  traspaso… vive donde siempre (`DEF_BARES[i]` + `state.bares[i]`). **El editor no la toca.**
- **Colocación**: `state.mapa.bares[i] = {x,y,puerta}`. El índice `i` ES el vínculo con la
  identidad. El editor solo mueve colocaciones; no puede crear ni borrar bares (eso sería
  tocar la economía) ni cambiar qué bar es cuál.

## 2. Módulos y responsabilidades

| Módulo | Archivo | Responsabilidad | Entorno |
|---|---|---|---|
| Modelo de mapa | `web/ciudad-modelo.js` | Crear mapa por defecto, validar estructura, derivar colisión, BFS de transitabilidad, constantes (huellas, tipos) | **Lógica pura, sin DOM** — corre en navegador (global `CiudadModelo`) y bajo Node (tests) |
| Efectos | `web/efectos.js` | `pulso`, `resplandor`, `humo`, `cicloDiaNoche`, `dibujarPersona` — reutilizables por la fase de interiores | Navegador (global `Efectos`) |
| Proveedor de arte | `web/ciudad-arte.js` | TODO el dibujo de tiles/edificios/props (interfaz §4). Intercambiable por un tileset | Navegador (global `ArteCiudad`) |
| Renderer + cámara | dentro de `imperio-de-bares.html` | Orquesta capas (§3), cámara con clamping, reconstruye la caché al cambiar el mapa | Navegador |
| Editor | dentro de `imperio-de-bares.html` (sección EDITOR) | Modo editar: herramientas, snapping, deshacer/rehacer, validación al guardar | Navegador |
| Fusión de guardado | `src/lib/mergeEstado.js` | `mapa` = **preferencia** (gana `ts` más reciente), nunca mezcla de dos mapas | Backend |
| Tests | `test/ciudad.mjs` | Mapa por defecto válido y transitable; aislar un bar rompe el BFS; migración sin `state.mapa` | Node (corre con `npm run smoke`) |

Los módulos nuevos se cargan como `<script src>` igual que i18n (funciona con `file://`).
`ciudad-modelo.js` usa `globalThis` para funcionar también importado desde Node.

## 3. Pipeline de render por capas + rendimiento

1. **Capa estática** (canvas offscreen `cacheCiudad`, ya existe — se amplía): suelo +
   edificios + props. Se redibuja SOLO cuando cambia el mapa o el estado abierto/cerrado de
   un bar (traspaso, reforma, aplicarEstado, guardar en el editor). Nunca por frame.
2. **Capa dinámica** (por frame): `drawImage` del recorte visible de la caché + tinte
   día/noche + halos de farolas/ventanas + toldos con balanceo + humo + peatones + jugador +
   etiquetas. En modo editor: además rejilla de snapping, fantasma de la herramienta y
   resaltado de la celda bajo el cursor.
3. **UI/HUD**: DOM por encima del canvas (como hasta ahora — HUD, paleta del editor, modales).

Cámara: sigue al jugador con clamping a los límites del mapa (ya existe). En modo editor el
jugador se queda quieto y las flechas/dpad desplazan la cámara libre (mismo clamping).
Rendimiento móvil: el coste por frame es 1 drawImage + O(entidades visibles); los efectos
usan formas simples y los halos solo se dibujan de noche y si están en pantalla.

## 4. Interfaz del PROVEEDOR DE ARTE (intercambiable)

```js
window.ArteCiudad = {
  // Suelo. `vecinos(dx,dy)` permite decidir carriles/pasos de cebra/bordillos según contexto.
  dibujarTile(g, tipo /*'cesped'|'asfalto'|'acera'|'plaza'*/, sx, sy, x, y, vecinos),
  // Edificio de bar (usa el color de identidad del bar; NO conoce su economía).
  dibujarEdificioBar(g, { sx, sy, w, h, color, abierto, puertaSx }),
  // Casa decorativa, `variante` 0..3 (4 plantillas mínimo).
  dibujarCasa(g, { sx, sy, w, h, variante }),
  // Props 1×1. `tNoche` para que la farola encienda de noche (el halo lo pone el renderer).
  dibujarProp(g, tipo /*'arbol'|'farola'|'banco'|'maceta'*/, sx, sy, variante),
};
```

- La implementación por defecto dibuja **con formas de código** mucho más ricas que las
  actuales: edificios con volumen (sombra lateral + sombra bajo cornisa saliente), planta
  baja diferenciada, ventanas con marco + cristal en 2 tonos + reflejo, 4 plantillas de casa,
  asfalto con ruido + carriles + pasos de cebra, aceras con bordillo, sombras elípticas bajo
  árboles y farolas. Paleta: ESTETICA.md §2 (obligatoria).
- **Enchufar un tileset mañana** (p. ej. CC0 de Kenney): otra implementación del MISMO
  contrato que haga `drawImage` de un spritesheet; si un asset falta o no carga, delega en
  el proveedor de código (fallback SIEMPRE presente). La elección de tileset/licencia es una
  DECISIÓN DEL DUEÑO — anotada en HANDOFF-CIUDAD.md, no se integra ninguno ahora.

## 5. Migración de guardados (sin pérdida, probada)

- `state.v` sigue siendo **4** (el check estricto `v!==4` de clientes viejos seguiría
  aceptando estos guardados; `mapa` es un campo nuevo opcional que un cliente viejo ignora).
- **Partida vieja (sin `state.mapa`)**: al cargar, `aplicarEstado` detecta la ausencia (o un
  mapa que no pasa `validarMapa`) y asigna `crearMapaPorDefecto()`. Dinero, gemas, estrellas,
  bares abiertos, niveles, misiones, skins… se aplican EXACTAMENTE igual que antes (ese
  código no se toca). Probado con un test que carga un guardado v4 antiguo real.
- **Fusión multi-dispositivo**: `mapa` es preferencia pura (como el nombre de un bar): gana
  el `state` con `ts` más reciente, ENTERO — mezclar dos mapas tile a tile no tiene sentido
  y podría producir un mapa intransitable. Si solo un lado tiene mapa, gana ese.
- El backend no interpreta el mapa (es opaco para la economía y el anti-cheat: la colocación
  no afecta a ingresos). Solo lo fusiona como preferencia y lo persiste.

## 6. Editor de ciudad (dentro del juego)

- Botón 🏗️ en el HUD → modo editar sobre una **copia de trabajo** del mapa.
- Herramientas: pincel de terreno (césped/asfalto/acera/plaza — pintar arrastrando),
  colocar/quitar props (árbol/farola/banco/maceta) y casas decorativas, **mover bar**
  (coger y soltar con fantasma de huella 5×4 + validación de solape), **fijar puerta**
  (elegir la casilla del borde inferior), borrar, **deshacer/rehacer** (pila de snapshots),
  guardar, salir sin guardar. Todo con snapping a la cuadrícula.
- Límites duros del editor: no crea/borra bares, no toca identidad ni economía, no cambia
  abierto/cerrado. Solo terreno + colocaciones.
- **Guardar**: 1) `validarMapa` (estructura, solapes, huellas dentro del mapa);
  2) BFS de transitabilidad desde el spawn (la puerta del bar 0): **las 20 puertas** deben
  ser alcanzables (no solo las de bares abiertos: un bar cerrado se abre después y no debe
  poder quedar aislado). Si falla → NO guarda y muestra QUÉ bares quedan aislados.
  Si pasa → `state.mapa = copia`, se reconstruye ciudad + caché y se llama al guardado en la
  nube de siempre (la cola offline existente ya lo cubre).

## 7. Compartir mapas en público — SOLO DISEÑO (no implementado)

Requiere decisiones de moderación del dueño. Diseño propuesto:
- **Endpoints**: `POST /api/mapas` (publicar: nombre + mapa, auth Bearer, valida tamaño
  <64 KB + `validarMapa` + BFS en servidor con el MISMO módulo `ciudad-modelo.js` — otra
  razón por la que es lógica pura); `GET /api/mapas?orden=recientes|populares&pagina=N`
  (explorar, público, paginado); `POST /api/mapas/:id/instalar` (copia el mapa a tu
  `state.mapa`); `POST /api/mapas/:id/reportar` (motivo acotado por enum);
  `DELETE /api/mapas/:id` (autor o moderador).
- **Moderación (OBLIGATORIA antes de activar nada de esto)**:
  - Tabla `mapas_publicados(id, player_id, nombre, json, estado, reportes, created_at)` con
    `estado: 'pendiente'|'aprobado'|'retirado'`. **Nada se lista sin `aprobado`.**
  - Cola de revisión: el dueño (o moderadores) aprueba manualmente al principio; el nombre
    es el único texto libre → filtro de palabras + límite de longitud, y aún así revisión
    manual (los mapas en sí son solo tiles, riesgo bajo pero no nulo: se puede "dibujar"
    contenido ofensivo con terreno → por eso revisión humana).
  - Auto-retirada al alcanzar N reportes (p. ej. 3) hasta re-revisión. Rate limit de
    publicación (1/hora por cuenta). Registro de quién publicó qué (ya hay cuentas).
  - Decisiones del dueño pendientes: criterio de aprobación, quién modera, N de reportes,
    si hay ranking de mapas populares.

## 8. Qué NO se hace en esta fase
- Ni compartir público (§7), ni tileset externo (§4) — decisiones del dueño.
- Ni tocar economía/temática/estado de bares, ni el tutorial (EN PAUSA), ni claves.
- Interiores de bar: fase siguiente (reutilizará `efectos.js` y `ArteCiudad`).
