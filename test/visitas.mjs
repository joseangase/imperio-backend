// VISITAS DE CLAN — anti-fuga de la proyección pública, autorización mismo-clan, propinas
// (duplicado/tope/concurrencia/ranking intacto) y me-gusta persistente.
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import { proyeccionPublica, CAMPOS_PUBLICOS } from '../src/lib/proyeccion.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- ANTI-FUGA: lista blanca a prueba de campos futuros ---------- */
{
  const stateCompleto = { v: 4, ts: 1, dinero: 999, gemas: 88, estrellas: 7, boostHasta: 1, totalGanado: 5e6,
    totalRun: 1, racha: 9, skinActual: 1, skins: [0, 1], temas: [0], misiones: { secreto: 1 }, tutorialHecho: true,
    mapa: { v: 1, marca: 'mi-ciudad' }, bares: [{ ab: true, tema: 2, nom: 'Bar Paco', n: [9, 9, 9, 9, 9, 9, 9] }],
    plantilla: [{ id: 'e-x' }], exPlantilla: [], talentos: { gastados: ['g1'] }, pase: { premium: true },
    pedidos: { total: 50 }, recetario: { descubiertas: ['r0a'] },
    campoFuturoSecreto: 'NO DEBE SALIR' };
  const p = proyeccionPublica(stateCompleto, { name: 'Ana', email: 'ana@secreta.es', token: 'tok' });
  ok(JSON.stringify(Object.keys(p).sort()) === JSON.stringify([...CAMPOS_PUBLICOS].sort()),
    'ANTI-FUGA: la proyección contiene EXACTAMENTE la lista blanca (un campo futuro no se cuela)');
  ok(!JSON.stringify(p).includes('secreta') && !JSON.stringify(p).includes('NO DEBE SALIR')
    && !JSON.stringify(p).includes('999') && !JSON.stringify(p).includes('premium'),
    'ANTI-FUGA: ni email, ni dinero, ni pase, ni campos futuros aparecen serializados');
  ok(p.bares[0].nom === 'Bar Paco' && p.bares[0].ab === true && p.bares[0].n === undefined,
    'los bares proyectados llevan solo lo visual (ab/tema/nom), jamás niveles');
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
const alta = async (email, name) => {
  const r = await call('POST', '/register', { body: { email, password: 'visitas123', name, country: 'ES' } });
  await call('PUT', '/save', { token: r.data.token, body: { totalGanado: 100,
    state: { v: 4, ts: 1, dinero: 10, gemas: 0, mapa: { v: 1, marca: name }, bares: [{ ab: true, nom: 'Bar ' + name, tema: 1, n: [3, 0, 0, 0, 0, 0, 0] }] } } });
  return { token: r.data.token, id: r.data.playerId };
};

try {
  const ana = await alta('ana@v.es', 'Ana'), ben = await alta('ben@v.es', 'Ben'), eva = await alta('eva@v.es', 'Eva');
  const clan = await call('POST', '/clans', { token: ana.token, body: { name: 'Visitantes', tag: 'VIS' } });
  await call('POST', `/clans/${clan.data.clanId}/join`, { token: ben.token });
  await call('POST', '/clans', { token: eva.token, body: { name: 'Otro Clan', tag: 'OTR' } }); // Eva en OTRO clan

  const v = await call('GET', `/visita/${ana.id}`, { token: ben.token });
  ok(v.status === 200 && v.data.mapa.marca === 'Ana' && v.data.bares[0].nom === 'Bar Ana'
    && v.data.bares[0].n === undefined && JSON.stringify(v.data).includes('dinero') === false,
    'visita entre compañeros: solo la proyección pública');
  ok((await call('GET', `/visita/${ana.id}`, { token: eva.token })).status === 403,
    'AUTORIZACIÓN: un jugador de OTRO clan no puede visitar (403 server-side)');
  ok((await call('GET', '/clans/miembros', { token: ben.token })).data.miembros.length === 2,
    'lista de miembros con playerId/likes/estados');

  // propinas: mutua, duplicada, ranking intacto, concurrencia
  const p1 = await call('POST', `/visita/${ana.id}/propina`, { token: ben.token });
  ok(p1.status === 200 && p1.data.state.gemas === 2, 'propina: el visitante recibe sus 2 gemas');
  const anaSave = await call('GET', '/save', { token: ana.token });
  ok(anaSave.data.state.gemas === 2, 'propina MUTUA: el visitado también recibe 2 gemas');
  ok((await call('POST', `/visita/${ana.id}/propina`, { token: ben.token })).status === 409,
    'propina duplicada el mismo día → 409 (PK anti-replay)');
  ok((await call('POST', `/visita/${ben.id}/propina`, { token: ben.token })).status === 400, 'a ti mismo no');
  ok((await call('POST', `/visita/${ana.id}/propina`, { token: eva.token })).status === 403, 'de otro clan no');
  const rk = await call('GET', '/leaderboard/me', { token: ana.token });
  ok(rk.data.world.totalGanado === 100, 'RANKING INTACTO: las propinas jamás tocan totalGanado');

  // tope diario de recibidas: 10 (insertamos 9 más directas + la de Ben = 10 → la 11ª rebota)
  const dia = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < 9; i++) db.prepare('INSERT INTO propinas (dia,de_id,a_id) VALUES (?,?,?)').run(dia, 'bot' + i, ana.id);
  const carla = await alta('carla@v.es', 'Carla');
  await call('POST', `/clans/${clan.data.clanId}/join`, { token: carla.token });
  ok((await call('POST', `/visita/${ana.id}/propina`, { token: carla.token })).status === 429,
    'tope diario de propinas recibidas (10) → 429');

  // concurrencia: dos visitantes propinan a Ben A LA VEZ → gemas exactas (2+2), sin pérdida
  const [c1, c2] = await Promise.all([
    call('POST', `/visita/${ben.id}/propina`, { token: ana.token }),
    call('POST', `/visita/${ben.id}/propina`, { token: carla.token })]);
  ok(c1.status === 200 && c2.status === 200, 'concurrencia: ambas propinas entran');
  const benSave = await call('GET', '/save', { token: ben.token });
  ok(benSave.data.state.gemas === 2 + 4, `concurrencia: Ben tiene EXACTO 2(suya)+4(recibidas) = ${benSave.data.state.gemas}`);

  // me gusta: una vez, persistente, contador
  const l1 = await call('POST', `/visita/${ana.id}/like`, { token: ben.token });
  const l2 = await call('POST', `/visita/${ana.id}/like`, { token: ben.token });
  ok(l1.data.nuevo === true && l2.data.nuevo === false && l2.data.likes === 1,
    'me gusta: solo cuenta una vez por visitante y persiste');
} finally { server.close(); }

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de visitas fallida(s)`); process.exit(1); }
console.log('\n🏙️ VISITAS OK');
