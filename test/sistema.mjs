// PRUEBA DE SISTEMA (integración de TODO junto) — el recorrido de un jugador real por todas
// las features integradas, contra la API completa: registro → login en "otro dispositivo" →
// jugar/guardar → misión → evento activo + pase → clan y aporte → rankings → editar la ciudad
// → reabrir y comprobar que NADA se perdió. Lo que no se puede automatizar sin navegador
// (render, editor visual, PWA) está documentado en INFORME-INTEGRACION.md como pase manual.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import { fechaUTC, idsMisionesDelDia, asegurarMisionesActualizadas } from '../src/lib/missions.js';
import '../web/ciudad-modelo.js';
const CM = globalThis.CiudadModelo;

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

// Evento y temporada ACTIVOS en un archivo temporal (la plantilla real va caducada a propósito).
const dir = mkdtempSync(join(tmpdir(), 'sistema-'));
const rutaEventos = join(dir, 'eventos.json');
const en1h = new Date(Date.now() + 3600_000).toISOString(), hace1h = new Date(Date.now() - 3600_000).toISOString();
writeFileSync(rutaEventos, JSON.stringify({
  eventos: [{ id: 'sistema-fiesta', nombre: { es: 'Fiesta' }, inicio: hace1h, fin: en1h,
    efectos: [{ tipo: 'mult_ingresos', factor: 1.5 },
              { tipo: 'mision_evento', id: 'reto', clase: 'ritmo', objetivo: 5, xp: 40, texto: { es: 'Reto' } }] }],
  temporada: { id: 't-sistema', inicio: hace1h, fin: en1h, xpMisionDiaria: 10, xpMisionSemanal: 25,
    niveles: [{ xp: 0, free: { tipo: 'gemas', cantidad: 10 } }, { xp: 30, premium: { tipo: 'skin', id: 1 } }] },
}));
const rutaRemota = join(dir, 'remota.json');
writeFileSync(rutaRemota, JSON.stringify({ flags: { autoridadEconomia: 'shadow', muroClanActivo: false } }));

const db = migrate(openDb(':memory:'));
const server = createApp(db, { config: { eventosFile: rutaEventos, configRemotaFile: rutaRemota,
  rateAuthMax: 1000, rateMax: 100000 } }).listen(0);
const base = `http://localhost:${server.address().port}/api`;
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

