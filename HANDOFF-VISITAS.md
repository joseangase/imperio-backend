# HANDOFF — VISITAS de clan (rama `feature/visitas`)

2026-07-07. **Suite en VERDE (15 bloques; visitas con 14 aserciones). Sin fusionar a main.**
Diseño en `ARQUITECTURA-VISITAS.md`. Solo lectura entre MIEMBROS DEL MISMO CLAN — no es el
compartir-mapas público (sigue aparcado por moderación).

## Qué hay
- **Privacidad primero**: proyección pública por LISTA BLANCA (`src/lib/proyeccion.js`:
  nombre, mapa, bares solo `{ab,tema,nom}`) construida por PICK — con TEST ANTI-FUGA a prueba
  de campos futuros (un state completo + campo inventado produce EXACTAMENTE la lista blanca;
  ni email, dinero, pase ni niveles se serializan).
- **Autorización server-side en cada petición**: mismo clan AHORA contra la BD (403 si no).
- **Propina diaria MUTUA de 2 💎 fijas** (decisión: gemas y no dinero — el dinero escala con
  el receptor y sería granja entre cuentas; jamás toca `totalGanado`, test explícito), PK
  `(dia,de,a)` anti-duplicado, **tope 10 recibidas/día** (429), transacción + concurrencia
  probada. **Me gusta** persistente (1/visitante), contador visible, SIN ranking de ciudades.
- **Modo visita**: sección "👥 Compañeros" en 🍻 Mi clan → 🏙️ Visitar → tu renderer con SU
  ciudad (mapa del editor, nombres y temáticas), banner con ❤️/🍺/Volver; economía, guardado,
  editor y puertas PAUSADOS (jamás se serializa lo ajeno); la vida (peatones, día/noche) sigue.

## Cómo probar con dos cuentas (5 min)
Backend + web de siempre (recarga 2 veces, SW v11). Navegador A: crea cuenta, edita tu ciudad
(🏗️), crea clan (🏆 → Mi clan). Navegador B (o ventana privada): cuenta nueva, únete al clan
desde el ranking. En B: 🏆 → "👥 Compañeros" → 🏙️ Visitar → verás SU ciudad editada con el
banner; 🍺 propina (+2💎 para ambos, botón queda "dada hoy"), ❤️ me gusta (persistente),
Volver. En A: recarga → +2💎 recibidas y ❤️ en su contador.

## Pendientes tuyos
1. Revisar/fusionar (encima de `feature/recetario`; **la cadena entera — 9 ramas — sigue
   esperando tu revisión desde `integracion`**). 2. Valores: 2💎/tope 10 en
   `src/routes/visitas.js`. 3. Si algún día quieres RANKING de ciudades (por likes), pediría
   antes: moderación de nombres de bar/ciudad visibles fuera del clan, anti-colusión de likes
   (clanes-granja) y decisión de si es global o por liga — mismo tratamiento conservador que
   el compartir-mapas público.
