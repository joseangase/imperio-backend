// PRUEBAS DE CONCURRENCIA Y ANTI-REPLAY — nada se pierde ni se duplica cuando varias
// peticiones del mismo jugador llegan a la vez (o cuando un cliente reenvía algo viejo).
// Los aportes de clan concurrentes tienen su prueba en test/clanes.mjs; aquí va el resto.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import { fechaUTC, idsMisionesDelDia, asegurarMisionesActualizadas } from '../src/lib/missions.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

const dir = mkdtempSync(join(tmpdir(), 'conc-'));
const rutaEventos = join(dir, 'eventos.json');
const enUnaHora = new Date(Date.now() + 3600_000).toISOString();
const haceUnaHora = new Date(Date.now() - 3600_000).toISOString();
writeFileSync(rutaEventos, JSON.stringify({ eventos: [],
  temporada: { id: 't-conc', inicio: haceUnaHora, fin: enUnaHora, xpMisionDiaria: 10, xpMisionSemanal: 25,
    niveles: [{ xp: 0, free: { tipo: 'gemas', cantidad: 10 } }] } }));

const db = migrate(openDb(':memory:'));
const server = createApp(db, { config: { rateAuthMax: 1000, rateMax: 100000, eventosFile: rutaEventos } }).listen(0);
const base = `http://localhost:${server.address().port}/api`;
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

try {
  /* ---------- 8 guardados simultáneos DIVERGENTES del mismo jugador ---------- */
  const R = await call('POST', '/register', { body: { email: 'con@bar.es', password: 'concurrencia1', name: 'Con', country: 'ES' } });
  const tk = R.data.token;
  // cada "dispositivo" sube una fuente distinta y trae una skin distinta: la fusión debe
  // quedarse con TODO (máximo por casilla, unión de conjuntos), llegue en el orden que llegue
  const dispositivos = Array.from({ length: 8 }, (_, d) => {
    const n = [0, 0, 0, 0, 0, 0, 0]; n[d % 7] = d + 1;
    return { v: 4, ts: 1000 + d, dinero: 100 + d, gemas: 10 * d, estrellas: 0, skins: [0, d % 4],
      bares: [{ ab: true, tema: 0, nom: 'Bar Paco', n }] };
  });
  const guardados = await Promise.all(dispositivos.map(st =>
    call('PUT', '/save', { token: tk, body: { state: st, totalGanado: 500 } })));
  ok(guardados.every(g => g.status === 200), 'concurrencia: los 8 guardados simultáneos entran');
  const tras = await call('GET', '/save', { token: tk });
  const n = tras.data.state.bares[0].n;
  const esperadoN = [8, 2, 3, 4, 5, 6, 7]; // máximo por casilla de los 8 dispositivos (d%7 → nivel d+1)
  ok(JSON.stringify(n) === JSON.stringify(esperadoN),
    `concurrencia: niveles finales = máximo por casilla de TODOS los dispositivos (${JSON.stringify(n)})`);
  ok(tras.data.state.gemas === 70 && tras.data.state.dinero === 107,
    'concurrencia: dinero/gemas = máximo (ningún guardado pisa a otro)');
  ok(JSON.stringify([...tras.data.state.skins].sort()) === JSON.stringify([0, 1, 2, 3]),
    'concurrencia: las skins de todos los dispositivos se conservan (unión)');

  /* ---------- reclamo de misión: doble disparo simultáneo y replay ---------- */
  const hoy = fechaUTC();
  const idServir = idsMisionesDelDia(hoy).ids[0];
  const estado = { v: 4, ts: 2000, dinero: 10, gemas: 0, bares: [{ ab: true, n: [0, 0, 0, 0, 0, 0, 0] }] };
  asegurarMisionesActualizadas(estado);
  if (idServir === 1) estado.misiones.progresoDiario.clicsGrifo = 999999;
  else if (idServir === 2) estado.misiones.progresoDiario.gananciaPorBar = { 0: 999999 };
  else estado.misiones.progresoDiario.baresServidos = [0, 1, 2];

  const M = await call('POST', '/register', { body: { email: 'replay@bar.es', password: 'concurrencia2', name: 'Rep', country: 'ES' } });
  const tm = M.data.token;
  await call('PUT', '/save', { token: tm, body: { state: estado, totalGanado: 0 } });

  // DOBLE DISPARO: dos reclamos simultáneos del MISMO state sin marcar → solo uno puede cobrar
  const [c1, c2] = await Promise.all([
    call('POST', '/missions/claim', { token: tm, body: { state: estado, id: idServir, periodo: 'diaria' } }),
    call('POST', '/missions/claim', { token: tm, body: { state: estado, id: idServir, periodo: 'diaria' } }),
  ]);
  const exitos = [c1, c2].filter(c => c.status === 200);
  ok(exitos.length === 1, 'anti-replay: de dos reclamos SIMULTÁNEOS de la misma misión, solo uno cobra');
  const totalTrasClaim = exitos[0]?.data.totalGanado ?? 0;

  // REPLAY: reenviar más tarde el state VIEJO (sin la misión marcada) tampoco vuelve a cobrar
  const c3 = await call('POST', '/missions/claim', { token: tm, body: { state: estado, id: idServir, periodo: 'diaria' } });
  ok(c3.status === 409 && c3.data.error === 'ya_reclamada',
    'anti-replay: reenviar un state viejo sin la misión marcada NO la cobra otra vez (el servidor recuerda)');
  const lb = await call('GET', '/leaderboard/me', { token: tm });
  ok(lb.data.world.totalGanado === totalTrasClaim,
    'anti-replay: el total del ranking solo subió UNA vez');

  // XP del pase: el doble disparo tampoco lo duplica (solo el reclamo ganador sumó XP)
  const sv = await call('GET', '/save', { token: tm });
  ok(sv.data.state.pase && sv.data.state.pase.xp === 10,
    'anti-replay: el XP del pase de temporada se concedió exactamente una vez');

  // pase falsificado vía /missions/claim: el strip también aplica aquí (no solo en /save)
  const estadoFalso = JSON.parse(JSON.stringify(sv.data.state));
  estadoFalso.pase = { id: 't-conc', xp: 99999, misiones: [], reclamados: [], premium: true };
  await call('POST', '/missions/claim', { token: tm, body: { state: estadoFalso, id: idServir, periodo: 'diaria' } }); // 409, da igual
  const sv2 = await call('GET', '/save', { token: tm });
  ok(sv2.data.state.pase.xp === 10 && sv2.data.state.pase.premium === false,
    'anti-falsificación: un pase inflado dentro del state de /missions/claim se ignora (propiedad del servidor)');

  /* ---------- pase: doble reclamo simultáneo del mismo nivel ---------- */
  const [p1, p2] = await Promise.all([
    call('POST', '/pase/reclamar', { token: tm, body: { nivel: 0, via: 'free' } }),
    call('POST', '/pase/reclamar', { token: tm, body: { nivel: 0, via: 'free' } }),
  ]);
  ok([p1, p2].filter(p => p.status === 200).length === 1,
    'concurrencia: de dos reclamos simultáneos del mismo nivel del pase, solo uno entrega');
} finally {
  server.close();
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de concurrencia fallida(s)`); process.exit(1); }
console.log('\n🔀 CONCURRENCIA Y ANTI-REPLAY OK');
