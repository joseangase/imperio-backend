# HANDOFF — BIENVENIDA DE VUELTA (rama `feature/bienvenida`)

2026-07-07. **Suite en VERDE (17 bloques; bienvenida con 20 aserciones bajo Node). Sin fusionar
a main.** Diseño en `ARQUITECTURA-BIENVENIDA.md`. Solo frontend sensorial.

## Qué hay
- **El cálculo offline NO se toca** (regla sagrada): se extrajo a `regresoOffline(seg)` con la
  fórmula BYTE A BYTE de siempre (`floor(ingresosPorSeg() * min(seg, tope10h+talentosIMPERIO) *
  multPasivo())`). El modal solo PRESENTA ese mismo `g` — **shown === applied**, verificado en
  navegador (`_simularAusencia` aplica exactamente lo que muestra, a `dinero` y `totalGanado`).
- **`web/bienvenida.js`** (lógica pura, testable): `debeMostrar` (umbral 10 min + guards de
  onboarding / ganancia / preferencia) y `novedades` (tablón ordenado por importancia, sin
  líneas vacías, capado a 5).
- **Modal** con contador animado (easeOutCubic ~800 ms, moneda cayendo throttled, ta-chán al
  abrir), líneas de novedad con **deep-link** (candidatos 👨‍🍳, misiones 📋, racha 🎁, evento 🎪,
  clan 🍻, hora punta 🔥). Datos todos locales salvo el bote del clan (`GET /clans/mio`, endpoint
  EXISTENTE, best-effort). Cerrable con la ✕ de siempre.
- **Preferencia "Resumen al volver"** en Tienda → 🔊 Sonido (`Audio.prefs.sinBienvenida`,
  sincronizada por `ts` como el resto de ajustes). i18n es/en.

## Decisiones de umbral (por defecto, conservadoras)
- **Aparece** solo con ausencia **> 10 min** (`UMBRAL_BIENVENIDA` en el HTML) y ganancia > 0.
- **Jamás en la primera sesión / onboarding** (guard `tutorialHecho`): no interfiere con el
  tutorial EN PAUSA.
- Ausencias de 10 s–10 min: el dinero se aplica IGUAL (economía intacta), pero sin modal (antes
  salía hasta para 15 s — eso era spam). No es cambio de economía, solo de presentación.

## Cómo probar sin esperar horas
Backend + web de siempre. Si el service worker sirve una versión vieja, recarga 2 veces (o en
DevTools → Application → desregistra el SW). Entra a una partida (con al menos un bar con
ingreso) y en la consola:
```js
tutorialHecho = true;           // (una cuenta ya jugada lo tiene)
_simularAusencia(30)            // simula 30 min fuera → devuelve el € aplicado (== el del contador)
_simularAusencia(60*15)         // 15 h → capa a 10h+talentos y muestra "tope alcanzado"
```
El modal se abre con el contador y las líneas de novedad; los botones "Ir" deep-linkean.
Para ver más líneas: ten candidatos sin fichar con hueco, misiones diarias completadas, la
racha sin reclamar (`diarioHoy=false`), o un evento activo.

## Pendientes tuyos
1. Revisar/fusionar (encima de `integracion`; **la cadena ya suma 11 ramas de features**).
2. El umbral (600 s) y el orden/límite de líneas están en `web/bienvenida.js` y el HTML — a
   gusto. 3. Nota: en web puro el "regreso" real ocurre al volver la pestaña al primer plano
   (`visibilitychange`); un reload completo resetea `ultimaActividad` (no se serializa) → no hay
   regreso offline en un reload, solo en foreground. Es el comportamiento offline PREEXISTENTE;
   si algún día quieres offline persistente entre cierres, sería otra tarea (y tocaría el
   cálculo — fuera del alcance sagrado de esta).
