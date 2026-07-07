# Arquitectura — Live-ops: eventos, temporadas y pase de temporada

Diseño previo a la implementación (rama `feature/eventos-temporadas`, creada desde
`feature/backend-autoritativo` — necesita la fuente única de economía `web/economia.js` y la
autoridad del servidor de esa rama). Objetivo: que el SERVIDOR describa eventos con DATOS y el
cliente los interprete de forma GENÉRICA, para lanzar contenido sin re-publicar la app.

---

## 1. El lenguaje de eventos (`config/eventos.json`)

Archivo editable EN CALIENTE (mismo patrón que `config/remota.json`: el servidor lo relee en
cada petición; editar+guardar = lanzado). El dueño lanza un evento cambiando fechas o añadiendo
una entrada — sin desplegar código.

```json
{
  "eventos": [
    {
      "id": "verano-2026",
      "nombre": { "es": "Fiesta del Verano", "en": "Summer Party" },
      "icono": "🏖️",
      "inicio": "2026-07-10T00:00:00Z",
      "fin":    "2026-07-20T00:00:00Z",
      "efectos": [ ...tipos de efecto de abajo... ]
    }
  ],
  "temporada": { ...ver §2... }
}
```

### Tipos de efecto (conjunto ACOTADO — el cliente solo entiende estos)

El cliente **ignora los tipos que no conoce** (compatibilidad hacia delante: se puede añadir un
tipo nuevo al lenguaje y los clientes viejos simplemente no lo aplican, sin romperse).

| tipo | parámetros | qué hace | límites de validación |
|---|---|---|---|
| `mult_ingresos` | `factor` | Multiplica los ingresos de TODOS los jugadores mientras dura. Justo para el ranking: es igual para todos y el SERVIDOR lo incorpora a sus cotas anti-cheat (§4) | factor 1..3 |
| `bar_tematico` | `bar` (índice 0..19 o `"todos"`), `color` | Re-pinta temporalmente la fachada del bar con un color de evento (SOLO visual; la identidad/economía no se toca) | color hex válido |
| `descuento_cosmeticos` | `porcentaje` | Rebaja el precio en GEMAS de skins/temas en la Tienda (las gemas ya son solo cosméticas → cero impacto en ranking) | 5..70 |
| `regalo_diario` | `gemas` | Regalo diario extra durante el evento, en gemas. **Deliberadamente NO en euros**: un regalo en € inflaría `totalGanado` (ranking) y ensuciaría las cotas de la autoridad económica | gemas 1..50 |
| `mision_evento` | `id`, `clase`, `objetivo`, `xp`, `texto {es,en}` | Misión especial que da XP del pase (§2). `clase` SOLO puede ser una de las 5 **recalculables desde `state`** (abajo) — así el servidor verifica el reclamo sin fiarse de ningún contador del cliente | clase en lista blanca; xp 1..200 |

**Clases de misión de evento** (todas absolutas y recalculables por el servidor con
`statsDeState(state)` de `src/lib/missions.js`): `ritmo` (€/s totales ≥ objetivo),
`nivel_fuente` (nivel máx. de la fuente `fuente` 0..6 ≥ objetivo), `bares_abiertos`,
`estrellas`, `multiplicador` (mult de prestigio ≥ objetivo).

## 2. Temporada y pase (cosmético, nunca pay-to-win)

```json
"temporada": {
  "id": "t1-2026", "nombre": { "es": "Temporada 1", "en": "Season 1" },
  "inicio": "…", "fin": "…",
  "xpMisionDiaria": 10, "xpMisionSemanal": 25,
  "niveles": [
    { "xp": 0,   "free": { "tipo": "gemas", "cantidad": 10 } },
    { "xp": 50,  "free": { "tipo": "gemas", "cantidad": 15 }, "premium": { "tipo": "skin", "id": 1 } },
    { "xp": 120, "premium": { "tipo": "tema", "id": 2 } }
  ]
}
```

- **Progreso (XP)**: SOLO lo concede el servidor, en flujos que ya verifica:
  1) al reclamar una misión diaria/semanal (`POST /missions/claim`, que ya recalcula lo
     recalculable) → `+xpMisionDiaria/Semanal`;
  2) al reclamar una misión de evento (`POST /pase/mision`) → el servidor recalcula la `clase`
     contra el `state` y concede el `xp` del JSON.
  El cliente solo PINTA el XP; nunca lo envía.
- **Recompensas**: lista blanca `gemas | skin | tema` (cosméticos). JAMÁS euros ni producción —
  el validador del archivo rechaza cualquier otra cosa. Free y premium separados por nivel.
