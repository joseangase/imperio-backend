# Arquitectura — HORAS PUNTA y PEDIDOS ESPECIALES (ráfagas de juego activo)

Diseño previo a implementar (rama `feature/horas-punta`, desde `feature/talentos` — la punta
real; el encargo decía `feature/personal` pero pide diseñar la interacción con GRIFO, que vive
en talentos: misma corrección de cadena que la vez anterior, documentada).

## 1. Horas punta — generación DETERMINISTA (verificable por el servidor)

El tiempo UTC se trocea en **slots de 360 s** (6 min). Todo sale de `rngDe('punta:'+slot)`
(el mismo RNG de misiones/bolsa): **misma hora del mundo = misma hora punta para el mismo
state**, sin servidor en medio y verificable a posteriori.

Por slot: **siempre hay UNA hora punta** (cadencia = 1 cada 6 min de sesión, dentro del rango
pedido de 5-8): `duración = 60–120 s`, `offset ∈ [0, 360−dur]` (jamás solapan slots),
`multiplicador ×2` sobre **el bar afectado** (clic Y pasivo de ese bar), y el bar se elige
rotando entre los **bares ABIERTOS del state** (`abiertos[rng() % n]`) — depende del state, y
el servidor lo re-deriva igual. Con la app cerrada no aplica (es un bonus de presencia:
**quien no llega NO pierde nada — bonus puro**, el idle sigue intacto).

## 2. Pedidos especiales (mini-retos de 60-90 s)

En el **50% de los slots** (decide el mismo RNG), la hora punta trae un pedido: aparece al
empezar la ráfaga, con su ventana = la duración de la punta:
- `sirve`: "Sirve N en el bar X" (N = 10 + tierMax, clics en ESE bar durante la ventana);
- `gana`: "Gana X € en el bar X" (X = 25 s de ritmo de ese bar, mínimo 30).
**Recompensa acotada y verificada en servidor** (`POST /pedidos/reclamar {slot}`):
- el servidor RE-DERIVA que ese slot tenía pedido y en qué bar (determinismo + state);
- **ventana de reclamo**: el slot actual o el anterior (≤12 min) — fuera → 410;
- **anti-replay**: mismo patrón que el fix de /missions/claim — se fusiona con el guardado del
  servidor y `state.pedidos.reclamados` (lista server-owned, recortada a 40) recuerda el slot
  aunque el cliente "olvide";
- el progreso del reto es del cliente (clics no verificables) pero la recompensa es FIJA y
  acotada: `€ = 30 s de ritmo total (mín. 50)` + `💎 1` + `15 XP de pase` (si hay temporada) —
  misma política que los contadores de misiones. Solo € del juego y gemas pequeñas.

## 3. Anti-cheat (⚠️ crítico) — la cota contempla las ráfagas

- **Cota REFINADA** (`progresoPlausible`): el tramo ACTIVO se multiplica por
  `FACTOR_PUNTA_COTA = 1.5`, que domina el mejor caso legítimo:
  punta ×2 con duty máximo 120/360 = ⅓ del tiempo sobre el 100% del ingreso (jugador de 1 bar)
  → ×1.33, más el flujo máximo de pedidos (1 por slot: 30 s de ritmo cada 360 s → +8,3%)
  → ≤ ×1.42 < 1.5. **Test explícito**: una sesión legítima saturada de puntas+pedidos NO
  dispara discrepancia en shadow.
- **Cota LEGACY**: intacta — ya asume 10 clics/s + boost permanente, techo muy por encima del
  juego real incluso con puntas (documentado, no se toca).
- El € del pedido lo escribe el SERVIDOR en el claim (no viaja del cliente), sobre el
  `totalGanado` autoritativo, igual que las recompensas de misión.

## 4. Interacciones (documentadas, sin acoplar)
- **TALENTOS · GRIFO**: los nodos de clic (`clicMult`, hasta ×8,8) multiplican DENTRO de la
  ráfaga (el ×2 de punta se aplica después del porClic ya talentado) → GRIFO es la rama que
  convierte las horas punta en su momento estrella. g5 (boost más largo) apila con ellas.
  Sin código nuevo: composición natural de multiplicadores en economia.js.
- **EVENTOS live-ops**: tipo de efecto NUEVO y validado `puntas_largas` (sin parámetros):
  mientras el evento está activo, TODAS las puntas duran el máximo (120 s). Dentro del duty
  máximo que la cota ya asume → cero impacto anti-cheat. Clientes viejos lo ignoran.
- **PERSONAL**: sin interacción directa (los multiplicadores de empleados componen igual).

## 5. Cliente
Aviso en HUD (banner con cuenta atrás), el bar LATE en la ciudad (halo pulsante con
`Efectos.pulso`+`resplandor` — reutilizables), barra de progreso del pedido, vibración ligera
(`navigator.vibrate(80)`, solo si el jugador activó los recordatorios — ajuste existente; sin
sonido: no hay ajustes de audio y no se añade ruido sin opt-out). i18n es/en.
**Debug**: `_forzarPunta()` en consola fuerza una ráfaga visual local YA (el reclamo del
pedido forzado lo rechaza el servidor a propósito — la verificación manda); la punta REAL
siguiente llega en ≤6 min. Documentado en el handoff.

## 6. Misión nueva (en AMBOS catálogos, la guardia vigila)
**Misión 16 "Completa 2 pedidos especiales"** (diaria, grupo variable → `[13,14,15,16]`),
progreso = contador `pedidosHoy` (lo incrementa el SERVIDOR en el claim; fusión por máximo).

## 7. Serialización y fusión
`state.pedidos = { reclamados: [slots…] }` — server-owned (solo lo escribe el claim), fusión
por UNIÓN recortada a 40. `pedidosHoy` va en `progresoDiario` (máximo). Partidas viejas: el
campo ausente simplemente aparece vacío en el primer claim (sin migración especial).
