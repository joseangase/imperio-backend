# HANDOFF — HORAS PUNTA y pedidos especiales (rama `feature/horas-punta`)

Trabajo autónomo del 2026-07-07. **Suite completa en VERDE (13 bloques; el de puntas con 16
aserciones). Sin fusionar a main.** Diseño en `ARQUITECTURA-HORAS-PUNTA.md`. Rama creada desde
`feature/talentos` (la punta real — el encargo decía `personal`, pero pedía la interacción con
GRIFO, que vive en talentos; misma corrección de cadena que la vez anterior).

## Qué hay
- **Horas punta deterministas** (`web/economia.js`): slots UTC de 360 s, una ráfaga por slot
  (60–120 s, sin solapes), ×2 en un bar ABIERTO rotando por state — cliente y servidor derivan
  la misma. Solo aplican con el juego abierto: **bonus puro, el idle no pierde nada**.
- **Pedidos especiales** (~50% de slots, medido): "sirve N" o "gana X€" en ese bar durante la
  ráfaga. Reclamo en `POST /pedidos/reclamar`: el servidor **re-deriva** que el pedido existía,
  ventana de 2 slots (410 fuera), **anti-replay** server-owned (409; lista `state.pedidos`
  recortada a 40, fusión por unión), y el premio lo escribe ÉL: 30 s de ritmo (mín. 50€) al
  total AUTORITATIVO + 1 gema + 15 XP de pase si hay temporada.
- **⚠️ Anti-cheat**: la cota refinada multiplica el tramo ACTIVO por `FACTOR_PUNTA_COTA=1.5`
  (domina el caso ×2 con duty ⅓ + pedidos ≈ ×1.42). **Test explícito**: sesión de 2 h segundo
  a segundo con TODAS las puntas reales + boost + todos los pedidos (181.820 €) cabe holgada
  en la cota (432.000) — shadow sin falsos positivos. **Recalibrado en el mismo commit**: el
  rango exacto del test de enforce pasó de 1,8–1,9 M (a mano 1.872.000) a 2,4–2,5 M (a mano
  2.448.000). Los demás rangos-contrato de balance NO se movieron (pre-Reforma, sin ráfagas
  en la simulación base — verificado en verde).
- **Cliente**: banner 🔥 con cuenta atrás y barra del pedido, el bar **late** en la ciudad
  (halo pulsante con los efectos reutilizables), vibración ligera SOLO si los recordatorios
  están activados, reclamo automático al completar. i18n es/en. SW v9.
- **Interacciones**: GRIFO multiplica DENTRO de la ráfaga (composición natural — su momento
  estrella); efecto de evento nuevo validado `puntas_largas` (todas duran 120 s; dentro del
  duty de la cota; clientes viejos lo ignoran); **misión 16** "Completa 2 pedidos" en AMBOS
  catálogos (guardia de duplicación ampliada a id 16, en verde).

## Cómo probar SIN esperar
Servidores de siempre → recarga 2 veces (SW v9). En la consola del navegador:
```js
_forzarPunta()        // ráfaga visual YA en el bar 0, 90 s, con pedido "sirve"
```
Verás el banner con cuenta atrás, el bar latiendo en la ciudad y, dentro del bar, el porClic
×2. El pedido forzado NO paga (el servidor re-deriva y lo rechaza: la verificación manda —
deliberado). Para el flujo completo con premio real: espera a la punta REAL (llega en ≤6 min;
el banner salta solo) y cumple el pedido — el premio, la gema, el XP y el contador de la
misión 16 vuelven del servidor. Con dos ventanas abiertas verás la MISMA punta en ambas
(determinismo).

## Pendientes tuyos
1. Revisar/fusionar (encima de `feature/talentos`; la cadena completa sigue esperando tu
   revisión desde `integracion`). 2. Sabor: nombres/frecuencia/premios en
   `web/economia.js` (§HORAS PUNTA) — si tocas el ×2 o el duty, el test de la cota y el rango
   del enforce te obligarán a recalibrar conscientemente (esa es su función). 3. Si quieres
   sonido además de vibración, hay que añadir un ajuste de audio primero (no existe y no puse
   ruido sin opt-out).
