# Arquitectura — TALENTOS: el prestigio como árbol de decisiones

Diseño previo a implementar (rama `feature/talentos`).

> **Nota de rama**: el encargo decía "desde integracion o main"; la PUNTA real es
> `feature/personal` (construida sobre `integracion`), que además dejó preparado el gancho
> `descuento` en `Personal.costeFichaje` esperando exactamente a la rama BARRIO de este árbol.
> Nacer de `integracion` habría descartado ese trabajo y roto la cadena. Rama creada desde
> `feature/personal`. (La suite ya es de 11 bloques, no 10 — el encargo quedó desfasado.)

## 1. La transición del multiplicador plano (y por qué NADIE empeora)

**Decisión**: el ×(1+0,05·estrella) de siempre **se conserva como nodo base intrínseco**
("Solera", auto-concedido, coste 0) y **cada estrella es ADEMÁS un punto de talento**:
gastarla en el árbol **no consume** la Solera. Justificación:
- *No empeorar es sagrado* (regla 3): quitar o rebajar el plano castigaría a los veteranos.
  Con Solera intacta, la migración es trivialmente segura: mismo multiplicador que ayer +
  puntos sin gastar = estrellas. Testeado con fixture.
- *La identidad viene del árbol*: lo nuevo son dimensiones que el plano no tocaba (clic,
  offline, descuentos, auto-camarero) — ahí vive el "¿qué build hago esta vuelta?".
- El presupuesto de poder del árbol queda ACOTADO por contrato (ver §5): pasivo ≤ ×1,74,
  clic ≤ ×8,8 (el clic es la parte menor del ingreso tardío), y se vigila con un test.

## 2. Las 3 ramas (7 nodos/rama, LINEALES: cada nodo exige el anterior)

Costes por rama: **1,1,2,2,3,3,5 = 17 puntos** (las tres completas: 51 — meses de Reformas;
elegir importa). Efectos como DATOS en `web/economia.js` (`TALENTOS`), ids `g1..g7`,
`i1..i7`, `b1..b7`. Nada se compra con gemas ni dinero real: SOLO estrellas.

| GRIFO (activo) | IMPERIO (pasivo) | BARRIO (progresión) |
|---|---|---|
| g1 Muñeca fina — +25% por clic | i1 Solera fina — +10% pasivo | b1 Regateo — −5% coste de mejoras |
| g2 Tirador doble — +25% clic | i2 Trasnochador — +2 h tope offline | b2 Enchufe — −10% traspasos |
| g3 Propina — +25% clic | i3 Rutina engrasada — +10% pasivo | b3 Compra al por mayor — −5% mejoras |
| g4 Barra libre — +50% clic | i4 Relevo bien pagado — +25% al auto-camarero | b4 Alterne — gemas pasivas +25% más rápido |
| g5 Maratón — el boost de anuncio dura +10 min | i5 Siesta productiva — +4 h tope offline | b5 Amiguetes — −15% traspasos |
| g6 Pulso firme — +50% clic | i6 Marca de la casa — +15% pasivo | b6 A granel — −10% mejoras |
| **g7 Doble tirada — ×2 por clic** | **i7 El imperio no duerme — +25% pasivo y +6 h offline** | **b7 Alcalde del barrio — −25% traspasos y −25% fichajes de PERSONAL** |

Capstones definen builds: GRIFO total ≈ clic ×8,8 (clicker); IMPERIO ≈ pasivo ×1,74 + auto
×1,25 + offline hasta 22 h (idle); BARRIO ≈ traspasos ×0,57, mejoras ×0,81, y **b7 conecta el
gancho `descuento` que `feature/personal` dejó esperando** (sinergia sin acoplar módulos).
El boost de g5 no toca el ranking injustamente: las cotas ya asumen boost permanente
(`MULT_BOOST_MAX`), así que alargarlo está DENTRO de la cota de siempre.

## 3. Respec: gratis en CADA Reforma, nunca de pago
Al reformar, los puntos vuelven al bolsillo (decisión nueva por vuelta = el corazón de la
feature) y el contador `gen` sube. Entre Reformas NO hay respec (la decisión pesa; reformar
ya es frecuente por diseño). Jamás un respec de pago (regla del proyecto).

## 4. Serialización, fusión y autoridad
```js
state.talentos = { gen: 3, gastados: ['g1','g2','i1'] }   // gen sube en cada Reforma/respec
```
- **Fusión** (`mergeEstado.js`): gana el `gen` MÁS ALTO entero (un respec en un móvil no se
  "des-hace" al reconectar el otro); a `gen` igual → **unión** de `gastados` (comprar en dos
  dispositivos suma nodos, nunca duplica: son un Set).
- **Autoridad** (misma filosofía que pase/plantilla): `/save` sanea con
  `Economia.sanearTalentos(talentos, estrellasPlausibles)` — recorta al **prefijo válido por
  rama** (orden lineal) cuyo coste total ≤ estrellas plausibles del jugador (las estrellas ya
  están acotadas por `estrellasMaximasPlausibles`). El cliente no puede inventarse talentos.
- Las **cotas anti-cheat** (`techoIngresoPorSeg`, `progresoPlausible`) aplican los efectos de
  los talentos SANEADOS del state: un build legítimo de IMPERIO no genera falsos positivos en
  shadow, y uno falsificado no infla el techo (se sanea antes).

## 5. Balance y contratos
- `test/balance.mjs`: los rangos actuales NO deberían moverse (la simulación-contrato mide la
  partida ANTES de la primera Reforma: los talentos no existen ahí). Si se mueven, se
  recalibra en el mismo commit con antes/después. Se AÑADE un contrato nuevo: presupuesto de
  poder del árbol completo (pasivo ≤ ×1,80, clic ≤ ×9, offline ≤ 22 h) para que nadie
  "infle" un nodo sin pasar por aquí.
- Migración: `state.talentos` ausente → `{gen:0, gastados:[]}`; multiplicador idéntico al de
  ayer (Solera) + estrellas como puntos sin gastar. Test con fixture de época anterior.

## 6. UI (ESTETICA.md, i18n es/en)
El botón ⭐ abre "La Reforma" ampliada: arriba lo de siempre (reformar/ganancia), debajo el
árbol en 3 secciones con nodos como filas: nombre+descripción+coste, estado
(✔ comprado / comprable / 🔒 requiere el anterior o faltan puntos), confirmación al gastar,
y contador "Puntos: gastados/total". Nodo comprado = estilo `:disabled` con ✔ (patrón §4.3).
