// Pruebas de clanes vivos (ARQUITECTURA-CLANES.md): aportes concurrentes sin pérdida ni
// duplicación, anti-abuso (topes, dinero real), ligas con ascenso/descenso y muro tras flag.
// Corre junto a npm run smoke (ver package.json).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import { veredictosDivision, metaSemanal, topeSemanalJugador, temporadaLiga } from '../src/lib/clanes.js';
import { contieneInapropiado } from '../src/lib/filtroTexto.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- migración: una BD VIEJA (clans sin liga) no pierde nada ---------- */
{
  const vieja = new DatabaseSync(':memory:');
  vieja.exec(`CREATE TABLE players (id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, country TEXT,
    ads_consent INTEGER DEFAULT 0, token TEXT, clan_id TEXT, total_ganado REAL DEFAULT 0,
    created_at INTEGER, updated_at INTEGER);
  CREATE TABLE clans (id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, tag TEXT NOT NULL,
    owner_id TEXT NOT NULL, created_at INTEGER NOT NULL);`);
  vieja.exec(`INSERT INTO players (id,email,name,country,token,total_ganado,created_at,updated_at)
    VALUES ('p1','v@v.es','Vet','ES','tok1',500,1,1)`);
  vieja.exec(`INSERT INTO clans (id,name,tag,owner_id,created_at) VALUES ('c1','Los Veteranos','VET','p1',1)`);
  migrate(vieja);
  const c = vieja.prepare('SELECT * FROM clans WHERE id=?').get('c1');
  ok(c && c.name === 'Los Veteranos' && c.liga === 1 && c.puntos_temporada === 0 && c.temporada === null,
    'migración: un clan de una BD vieja conserva sus datos y entra en Bronce con 0 puntos');
}

/* ---------- reglas puras: veredictos de división ---------- */
{
  const clanes = [4000, 3000, 2000, 1000, 500, 0].map((p, i) => ({ id: 'c' + i, name: 'Clan' + i, puntos_temporada: p }));
  const v = veredictosDivision(clanes, 1); // Bronce, 6 clanes → cupo 2
  ok(v[0].resultado === 'asciende' && v[1].resultado === 'asciende', 'división de 6: ascienden los 2 primeros');
  ok(v[4].resultado === 'se_mantiene' && v[5].resultado === 'se_mantiene', 'desde Bronce nadie desciende');
  const v2 = veredictosDivision(clanes, 2); // Plata
  ok(v2[4].resultado === 'desciende' && v2[5].resultado === 'desciende', 'división de 6 en Plata: descienden los 2 últimos');
  const v3 = veredictosDivision([{ id: 'a', name: 'A', puntos_temporada: 0 }], 1);
  ok(v3[0].resultado === 'se_mantiene', 'un clan solo y sin puntos no asciende (hace falta puntuar)');
  const v4 = veredictosDivision(clanes.map(c => ({ ...c, puntos_temporada: 0 })), 4); // Diamante sin puntos
  ok(v4.every(x => x.resultado !== 'asciende'), 'desde Diamante nadie asciende');
}
ok(contieneInapropiado('eres un GILIP0LLAS!!') && contieneInapropiado('f u c k') === true && contieneInapropiado('hola majo') === false,
  'filtro: pilla leetspeak y letras separadas flagrantes, y no molesta al texto normal');

/* ---------- API: aportes, anti-abuso, concurrencia, recompensas ---------- */
const dir = mkdtempSync(join(tmpdir(), 'clanes-'));
const rutaRemota = join(dir, 'remota.json');
writeFileSync(rutaRemota, JSON.stringify({ flags: { muroClanActivo: false } }));
const db = migrate(openDb(':memory:'));
const server = createApp(db, { config: { configRemotaFile: rutaRemota, rateAuthMax: 1000, rateMax: 10000,
  eventosFile: join(dir, 'no-eventos.json') } }).listen(0);
