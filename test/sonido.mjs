// SONIDO/JUICE — lo testeable bajo Node: la fusión ts de las preferencias de audio y la
// tolerancia del registro central (Juego.evento) a eventos desconocidos. El audio en sí
// (Web Audio) y el juice visual (canvas) son de navegador y se prueban a mano (HANDOFF-SONIDO.md).
import { fusionarEstados } from '../src/lib/mergeEstado.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- state.ajustes: preferencia por ts (como skinActual) ---------- */
const A = { ts: 100, ajustes: { audioVol: 0.6, efectos: true, musica: false } };
const B = { ts: 200, ajustes: { audioVol: 0.2, efectos: false, musica: true } };

ok(fusionarEstados(A, B).ajustes.audioVol === 0.2 && fusionarEstados(A, B).ajustes.musica === true,
  'ajustes: gana el state con ts más reciente (entrante más nuevo)');
ok(fusionarEstados(B, A).ajustes.audioVol === 0.2,
  'ajustes: gana el ts más reciente sin importar el orden anterior/entrante (converge)');
ok(fusionarEstados({ ts: 5, ajustes: { audioVol: 0.9, efectos: true, musica: false } },
  { ts: 1 }).ajustes.audioVol === 0.9,
  'ajustes: si solo un lado los trae, se conservan (no se pierden por un guardado sin ellos)');
ok(!('ajustes' in fusionarEstados({ ts: 1 }, { ts: 2 })),
  'ajustes: campo OPCIONAL — si ningún lado los trae, no se materializa (cliente viejo)');
// el resto del progreso no se ve afectado por añadir ajustes
const f = fusionarEstados({ ts: 1, dinero: 100, ajustes: { audioVol: 1 } }, { ts: 2, dinero: 50 });
ok(f.dinero === 100 && f.ajustes.audioVol === 1, 'ajustes no interfiere con la fusión del resto (dinero = máximo)');

/* ---------- registro central: tolerante a eventos desconocidos ---------- */
{
  const llamados = [];
  globalThis.Audio = { play: (id) => llamados.push('sfx:' + id), IDS: ['servir'] };
  globalThis.Juice = { numeroFlotante: () => llamados.push('num'), particulas: () => llamados.push('part'),
    confeti: () => llamados.push('confeti') };
  await import('../web/juice-registro.js');
  const Juego = globalThis.Juego;
  let lanzo = false;
  try { Juego.evento('evento_que_no_existe'); Juego.evento('servir', { x: 1, y: 2, texto: '+5' }); }
  catch { lanzo = true; }
  ok(!lanzo, 'registro: un evento desconocido NO lanza (y uno conocido sí actúa)');
  ok(llamados.includes('sfx:servir') && llamados.includes('num'),
    'registro: "servir" dispara su sonido y su número flotante');
  ok(Juego.IDS.length >= 13 && Juego.IDS.includes('reforma'),
    'registro: expone el catálogo de eventos (≥13, incluye reforma)');
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de sonido fallida(s)`); process.exit(1); }
console.log('\n🔊 SONIDO/JUICE OK');
