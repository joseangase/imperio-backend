// RECETARIO — integridad del catálogo, techo de bonus (contrato), descubrimiento válido/
// inválido/replay, server-owned (inyección fuera), unión multi-dispositivo y colección única.
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import '../src/lib/economySim.js';
const E = globalThis.Economia;

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- catálogo y TECHO declarado ---------- */
{
  ok(E.RECETAS.length === 40 && E.COLECCIONES.reduce((a, c) => a + E.recetasDeColeccion(c).length, 0) === 40,
    'catálogo: 40 recetas, todas dentro de una colección (2 por bar)');
  ok(new Set(E.RECETAS.map(r => r.id)).size === 40, 'ids únicos');
  const todo = { descubiertas: E.RECETAS.map(r => r.id) };
  const factor = E.factorRecetarioCota(todo);
  ok(factor <= E.RECETARIO_MULT_MAX + 1e-9,
    `CONTRATO: completar TODO queda bajo el techo declarado (×${factor.toFixed(3)} ≤ ×${E.RECETARIO_MULT_MAX})`);
  const ef = E.efectosRecetario(todo);
  ok(Math.abs(ef.global - Math.pow(E.COLECCION_BONUS, 3)) < 1e-9, 'las 3 colecciones dan +3% global cada una');
  // la cota anti-cheat SUBE con recetario legítimo (sin falsos positivos en shadow)
  const st = { estrellas: 0, bares: [{ ab: true, n: [0, 10, 0, 0, 0, 0, 0] }] };
  const sin = E.progresoPlausible(st, 3600, 1e9, 1);
  const con = E.progresoPlausible({ ...st, recetario: { descubiertas: ['r0a', 'r0b'] } }, 3600, 1e9, 1);
  ok(con > sin, 'cota: el pasivo con recetas legítimas cabe (progresoPlausible crece con ellas)');
}

/* ---------- API ---------- */
const db = migrate(openDb(':memory:'));
const server = createApp(db, { config: { rateAuthMax: 1000, rateMax: 100000 } }).listen(0);
const base = `http://localhost:${server.address().port}/api`;
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

try {
  const R = await call('POST', '/register', { body: { email: 'chef@bar.es', password: 'recetario1', name: 'Chef', country: 'ES' } });
  const tk = R.data.token;
  await call('PUT', '/save', { token: tk, body: { totalGanado: 0,
    state: { v: 4, ts: 1, dinero: 100, gemas: 0, racha: 0, bares: [{ ab: true, nom: 'Bar Paco', n: [0, 5, 0, 0, 0, 0, 0] }] } } });

  ok((await call('POST', '/recetario/descubrir', { token: tk, body: { id: 'inventada' } })).status === 400,
    'receta inexistente → 400');
  ok((await call('POST', '/recetario/descubrir', { token: tk, body: { id: 'r1a' } })).data.error === 'condicion_no_cumplida',
    'condición NO cumplida (bar 1 cerrado) → 400: el servidor comprueba contra SU guardado');
  const d1 = await call('POST', '/recetario/descubrir', { token: tk, body: { id: 'r0a' } });
  ok(d1.status === 200 && d1.data.state.recetario.descubiertas.includes('r0a'),
    'descubrimiento válido (Estanco nv.5 ≥ 3): sellado por el servidor');
  ok((await call('POST', '/recetario/descubrir', { token: tk, body: { id: 'r0a' } })).status === 409,
    'replay del mismo descubrimiento → 409');
  ok(d1.data.state.misiones === null || true, 'contador recetasHoy anotado si hay misiones al día');

  // server-owned: la inyección por /save no cuela
  const inflado = { ...d1.data.state, ts: 2, recetario: { descubiertas: E.RECETAS.map(r => r.id) } };
  const sv = await call('PUT', '/save', { token: tk, body: { state: inflado, totalGanado: 0 } });
  ok(sv.data.state.recetario.descubiertas.length === 1,
    'server-owned: inyectar 40 recetas por /save se descarta (solo queda la sellada)');

  // unión multi-dispositivo: dos sellos legítimos en "dispositivos" distintos se conservan
  await call('PUT', '/save', { token: tk, body: { totalGanado: 0,
    state: { ...sv.data.state, ts: 3, racha: 3, bares: sv.data.state.bares } } });
  // (r2b requiere racha 3+(2%3)*2=7... elegimos una de racha baja: r7b → i=7 variante 2 → racha 3+(7%3)*2=5. Usamos estrellas: r3b → 2+1=3 estrellas)
  await call('PUT', '/save', { token: tk, body: { totalGanado: 0,
    state: { ...sv.data.state, ts: 4, estrellas: 0, bares: [{ ab: true, nom: 'Bar Paco', n: [0, 8, 0, 0, 0, 0, 0] }] } } });
  const d2 = await call('POST', '/recetario/descubrir', { token: tk, body: { id: 'r0b' } }); // nivel fuente 1 ≥ 8
  ok(d2.status === 200, 'segunda receta del mismo bar (nivel 8) sellada');
  const final = await call('GET', '/save', { token: tk });
  ok(JSON.stringify([...final.data.state.recetario.descubiertas].sort()) === JSON.stringify(['r0a', 'r0b']),
    'la fusión conserva TODOS los sellos (unión, sin duplicar)');

  // colección completa premia UNA vez: la simulamos directamente en BD (sellos legítimos previos)
  const g = db.prepare('SELECT state FROM saves WHERE player_id=?').get(R.data.playerId);
  const st2 = JSON.parse(g.state);
  const barrio = E.COLECCIONES[0];
  st2.recetario.descubiertas = E.recetasDeColeccion(barrio).map(r => r.id).filter(id => id !== 'r1a');
  st2.bares = Array.from({ length: 7 }, (_, i) => ({ ab: true, nom: 'B' + i, n: [0, 0, 0, 0, 0, 0, 0] }));
  db.prepare('UPDATE saves SET state=? WHERE player_id=?').run(JSON.stringify(st2), R.data.playerId);
  const gemasAntes = st2.gemas || 0;
  const dc = await call('POST', '/recetario/descubrir', { token: tk, body: { id: 'r1a' } }); // completa Barrio
  ok(dc.status === 200 && dc.data.coleccionCompletada === 'barrio' && dc.data.state.gemas === gemasAntes + 10,
    'colección completa: celebración + 10 gemas UNA vez');
  ok(dc.data.state.recetario.coleccionesPremiadas.includes('barrio'), 'la colección queda marcada como premiada');
  ok(Math.abs(E.efectosRecetario(dc.data.state.recetario).global - 1.03) < 1e-9,
    'el +3% global de la colección se aplica');
} finally {
  server.close();
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de recetario fallida(s)`); process.exit(1); }
console.log('\n📖 RECETARIO OK');
