# Arquitectura — PERSONAL: empleados con nombre, cara y rasgos

Diseño previo a implementar (rama `feature/personal`).

> ⚠️ **Nota sobre `feature/talentos`**: el encargo pedía crear esta rama desde
> `feature/talentos` y leer `ARQUITECTURA-TALENTOS.md`, pero **esa rama y ese documento NO
> existen en este repositorio** (verificado en ramas, historial y archivos: cero menciones).
> Decisión reversible: la rama nace de `integracion` (la punta real, suite en verde) y la
> sinergia con talentos queda diseñada como GANCHO desacoplado (§7) — si esa rama aparece,
> encaja sin tocar este módulo. Si existía en otra máquina/repo, reconciliar al fusionar.

## 1. Modelo de empleado (canónico en `web/personal.js`, navegador+Node)

```js
{ id: 'e-2026-07-07-2',      // bolsa: fecha+índice → TODO se re-deriva del id (ver §5)
                             //   o 'mig-<barIdx>' para los migrados (§6) — también re-derivable
  fichadoEn: 1780000000000,  // ts de fichaje (nivel por antigüedad, ver abajo)
  asignadoA: 3 | null,       // índice de bar (null = banquillo)
  asignadoTs: 1780000000000, // preferencia por ts en la fusión multi-dispositivo
}
```
**Todo lo demás NO se serializa: se deriva del `id`** con el RNG determinista (mismo
`mulberry32(hashSemilla(...))` de las misiones): nombre, cara, rareza, rasgo y contra. Un
empleado falsificado es detectable en el acto (§5) y el guardado no engorda.

- **Nombre**: generador es/en de bar de toda la vida — `nombre + apodo` ("Paco *el Rápido*",
  "Mari Carmen *la Fina*"; en inglés "Frank *the Swift*"). Listas cortas × apodo por rasgo.
- **Retrato pixel COMPONIBLE por código** (`Efectos.dibujarRetrato(g, x, y, semilla)` en
  `web/efectos.js`, junto a `dibujarPersona`): combinaciones deterministas de tono de piel (4)
  × pelo (5 formas × 6 colores) × accesorio (nada/gafas/pendiente/pajarita/gorro) × camisa.
  Nada de imágenes externas; misma paleta cálida de ESTETICA.md.
- **Rasgos como DATOS** (catálogo `RASGOS` en `personal.js`, no código disperso): cada rasgo
  es `{ fuente, mult }` sobre UNA fuente del bar asignado. Positivo por rareza:
  común **+8%**, raro **+15%**, legendario **+25%**. **Contra** ("rápido pero torpe"):
  probabilidad 35% común / 50% raro / 25% legendario, `−5%` a OTRA fuente distinta.
- **Rareza con pesos honestos** (documentados y testeados): común 74% · raro 22% ·
  legendario 4%.
- **Nivel 1..5 por antigüedad** (decisión de gestión sin contadores frágiles):
  `nivel = min(5, 1 + floor(díasDesdeFichaje/3))`; cada nivel añade **+2 puntos** al
  porcentaje del rasgo positivo (un legendario nv.5 llega a +33%). Derivado de `fichadoEn`
  → idempotente y a prueba de fusiones.

## 2. Bolsa diaria determinista
- `bolsaDelDia(fechaUTC)` → **4 candidatos** (`rngDe('personal:'+fecha)`), mismo patrón que
  las misiones: misma fecha = misma bolsa para todos. El efecto de evento
  `candidato_legendario` (§8) fuerza el slot 0 a legendario ese día.
- **Coste de fichaje en € del juego** (jamás dinero real ni gemas): re-derivable por el
  servidor: `base(rareza) × (1 + 0.5·tierMax)` con base común 500 / raro 2.500 /
  legendario 12.000 (tierMax = bar más alto abierto del jugador, igual que misiones).
- **Tope de plantilla**: huecos por bar = `1 + nivel de auto-camarero` (FUENTES idx 6),
  máx. 3; banquillo global = 2. Fichar exige hueco total libre.

## 3. Efectos SOLO sobre la economía existente (canónico)
`web/economia.js` gana `multPersonalFuente(plantilla, barIdx, fuenteIdx)` =
`Π (1 + rasgo%) × Π (1 − contra%)` de los empleados **asignados a ese bar**. Lo consumen:
- el juego (`pasivoBar`/`porClic` del bar asignado),
- las cotas anti-cheat (`techoIngresoPorSeg`/`progresoPlausible`): calculan el multiplicador
  REAL de la plantilla declarada (ya validada, §5) — ni cota ciega ni jugador legítimo
  recortado. La guardia de duplicación sigue vigilando que nadie redefina fórmulas.