- **Premium**: `state.pase.premium` se marca vía `POST /pase/premium`, que en el futuro validará
  el recibo de compra real (la compra pasa por la capa `web/monetizacion.js`, producto
  `pase_premium`; hoy stub con TODO). Quitar anuncios/estética: sí; ventaja de producción: no.
- **Estado en la partida**: `state.pase = { id, xp, misiones: [ids], reclamados: ["1f","2p"], premium }`
  (campo nuevo opcional → partidas viejas siguen cargando igual; `state.v` sigue en 4).
- **Fusión multi-dispositivo** (`mergeEstado.js`): mismo `id` de temporada → `xp`=máx,
  `misiones`/`reclamados`=unión, `premium`=OR (nunca retrocede). Ids distintos → gana el del
  `ts` más reciente (preferencia, como el mapa).

## 3. Caducidad y migración ("¿qué pasa si un evento caduca a mitad de partida?")

- Los **efectos** se apagan solos: el cliente recalcula "activo" contra `inicio/fin` con su
  reloj en cada arranque y en la cuenta atrás del banner; el servidor con el suyo en cada
  petición. Sin estado persistente que limpiar: un evento caducado simplemente deja de aplicarse
  (el multiplicador vuelve a ×1, el bar recupera su color, el descuento desaparece).
- El **pase** tiene un **periodo de gracia de reclamo de 3 días** tras `fin`: se puede seguir
  reclamando XP ya ganado (no ganar más), para no castigar a quien termina la temporada el
  último día. Después, los niveles no reclamados se pierden (estándar del género; documentado).
  Si el servidor anuncia una temporada con `id` distinto al de `state.pase`, el cliente archiva
  el pase viejo (se descarta: sus recompensas ya reclamadas viven en `state.skins/temas/gemas`).
- **Partidas viejas** (sin `state.pase`): nada que migrar — el campo se crea al primer XP.
- **Reloj del cliente adelantado/atrasado**: la UI puede pintar mal la cuenta atrás, pero la
  VERDAD (XP, reclamos, regalos) siempre la decide el servidor con su reloj.

## 4. Autoridad económica × eventos (lógica duplicada, atacada por datos)

`mult_ingresos` afecta a `totalGanado` → las cotas del servidor deben conocerlo o recortarían a
jugadores legítimos en modo enforce (y llenarían el log de discrepancias en shadow). Solución:
- `web/economia.js` acepta un `multEvento` opcional en `acotarTotalGanado`/`progresoPlausible`.
- `src/routes/save.js` calcula `factorEventoMax` = mayor `factor` de los eventos `mult_ingresos`
  que SOLAPEN la ventana `[últimoGuardado, ahora]` (generoso a propósito) y lo pasa a las cotas.
- El cliente aplica el MISMO factor en `multTotal()` leyendo el MISMO JSON (vía `GET /api/eventos`).
  No hay fórmula duplicada: el factor es un DATO compartido, no código.

## 5. Endpoints

| Método | Ruta | Auth | Qué hace |
|---|---|---|---|
| GET | `/api/eventos` | — | Eventos activos + próximos (7 días) + temporada, ya validados. Entradas inválidas se OMITEN con aviso en consola del servidor (nunca 500 por un JSON mal editado) |
| POST | `/api/pase/mision` | Bearer | Reclama una misión de evento: recalcula la clase contra el `state` guardado, concede XP, marca reclamada |
| POST | `/api/pase/reclamar` | Bearer | Reclama un nivel del pase (`{nivel, via:'free'|'premium'}`): comprueba temporada activa/gracia, XP suficiente, no duplicado, premium si toca; escribe la recompensa en el `state` |
| POST | `/api/pase/premium` | Bearer | Marca el pase premium (stub de compra; TODO recibo real) |

## 6. Validación del archivo (`src/lib/eventos.js`, lógica sin DOM)

`validarEventos(json)`: fechas ISO válidas y `fin > inicio`; ids únicos; factor/porcentaje/gemas/
xp dentro de límites; clases y recompensas en lista blanca; **como mucho UNA temporada** (si se
quiere otra, se sustituye); un evento con errores se descarta individualmente (los demás siguen).
`eventosActivos(lista, ahora)` y `factorIngresosEnVentana(lista, desde, hasta)` son puras y
deterministas → testeables con fechas fijas en `test/eventos.mjs` (integrado en `npm run smoke`).

## 7. Qué NO hace esta fase (para el dueño)
- No crea cosméticos de pago reales ni configura compras reales (stub `pase_premium` con TODO).
- No lanza ningún evento: `config/eventos.json` se entrega con una plantilla CADUCADA (fechas
  pasadas) — lanzar de verdad = editar fechas (HANDOFF-EVENTOS.md, paso a paso).
- No toca el tutorial (EN PAUSA), ni main, ni claves.
