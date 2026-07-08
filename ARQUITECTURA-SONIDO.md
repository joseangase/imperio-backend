# Arquitectura — SONIDO y JUICE (vida sensorial)

Rama `feature/sonido-juice` desde `integracion` (la punta con las 11 features). Solo frontend
sensorial: NO toca economía, guardado (salvo `state.ajustes`, opcional) ni backend.

## 1. Principios
- **Todo generado por código** (Web Audio API): osciladores + envolventes ADSR + ruido filtrado.
  CERO archivos externos, CERO licencias — coherente con el proyecto autocontenido.
- **Opt-in respetuoso**: el `AudioContext` NO se crea hasta el PRIMER gesto del usuario
  (política de autoplay). Por defecto tras ese gesto: **efectos ON a volumen moderado (0.6),
  música OFF** (conservador; se cambia en `Audio.PREFS_DEFECTO` o desde ajustes).
- **Presupuesto de rendimiento**: el juice no quema el margen (~240×). Voces de audio efímeras
  (se autodestruyen al acabar la envolvente); partículas con tope global y cola que descarta lo
  menos importante; confeti degradado en móvil (menos piezas).

## 2. `web/audio.js` — motor + paleta sonora
Familia tímbrica coherente: **onda triangular/sinusoidal cálida** (nada de sierra estridente),
reverb corta compartida (convolver con impulso sintético) para que todo "suene al mismo bar".
Un `master → musicBus / sfxBus` con ganancias independientes. `Audio.play(id)` busca el diseño
en la tabla y lo instancia; un `id` desconocido no lanza (registro central tolerante).

| id | diseño | dur |
|---|---|---|
| `servir` | pluck triangular 660→550 Hz, envolvente corta, pizca de ruido (chorro) | 120 ms |
| `mejora` | dos notas ascendentes (compra, arpegio mayor) | 180 ms |
| `abrir_bar` | acorde cálido breve + swoosh de ruido filtrado (persiana) | 400 ms |
| `moneda` | ping brillante 990 Hz con vibrato leve (cobro/ingreso) | 100 ms |
| `reforma` | fanfarria de 3 notas (arpegio mayor ascendente) | 900 ms |
| `punta_on` | sirena suave de 2 tonos (alerta amable) | 500 ms |
| `pedido_ok` | campanita doble ascendente | 300 ms |
| `receta` | glockenspiel de 2 notas cristalinas | 350 ms |
| `coleccion` | fanfarria corta + brillo (mayor que reforma en registro) | 1200 ms |
| `pase_nivel` | ping doble grave→agudo | 250 ms |
| `error` | dos notas descendentes suaves (no estridente) | 200 ms |
| `ui` | clic tenue muy corto (tap de botón) | 40 ms |
| `propina` | moneda + campanita (social) | 250 ms |

**Música ambiente** (opcional, OFF por defecto): en vez de melodía (la síntesis melódica queda
robótica), un **AMBIENTE de bar**: murmullo = ruido rosa filtrado (paso-banda ~500 Hz) muy
bajo + un pad de dos acordes que respira con LFO lento. Decisión documentada: es "ambiente",
no "música con melodía" — más digno por síntesis. Apagable; densidad sutil de día, un pelín más
de noche (opcional, barato).

## 3. `web/efectos.js` — juice visual (ampliar, no duplicar)
- `Juice.numeroFlotante(x, y, texto, color)`: número de € que sube y se desvanece (~700 ms).
- `Juice.particulas(x, y, n, color)`: chispas breves al comprar/abrir (~500 ms).
- `Juice.confeti(n)`: celebración de hito, cae desde arriba (~1.5 s), degradado en móvil.
- `Juice.actualizar(dt)` + `Juice.dibujar(ctx, cx, cy)`: se llaman en el bucle; TOPE global de
  piezas (`MAX_PIEZAS`), la cola descarta las más viejas de menor prioridad.
- Micro-pulso de botón: clase CSS `.juice-pop` (transform breve), sin JS por frame.

## 4. Registro central `web/juice-registro.js`
UN solo mapa `evento → {sonido, visual}`. El juego llama `Juego.evento('servir', {x,y,monto})`
en los puntos de enganche; el registro decide qué sonido y qué juice. Nada de llamadas a
`Audio.play`/`Juice.*` dispersas: si mañana se rediseña un sonido, se toca UNA tabla. Un evento
desconocido se ignora sin romper (probado).

## 5. Preferencias (`state.ajustes`, opcional + ts-merge)
`ajustes = { audioVol: 0.6, efectos: true, musica: false }`. Persistencia doble:
- **localStorage `imperio_ajustes`**: fuente inmediata en ESTE dispositivo (aplica antes de
  cualquier sync, como `idiomaActual`).
- **`state.ajustes`**: sincroniza entre dispositivos. `mergeEstado.js`: **preferencia por `ts`**
  (como `skinActual` — no hay "más correcto" entre dos elecciones humanas). Campo OPCIONAL: un
  cliente viejo lo ignora; una partida sin `ajustes` usa los defectos. Prueba de fusión incluida.
- Vibración: se respeta lo YA existente (horas punta usa `Notificaciones.activadas()`); no se
  añade un opt-out nuevo — la vibración sigue atada a ese permiso.

## 6. Qué NO se hace
Sin archivos de audio, sin música melódica (ambiente en su lugar, justificado), sin tocar
economía/backend, tutorial EN PAUSA.