const base = `http://localhost:${server.address().port}/api`;
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};
const registrar = async (email, name) => {
  const r = await call('POST', '/register', { body: { email, password: 'clanesvivos1', name, country: 'ES' } });
  return { token: r.data.token, id: r.data.playerId };
};
// dinero en mano y total autoritativo controlados: guardamos un state y fijamos total en BD
const prepararJugador = async (jug, dinero, totalGanado) => {
  await call('PUT', '/save', { token: jug.token, body: { state: { v: 4, ts: 1, dinero, gemas: 0, bares: [] }, totalGanado: 0 } });
  db.prepare('UPDATE players SET total_ganado=? WHERE id=?').run(totalGanado, jug.id);
};

try {
  const ana = await registrar('ana@clan.es', 'Ana');
  const ben = await registrar('ben@clan.es', 'Ben');
  await prepararJugador(ana, 100_000, 50_000);   // tope semanal Ana: 5000+10%·50000 = 10.000
  await prepararJugador(ben, 100_000, 0);        // tope semanal Ben: 5.000

  const cr = await call('POST', '/clans', { token: ana.token, body: { name: 'Peña El Grifo', tag: 'GRIF' } });
  ok(cr.status === 201, 'crear clan');
  const clanId = cr.data.clanId;
  ok((await call('POST', `/clans/${clanId}/join`, { token: ben.token })).status === 200, 'Ben se une');
  const caro = await registrar('caro@clan.es', 'Caro');
  await prepararJugador(caro, 1000, 0);
  await call('POST', `/clans/${clanId}/join`, { token: caro.token }); // Caro NO aportará: free-rider de prueba

  ok((await call('POST', '/clans', { token: (await registrar('mal@clan.es', 'Mal')).token,
    body: { name: 'putos amos', tag: 'PA' } })).data.error === 'nombre_inapropiado',
    'anti-abuso: nombre de clan con palabrota se rechaza (filtro también en nombres)');

  // objetivo semanal visible y correcto: 3 miembros × Bronce → meta 7500
  let mio = await call('GET', '/clans/mio', { token: ana.token });
  ok(mio.data.objetivo.meta === metaSemanal(3, 1) && mio.data.objetivo.progreso === 0 && mio.data.ligaNombre === 'bronce',
    'objetivo semanal: meta 2500×miembros×liga y progreso 0 al empezar');

  // verificación server-side del aporte
  ok((await call('POST', '/clans/aportar', { token: ana.token, body: { cantidad: -5 } })).data.error === 'cantidad_invalida',
    'anti-abuso: cantidad negativa rechazada');
  ok((await call('POST', '/clans/aportar', { token: ana.token, body: { cantidad: 200_000 } })).data.error === 'dinero_insuficiente',
    'anti-abuso: no puedes aportar dinero que tu partida guardada no tiene');
  const sobreTope = await call('POST', '/clans/aportar', { token: ben.token, body: { cantidad: 5001 } });
  ok(sobreTope.data.error === 'tope_semanal' && sobreTope.data.topeRestante === topeSemanalJugador(0),
    'anti-abuso: aporte por encima del tope semanal (5000+10% del total AUTORITATIVO) se rechaza');

  // CONCURRENCIA: 10 aportes simultáneos (5 de cada uno) → ni pérdida ni duplicación
  const rafaga = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    call('POST', '/clans/aportar', { token: i % 2 ? ana.token : ben.token, body: { cantidad: 100 } })));
  ok(rafaga.every(r => r.status === 200), 'concurrencia: los 10 aportes simultáneos entran');
  mio = await call('GET', '/clans/mio', { token: ana.token });
  ok(mio.data.objetivo.progreso === 1000, 'concurrencia: el bote suma EXACTO (10×100, sin perder ni duplicar)');
  const saveAna = await call('GET', '/save', { token: ana.token });
  const saveBen = await call('GET', '/save', { token: ben.token });
  ok(saveAna.data.state.dinero === 99_500 && saveBen.data.state.dinero === 99_500,
    'concurrencia: el dinero de cada partida baja EXACTO (5×100 cada uno)');

  // recompensa semanal: antes de la meta no; tras cumplirla sí; duplicada no; sin aporte no
  ok((await call('POST', '/clans/recompensa-semanal', { token: ana.token })).data.error === 'meta_no_cumplida',
    'recompensa semanal: sin cumplir la meta, no hay premio');
  await call('POST', '/clans/aportar', { token: ana.token, body: { cantidad: 6500 } }); // progreso 7500 = meta
  mio = await call('GET', '/clans/mio', { token: ana.token });
  ok(mio.data.objetivo.progreso >= mio.data.objetivo.meta && mio.data.recompensaSemanalDisponible === true,
    'meta semanal cumplida entre todos (cooperativo de verdad)');
  const rec = await call('POST', '/clans/recompensa-semanal', { token: ana.token });
  ok(rec.status === 200 && rec.data.gemas === 25 && rec.data.state.gemas === 25,
    'recompensa semanal: gemas cosméticas al que aportó (20+5×liga)');
  ok((await call('POST', '/clans/recompensa-semanal', { token: ana.token })).data.error === 'ya_reclamada',
    'recompensa semanal: no se puede duplicar');
  // Caro es miembro pero NO aportó esta semana → sin premio aunque la meta esté cumplida
  ok((await call('POST', '/clans/recompensa-semanal', { token: caro.token })).data.error === 'sin_aporte',
    'recompensa semanal: sin aportar no hay premio (nada de free-riders)');

  // el bono del 25% de la meta se abonó UNA vez: puntos = 7500 aportes + 1875 bono
  mio = await call('GET', '/clans/mio', { token: ana.token });
  ok(mio.data.puntosTemporada === 9375, 'puntos de temporada = aportes + bono de meta (una sola vez)');

  // el ranking individual NO se infla por aportar: total_ganado intacto
  const lb = await call('GET', '/leaderboard/me', { token: ana.token });
  ok(lb.data.world.totalGanado === 50_000, 'aportar al clan JAMÁS toca el totalGanado del ranking individual');

  /* ---------- ligas: ascenso/descenso al liquidar la temporada ---------- */
  // 4 clanes más en Bronce con puntos escalonados; forzamos que su temporada sea la anterior
  const anterior = temporadaLiga(new Date(new Date().setUTCMonth(new Date().getUTCMonth() - 1)));
  const extra = [];
  for (let i = 0; i < 4; i++) {
    const j = await registrar(`lider${i}@clan.es`, `Lider${i}`);
    await prepararJugador(j, 1000, 0);
    const c = await call('POST', '/clans', { token: j.token, body: { name: `Clan Liga ${i}`, tag: `L${i}` } });
    extra.push({ jug: j, clanId: c.data.clanId });
  }
  // puntos: Peña El Grifo 9375 (1º), Liga0 5000 (2º), Liga1 300, Liga2 100, Liga3 0 (último)
  db.prepare('UPDATE clans SET puntos_temporada=5000 WHERE id=?').run(extra[0].clanId);
  db.prepare('UPDATE clans SET puntos_temporada=300 WHERE id=?').run(extra[1].clanId);
  db.prepare('UPDATE clans SET puntos_temporada=100 WHERE id=?').run(extra[2].clanId);
  db.prepare('UPDATE clans SET temporada=?').run(anterior); // TODOS pasan a la temporada anterior
  // cualquier toque a un endpoint de clanes dispara la liquidación (mutex incluido)
  const tras = await call('GET', '/clans/mio', { token: ana.token });
  ok(tras.data.liga === 2 && tras.data.ligaNombre === 'plata' && tras.data.puntosTemporada === 0,
    'liquidación: el 1º de Bronce asciende a Plata y arranca la nueva temporada a 0 puntos');
  const liga0 = await call('GET', `/clans/${extra[0].clanId}`, {});
  ok(liga0.data.liga === 1, 'liquidación: con 5 clanes el cupo del 20% es 1 — el 2º se queda en Bronce');
  const liga3 = await call('GET', `/clans/${extra[3].clanId}`, {});
  ok(liga3.data.liga === 1, 'liquidación: desde Bronce nadie desciende (el último se queda)');

  // recompensa de temporada: 1º/ascendido sí; una vez; clan sin premio no
  const recT = await call('POST', '/clans/recompensa-temporada', { token: ana.token, body: { temporada: anterior } });
  ok(recT.status === 200 && recT.data.gemas === 50, 'recompensa de temporada: ascenso/top-3 da gemas (40+10×liga)');
  ok((await call('POST', '/clans/recompensa-temporada', { token: ana.token, body: { temporada: anterior } })).data.error === 'ya_reclamada',
    'recompensa de temporada: no se puede duplicar');
  ok((await call('POST', '/clans/recompensa-temporada', { token: extra[3].jug.token, body: { temporada: anterior } })).data.error === 'sin_premio',
    'recompensa de temporada: sin ascenso ni top-3, sin premio');
  ok((await call('POST', '/clans/recompensa-temporada', { token: ana.token, body: { temporada: '2020-01' } })).data.error === 'fuera_de_ventana',
    'recompensa de temporada: solo la última temporada cerrada (ventana de reclamo)');

  // ranking por temporada (además del acumulado de siempre)
  const rk = await call('GET', '/clans-leaderboard?periodo=temporada');
  ok(rk.data.temporada === temporadaLiga() && Array.isArray(rk.data.tabla) && rk.data.tabla.length >= 5,
    'ranking de clanes por temporada vigente disponible');
  const rkAcum = await call('GET', '/clans-leaderboard');
  ok(rkAcum.data.tabla[0].total !== undefined, 'el ranking acumulado de siempre sigue intacto');

  /* ---------- muro: apagado por flag; con flag encendido, filtro + reportes ---------- */
  ok((await call('POST', '/clans/muro', { token: ana.token, body: { texto: 'hola' } })).data.error === 'muro_desactivado',
    'muro: DESACTIVADO por defecto (403 hasta que el dueño lo active)');
  writeFileSync(rutaRemota, JSON.stringify({ flags: { muroClanActivo: true } })); // el dueño lo activa (en caliente)
  ok((await call('POST', '/clans/muro', { token: ana.token, body: { texto: '¡Buen bote esta semana, equipo!' } })).status === 201,
    'muro activado: publicar funciona');
  ok((await call('POST', '/clans/muro', { token: ana.token, body: { texto: 'sois unos gilip0llas' } })).data.error === 'texto_inapropiado',
    'muro: el filtro básico rechaza palabrotas (incluye leetspeak)');
  ok((await call('POST', '/clans/muro', { token: ana.token, body: { texto: 'otro mensaje seguido' } })).data.error === 'muy_rapido',
    'muro: máximo 1 mensaje/30s por jugador');
  const lista = await call('GET', '/clans/muro', { token: ben.token });
  const msgId = lista.data.mensajes[0].id;
  ok((await call('POST', `/clans/muro/${msgId}/reportar`, { token: ana.token })).data.error === 'no_autoreporte',
    'muro: no puedes reportar tu propio mensaje');
  await call('POST', `/clans/muro/${msgId}/reportar`, { token: ben.token });
  await call('POST', `/clans/muro/${msgId}/reportar`, { token: caro.token });
  const lider0 = extra[0].jug; // está en otro clan: su reporte no debe valer
  ok((await call('POST', `/clans/muro/${msgId}/reportar`, { token: lider0.token })).status === 404,
    'muro: solo los miembros del clan pueden reportar sus mensajes');
  // tercer reporte válido: metemos a un cuarto miembro
  const dani = await registrar('dani@clan.es', 'Dani');
  await prepararJugador(dani, 0, 0);
  await call('POST', `/clans/${clanId}/join`, { token: dani.token });
  await call('POST', `/clans/muro/${msgId}/reportar`, { token: dani.token });
  const lista2 = await call('GET', '/clans/muro', { token: ben.token });
  ok(!lista2.data.mensajes.some(m => m.id === msgId),
    'muro: con 3 reportes el mensaje se auto-oculta (queda en BD para revisión del dueño)');
  writeFileSync(rutaRemota, JSON.stringify({ flags: { muroClanActivo: false } })); // se vuelve a apagar
} finally {
  server.close();
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de clanes fallida(s)`); process.exit(1); }
console.log('\n🍻 CLANES VIVOS OK');