try {
  // 1) REGISTRO y primera sesión de juego (móvil): sube mejoras y guarda
  const reg = await call('POST', '/register', { body: { email: 'viaje@bar.es', password: 'sistemazo1', name: 'Viajera', country: 'ES' } });
  ok(reg.status === 201, '1. registro de la cuenta');
  const movil = reg.data.token;
  const estadoMovil = { v: 4, ts: 1000, dinero: 3000, gemas: 5, estrellas: 0, boostHasta: 0,
    totalGanado: 4000, totalRun: 4000, racha: 1, skinActual: 0, skins: [0], temas: [0],
    misiones: null, tutorialHecho: true,
    bares: [{ ab: true, tema: 0, nom: 'Bar Viajero', n: [2, 6, 0, 0, 0, 0, 0] }] }; // ritmo 6€/s
  const s1 = await call('PUT', '/save', { token: movil, body: { state: estadoMovil, totalGanado: 4000 } });
  ok(s1.status === 200 && s1.data.totalGanado === 4000, '2. jugar y guardar desde el móvil');

  // 2) LOGIN EN OTRO DISPOSITIVO (PC): token distinto, misma cuenta, carga la partida
  const login = await call('POST', '/login', { body: { email: 'viaje@bar.es', password: 'sistemazo1' } });
  const pc = login.data.token;
  ok(login.status === 200 && pc && pc !== movil, '3. login en un segundo dispositivo (token propio)');
  const carga = await call('GET', '/save', { token: pc });
  ok(carga.data.state.bares[0].nom === 'Bar Viajero' && carga.data.state.dinero === 3000,
    '4. el PC carga la partida del móvil');

  // 3) el PC juega distinto (otra fuente) y guarda: la fusión conserva lo de ambos
  const estadoPC = { ...carga.data.state, ts: 2000, dinero: 2000,
    bares: [{ ...carga.data.state.bares[0], n: [2, 6, 4, 0, 0, 0, 0] }] };
  await call('PUT', '/save', { token: pc, body: { state: estadoPC, totalGanado: 4500 } });
  const trasPC = await call('GET', '/save', { token: movil });
  ok(JSON.stringify(trasPC.data.state.bares[0].n) === JSON.stringify([2, 6, 4, 0, 0, 0, 0])
    && trasPC.data.state.dinero === 3000,
    '5. fusión multi-dispositivo: niveles de ambos y dinero al máximo (nada pisado)');

  // 4) MISIÓN diaria verificada en servidor (+XP del pase por la temporada activa)
  const estadoMision = JSON.parse(JSON.stringify(trasPC.data.state));
  asegurarMisionesActualizadas(estadoMision);
  const idServir = idsMisionesDelDia(fechaUTC()).ids[0];
  if (idServir === 1) estadoMision.misiones.progresoDiario.clicsGrifo = 999999;
  else if (idServir === 2) estadoMision.misiones.progresoDiario.gananciaPorBar = { 0: 999999 };
  else estadoMision.misiones.progresoDiario.baresServidos = [0, 1, 2];
  const claim = await call('POST', '/missions/claim', { token: movil, body: { state: estadoMision, id: idServir, periodo: 'diaria' } });
  ok(claim.status === 200 && claim.data.xpPase === 10, '6. misión reclamada (verificada) y +10 XP del pase de temporada');

  // 5) EVENTO activo servido y misión de evento recalculada del state (ritmo 6 ≥ 5)
  const ev = await call('GET', '/eventos');
  ok(ev.data.activos.length === 1 && ev.data.temporada.activa, '7. el evento y la temporada activos se sirven al cliente');
  const evClaim = await call('POST', '/pase/mision', { token: movil, body: { evento: 'sistema-fiesta', mision: 'reto' } });
  ok(evClaim.status === 200 && evClaim.data.xp === 40, '8. misión de evento verificada en servidor (+40 XP)');
  const nivel0 = await call('POST', '/pase/reclamar', { token: movil, body: { nivel: 0, via: 'free' } });
  ok(nivel0.status === 200 && nivel0.data.recompensa.tipo === 'gemas', '9. nivel free del pase reclamado (gemas cosméticas)');

  // 6) CLAN: crear, aportar (gasta dinero en mano) y ver rankings
  const clan = await call('POST', '/clans', { token: movil, body: { name: 'Sistema FC', tag: 'SYS' } });
  ok(clan.status === 201, '10. clan creado');
  // El dinero antes de aportar NO es un valor fijo: la misión diaria reclamada arriba puede haber
  // pagado € (según qué id de "servir" toque hoy por fecha UTC). Se mide el dinero REAL previo y
  // se comprueba el DELTA exacto — así el test es determinista cualquier día.
  const dineroPreAporte = (await call('GET', '/save', { token: movil })).data.state.dinero;
  const aporte = await call('POST', '/clans/aportar', { token: movil, body: { cantidad: 1000 } });
  ok(aporte.status === 200 && aporte.data.state.dinero === dineroPreAporte - 1000 && aporte.data.objetivo.progreso === 1000,
    '11. aporte al bote: cobrado del dinero en mano (delta exacto) y sumado al progreso del clan');
  const lbInd = await call('GET', '/leaderboard/me', { token: movil });
  const lbClan = await call('GET', '/clans-leaderboard?periodo=temporada');
  ok(lbInd.data.world.rank === 1 && lbClan.data.tabla[0].tag === 'SYS',
    '12. rankings: individual y de clanes por temporada responden con los datos del viaje');
  ok(lbInd.data.world.totalGanado === claim.data.totalGanado,
    '13. aportar al clan NO infló el totalGanado del ranking');

  // 7) EDITAR LA CIUDAD: mover un bar legalmente (validado con el modelo real) y guardar el mapa
  const mapa = CM.crearMapaPorDefecto();
  mapa.deco = mapa.deco.filter(e => !(e.x >= 23 && e.x <= 27 && e.y >= 12 && e.y <= 15 && (e.t === 'banco' || e.t === 'maceta')));
  mapa.bares[3] = { x: 23, y: 12, puerta: 2 };
  ok(CM.validarMapa(mapa).ok && CM.transitabilidad(mapa).ok, '14. mapa editado válido y 20/20 transitable (misma validación del editor)');
  const conMapa = { ...aporte.data.state, ts: 3000, mapa };
  await call('PUT', '/save', { token: pc, body: { state: conMapa, totalGanado: lbInd.data.world.totalGanado } });

  // 8) REABRIR (tercer login) y comprobar que NADA del viaje se perdió
  const relogin = await call('POST', '/login', { body: { email: 'viaje@bar.es', password: 'sistemazo1' } });
  const final = await call('GET', '/save', { token: relogin.data.token });
  const st = final.data.state;
  ok(st.mapa && st.mapa.bares[3].x === 23, '15. el mapa editado sobrevive al reinicio (bar movido en su sitio)');
  ok(st.pase && st.pase.xp === 50 && st.pase.reclamados.includes('0f'), '16. el pase conserva XP (10+40) y reclamos');
  ok(JSON.stringify(st.bares[0].n) === JSON.stringify([2, 6, 4, 0, 0, 0, 0]) && st.dinero === dineroPreAporte - 1000,
    '17. niveles y dinero exactos tras todo el viaje (el aporte sigue cobrado)');
  ok(st.misiones.reclamadasDiarias.includes(idServir) && st.gemas >= 15,
    '18. misión reclamada recordada y gemas (recompensas + pase) presentes');
  const perfil = await call('GET', '/clans/mio', { token: relogin.data.token });
  ok(perfil.data.tag === 'SYS' && perfil.data.miAporte === 1000, '19. el clan y mi aporte semanal siguen ahí');
} finally {
  server.close();
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de sistema fallida(s)`); process.exit(1); }
console.log('\n🧭 RECORRIDO DE SISTEMA OK');
