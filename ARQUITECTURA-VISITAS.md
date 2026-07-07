# Arquitectura — VISITAS entre compañeros de clan (solo lectura)

Rama `feature/visitas` desde `feature/recetario` (punta real). CONSERVADOR a propósito:
solo lectura entre MIEMBROS DEL MISMO CLAN — no es el compartir-mapas público (aparcado por
moderación, ARQUITECTURA-CIUDAD.md §7). Sin ranking de ciudades (evita competición tóxica
sin moderación; anotado como decisión futura del dueño).

## 1. Privacidad: proyección pública con LISTA BLANCA (riesgo nº1)
`proyeccionPublica(state, player)` (src/lib/proyeccion.js) construye la vista por **PICK
explícito** (jamás por delete — a prueba de campos futuros):
- `nombre` (nombre público del jugador), `mapa` (state.mapa: lo que el editor hizo),
- `bares`: solo `[{ab, tema, nom}]` — QUÉ se ve, nunca niveles/economía.
NADA MÁS. Ni email, dinero, gemas, tokens, misiones, pase, talentos, plantilla, pedidos,
recetario, totalGanado… **Test anti-fuga**: proyectar un state con TODOS los campos actuales
+ uno futuro inventado → el resultado contiene EXACTAMENTE las claves de la lista blanca.

## 2. Endpoints (autorización server-side en CADA petición)
- `GET /clans/miembros` (auth): compañeros del MISMO clan con `{playerId, nombre, likes,
  yaPropinaHoy, yaMeGusta}` (playerId = UUID opaco, necesario para visitar).
- `GET /visita/:playerId` (auth): 403 si el objetivo no comparte clan contigo (se comprueba
  contra la BD, nunca contra lo que diga el cliente). Devuelve la proyección + contadores.
- `POST /visita/:playerId/propina` y `/like`: mismo control 403 + no a ti mismo.

## 3. Propina diaria (mutua) y me-gusta
- **Propina = 2 💎 para AMBOS** (mutua: incentiva visitar). **Por qué gemas y no dinero**:
  el dinero en mano escala con el ritmo del receptor → granja entre cuentas; las gemas son
  moneda cosmética FIJA definida en servidor — cero impacto en producción y **cero en
  totalGanado** (test explícito de ranking intacto). 1 por visitante/día UTC
  (PK `propinas(dia, de_id, a_id)` = anti-duplicado y anti-replay natural), **tope de 10
  recibidas/día** (429), todo en transacción BEGIN IMMEDIATE (mismo rigor que aportes).
- **Me gusta**: 1 por visitante, persistente (PK `likes_ciudad(de_id, a_id)`), contador
  visible en la lista y en la visita.

## 4. Modo visita en el cliente (readonly de verdad)
Reutiliza el renderer: snapshot del estado visual propio → `recargarCiudad(mapa visitado)` +
`{ab, tema, nom}` visuales → banner fijo "🏙️ Visitando la ciudad de X" con ❤️/🍺/Volver.
Mientras dura: **tickEconomia y autoguardado PAUSADOS** (jamás se serializa el estado ajeno),
sin editor, sin entrar a bares (movimiento libre, puertas inertes); peatones/día-noche/humo
siguen vivos. Volver restaura el snapshot y reanuda.
