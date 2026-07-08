/* ============================================================================
   AUDIO — motor de síntesis (Web Audio API), TODO generado por código.
   Cero archivos externos. Ver ARQUITECTURA-SONIDO.md.
   ============================================================================
   Opt-in respetuoso: el AudioContext NO se crea hasta el primer gesto del
   usuario (política de autoplay). `Audio.prefs` persiste en localStorage y se
   sincroniza vía state.ajustes. Familia tímbrica coherente: ondas cálidas
   (triangular/seno) + reverb corta compartida → "todo suena al mismo bar".
   Carga como <script src="audio.js"> → global `Audio`.
   ============================================================================ */
(function (raiz) {
  'use strict';

  const CLAVE = 'imperio_ajustes';
  // Este objeto es la bolsa de PREFERENCIAS del jugador (state.ajustes): audio + otras opciones
  // de presentación como `sinBienvenida` (no mostrar el resumen de vuelta). Todo se sincroniza
  // igual (localStorage + state.ajustes con fusión por ts).
  const PREFS_DEFECTO = { audioVol: 0.6, efectos: true, musica: false, sinBienvenida: false };
  let prefs = cargarPrefs();
  function cargarPrefs() {
    try { const p = JSON.parse(localStorage.getItem(CLAVE) || '{}');
      return { audioVol: clamp(p.audioVol, 0, 1, PREFS_DEFECTO.audioVol),
        efectos: p.efectos !== undefined ? !!p.efectos : PREFS_DEFECTO.efectos,
        musica: p.musica !== undefined ? !!p.musica : PREFS_DEFECTO.musica,
        sinBienvenida: p.sinBienvenida !== undefined ? !!p.sinBienvenida : PREFS_DEFECTO.sinBienvenida }; }
    catch { return { ...PREFS_DEFECTO }; }
  }
  function clamp(n, a, b, def) { n = Number(n); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : def; }
  function guardarPrefs() { try { localStorage.setItem(CLAVE, JSON.stringify(prefs)); } catch {} }

  let ctx = null, master = null, sfxBus = null, musicBus = null, reverb = null, musica = null;

  // Reverb corta por convolución: impulso sintético (ruido con caída exponencial).
  function crearReverb() {
    const seg = 0.6, len = Math.floor(ctx.sampleRate * seg);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const conv = ctx.createConvolver(); conv.buffer = buf; return conv;
  }

  // Se llama SOLO desde un gesto del usuario (el juego lo engancha al primer pointerdown/keydown).
  function despertar() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = raiz.AudioContext || raiz.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = prefs.audioVol; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); musicBus = ctx.createGain(); musicBus.gain.value = 0.5;
    reverb = crearReverb();
    const revGain = ctx.createGain(); revGain.gain.value = 0.18; reverb.connect(revGain).connect(master);
    sfxBus.connect(master); sfxBus.connect(reverb);  // los SFX comparten la reverb (cohesión)
    musicBus.connect(master);
    if (prefs.musica) arrancarMusica();
  }

  /* ---------- primitivas de síntesis ---------- */
  // Una "voz": oscilador con envolvente ADSR simple; se autodestruye al acabar (sin fugas).
  function voz({ tipo = 'triangle', freq = 440, freqFin, t0 = 0, dur = 0.15, gain = 0.3, dest }) {
    const ini = ctx.currentTime + t0;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = tipo; osc.frequency.setValueAtTime(freq, ini);
    if (freqFin) osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqFin), ini + dur);
    g.gain.setValueAtTime(0, ini);
    g.gain.linearRampToValueAtTime(gain, ini + Math.min(0.02, dur * 0.2));   // ataque
    g.gain.exponentialRampToValueAtTime(0.0001, ini + dur);                  // caída
    osc.connect(g).connect(dest || sfxBus);
    osc.start(ini); osc.stop(ini + dur + 0.02);
  }
  // Ráfaga de ruido filtrado (chorros, swooshes, chispa).
  function ruido({ t0 = 0, dur = 0.15, gain = 0.2, tipo = 'bandpass', freq = 1000, q = 1, dest }) {
    const ini = ctx.currentTime + t0, len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filt = ctx.createBiquadFilter(); filt.type = tipo; filt.frequency.value = freq; filt.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, ini);
    g.gain.exponentialRampToValueAtTime(0.0001, ini + dur);
    src.connect(filt).connect(g).connect(dest || sfxBus);
    src.start(ini); src.stop(ini + dur);
  }
  const N = { do: 261.6, re: 293.7, mi: 329.6, fa: 349.2, sol: 392, la: 440, si: 493.9,
    do2: 523.3, mi2: 659.3, sol2: 784, do3: 1046.5 };

  /* ---------- paleta de sonidos (misma familia tímbrica) ---------- */
  const SONIDOS = {
    servir()   { voz({ tipo: 'triangle', freq: 660, freqFin: 520, dur: 0.12, gain: 0.28 });
                 ruido({ dur: 0.08, gain: 0.06, tipo: 'highpass', freq: 3000 }); },
    mejora()   { voz({ freq: N.mi2, dur: 0.09, gain: 0.24 }); voz({ freq: N.sol2, t0: 0.08, dur: 0.12, gain: 0.24 }); },
    abrir_bar(){ [N.do2, N.mi2, N.sol2].forEach((f, i) => voz({ freq: f, t0: i * 0.02, dur: 0.4, gain: 0.16 }));
                 ruido({ dur: 0.35, gain: 0.12, tipo: 'lowpass', freq: 1200 }); },
    moneda()   { voz({ tipo: 'sine', freq: 990, freqFin: 1180, dur: 0.09, gain: 0.2 }); },
    reforma()  { [N.do2, N.mi2, N.sol2].forEach((f, i) => voz({ freq: f, t0: i * 0.14, dur: 0.5, gain: 0.24 }));
                 voz({ freq: N.do3, t0: 0.42, dur: 0.5, gain: 0.2 }); },
    punta_on() { voz({ tipo: 'sine', freq: N.la, dur: 0.22, gain: 0.2 }); voz({ tipo: 'sine', freq: N.do2, t0: 0.22, dur: 0.28, gain: 0.2 }); },
    pedido_ok(){ voz({ tipo: 'sine', freq: N.sol2, dur: 0.12, gain: 0.22 }); voz({ tipo: 'sine', freq: N.do3, t0: 0.11, dur: 0.18, gain: 0.22 }); },
    receta()   { voz({ tipo: 'sine', freq: N.do3, dur: 0.18, gain: 0.18 }); voz({ tipo: 'sine', freq: N.mi2 * 2, t0: 0.14, dur: 0.22, gain: 0.16 }); },
    coleccion(){ [N.do2, N.mi2, N.sol2, N.do3].forEach((f, i) => voz({ freq: f, t0: i * 0.12, dur: 0.6, gain: 0.22 }));
                 voz({ tipo: 'sine', freq: N.do3 * 1.5, t0: 0.5, dur: 0.6, gain: 0.14 }); },
    pase_nivel(){ voz({ freq: N.sol, dur: 0.12, gain: 0.22 }); voz({ freq: N.do3, t0: 0.11, dur: 0.16, gain: 0.2 }); },
    error()    { voz({ tipo: 'triangle', freq: 330, freqFin: 220, dur: 0.16, gain: 0.18 }); },
    ui()       { voz({ tipo: 'sine', freq: 880, dur: 0.035, gain: 0.1 }); },
    propina()  { voz({ tipo: 'sine', freq: 990, freqFin: 1180, dur: 0.09, gain: 0.18 });
                 voz({ tipo: 'sine', freq: N.do3, t0: 0.09, dur: 0.16, gain: 0.16 }); },
  };

  /* ---------- ambiente de bar (murmullo + pad, OFF por defecto) ---------- */
  function arrancarMusica() {
    if (!ctx || musica) return;
    const grupo = ctx.createGain(); grupo.gain.value = 0; grupo.connect(musicBus);
    grupo.gain.linearRampToValueAtTime(1, ctx.currentTime + 2);
    // murmullo: ruido rosa aproximado (paso-banda bajo) en bucle
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b0 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99 * b0 + 0.01 * w; d[i] = b0 * 3; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = 500; filt.Q.value = 0.7;
    const mg = ctx.createGain(); mg.gain.value = 0.06;
    src.connect(filt).connect(mg).connect(grupo); src.start();
    // pad: dos osciladores que respiran con un LFO lento
    const pad = ctx.createGain(); pad.gain.value = 0.04; pad.connect(grupo);
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain();
    lfo.frequency.value = 0.08; lfoG.gain.value = 0.03; lfo.connect(lfoG).connect(pad.gain); lfo.start();
    [N.do / 2, N.sol / 2].forEach(f => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      o.connect(pad); o.start(); });
    musica = { grupo };
  }
  function pararMusica() {
    if (!musica) return; const g = musica.grupo;
    try { g.gain.linearRampToValueAtTime(0, ctx.currentTime + 1); } catch {}
    // los nodos siguen vivos pero mudos; recrear música re-arranca uno nuevo — barato y raro
    musica = null;
  }

  const Audio = {
    get prefs() { return { ...prefs }; },
    despertar,
    play(id) { if (!prefs.efectos || !ctx) return; const s = SONIDOS[id]; if (s) try { s(); } catch {} },
    // Ajustes (desde la UI): persisten y aplican al instante.
    setVolumen(v) { prefs.audioVol = clamp(v, 0, 1, prefs.audioVol); if (master) master.gain.value = prefs.audioVol; guardarPrefs(); },
    setEfectos(on) { prefs.efectos = !!on; guardarPrefs(); },
    setMusica(on) { prefs.musica = !!on; guardarPrefs(); if (ctx) { on ? arrancarMusica() : pararMusica(); } },
    setBienvenida(mostrar) { prefs.sinBienvenida = !mostrar; guardarPrefs(); }, // mostrar=true → sinBienvenida=false
    // Sincronización con state.ajustes (ts-merge en el backend): adoptar lo que llegue del guardado.
    adoptar(ajustes) {
      if (!ajustes || typeof ajustes !== 'object') return;
      prefs = { audioVol: clamp(ajustes.audioVol, 0, 1, prefs.audioVol),
        efectos: ajustes.efectos !== undefined ? !!ajustes.efectos : prefs.efectos,
        musica: ajustes.musica !== undefined ? !!ajustes.musica : prefs.musica,
        sinBienvenida: ajustes.sinBienvenida !== undefined ? !!ajustes.sinBienvenida : prefs.sinBienvenida };
      guardarPrefs();
      if (master) master.gain.value = prefs.audioVol;
      if (ctx) { if (prefs.musica && !musica) arrancarMusica(); if (!prefs.musica && musica) pararMusica(); }
    },
    IDS: Object.keys(SONIDOS),
  };
  raiz.Audio = Audio;
})(typeof window !== 'undefined' ? window : globalThis);