## 4. Serialización y fusión
- `state.plantilla = [empleados]`, `state.exPlantilla = [ids despedidos]` (lápidas).
- `mergeEstado.js`: **fichajes = unión por id** (nunca se pierde un fichaje);
  **despidos = unión de lápidas** y `plantilla = unión − lápidas` (despedir en un móvil no
  "resucita" al reconectar el otro); **asignadoA/asignadoTs = preferencia por ts POR
  empleado**; `fichadoEn` = mínimo (la antigüedad no se rejuvenece).

## 5. Validación server-side (misma filosofía que el pase)
- **Fichar = endpoint** `POST /personal/fichar {fecha, idx}` (transacción): fecha = HOY UTC;
  el candidato se re-deriva de la bolsa; coste re-calculado del state guardado
  (`dinero ≥ coste` → se descuenta); hueco libre; `id` no repetido ni en lápidas → 409.
- **/save sanea `plantilla`**: un empleado es válido si sus atributos re-derivados del `id`
  cuadran (bolsa de esa fecha / migración §6) y `fichadoEn` ∈ [fecha del id, ahora]. Los
  inventados se descartan en silencio (mismo trato que el pase falsificado). Asignaciones:
  libres del cliente (solo eligen DÓNDE aplica un multiplicador legítimo).
- Despedir/asignar: operaciones de cliente sobre state (el saneo + lápidas mantienen la
  integridad); despedir NO devuelve el dinero (decisión de gestión con peso).

## 6. Migración sin pérdida (test obligatorio con fixture)
Partidas con camareros actuales: al cargar un state SIN `plantilla`, por cada bar abierto con
`camarero (idx 3) ≥ 1` se ficha gratis un **"Camarero de toda la vida"** (`id: 'mig-<barIdx>'`,
común, rasgo +8% a camarero, sin contra, `fichadoEn = ahora`, asignado a su bar). Producción
**idéntica o mejor** (estrictamente ≥: multiplicadores ≥1 encima de lo que ya había). Los
`mig-*` se re-derivan del barIdx → validables para siempre. El arnés de balance se recalibra
en el mismo commit si algún rango se mueve.

## 7. Sinergia con talentos (gancho desacoplado — la rama no existe aún, ver nota)
`personal.js` expone `costeFichaje(candidato, stats, { descuento = 1 })`: el multiplicador
`descuento` es el ÚNICO punto de contacto. Si algún día el talento de BARRIO abarata
fichajes, pasará su factor por config/estado propio sin que este módulo sepa de talentos.

## 8. Misiones y eventos
- **Misión diaria 15 "Ficha a un empleado"** (objetivo 1, recompensa € diaria estándar) en
  LOS DOS catálogos (HTML y `src/lib/missions.js`) y en la rotación variable
  `[[7,8],[9,10],[13,14,15]]` — idéntica en ambos; la guardia de duplicación lo verifica.
  Progreso: contador `fichajesHoy` en `progresoDiario` (evento de cliente, recompensa fija,
  como clics) + fusión por máximo.
- **Efecto de evento NUEVO `candidato_legendario`** (validado en `src/lib/eventos.js`,
  sin parámetros): garantiza 1 legendario en la bolsa mientras el evento esté activo.
  Los clientes viejos lo IGNORAN (el intérprete ya descarta tipos desconocidos — diseño
  forward-compatible de ARQUITECTURA-EVENTOS.md).

## 9. UI (i18n es/en)
- Pestaña **"Personal"** en el panel del bar: plantilla del bar con retrato+nombre+rasgo+nivel,
  asignar/mover (selector de bar con huecos), **despedir con confirmación**.
- Modal **"Candidatos de hoy"** (botón en la pestaña): 4 retratos con rasgos, coste y botón
  fichar (vía endpoint).
- **Vida**: el primer empleado asignado se dibuja tras la barra del panel del bar (mini-canvas
  con `dibujarRetrato` — no existe escena interior todavía; encaje directo cuando exista).

## 10. Números elegidos (resumen para recalibrar)
| Cosa | Valor | Por qué |
|---|---|---|
| Pesos rareza | 74/22/4 % | legendario ~1 cada ~6 días de bolsa: especial sin ser mito |
| Rasgo por rareza | +8/+15/+25 % (+2/nivel, máx nv.5) | común útil, legendario nv.5 = +33% a UNA fuente: notable, no rompe la curva (≤×1.33 por fuente y bar) |
| Contra | −5% a otra fuente (35/50/25 %) | decisión de gestión, no castigo |
| Coste | 500/2.500/12.000 × (1+0.5·tierMax) | fichar duele pronto, trivial nunca (escala con progreso) |
| Huecos | 1+nivel auto (máx 3) + banquillo 2 | liga el sistema nuevo a una fuente ya existente |
