// Pruebas del motor de live-ops (src/lib/eventos.js + GET /api/eventos + pase de temporada).
// Deterministas: todas las fechas son fijas. Corre junto a npm run smoke (ver package.json).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import { validarEventos, eventosActivos, factorIngresosEnVentana, temporadaEnGracia, GRACIA_RECLAMO_MS } from '../src/lib/eventos.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- validación del lenguaje (§6) ---------- */
const T0 = Date.parse('2026-07-10T00:00:00Z'); // "ahora" fijo para todo el test
const bien = {
  eventos: [{ id: 'a', inicio: '2026-07-05T00:00:00Z', fin: '2026-07-15T00:00:00Z',
    efectos: [{ tipo: 'mult_ingresos', factor: 2 }] }],
  temporada: { id: 't', inicio: '2026-07-01T00:00:00Z', fin: '2026-07-31T00:00:00Z',
    niveles: [{ xp: 0, free: { tipo: 'gemas', cantidad: 10 } }, { xp: 50, premium: { tipo: 'skin', id: 1 } }] },
};
let v = validarEventos(bien);
ok(v.eventos.length === 1 && v.temporada && v.avisos.length === 0, 'un archivo correcto pasa entero');

v = validarEventos({ eventos: [ ...bien.eventos,
  { id: 'malo1', inicio: '2026-07-05T00:00:00Z', fin: '2026-07-01T00:00:00Z', efectos: [{ tipo: 'mult_ingresos', factor: 2 }] },
  { id: 'malo2', inicio: '2026-07-05T00:00:00Z', fin: '2026-07-15T00:00:00Z', efectos: [{ tipo: 'mult_ingresos', factor: 99 }] },
  { id: 'malo3', inicio: '2026-07-05T00:00:00Z', fin: '2026-07-15T00:00:00Z', efectos: [{ tipo: 'hackear_ranking' }] },
] });
ok(v.eventos.length === 1 && v.eventos[0].id === 'a' && v.avisos.length === 3,
  'entradas inválidas (fechas al revés, factor 99, tipo desconocido) se descartan UNA a una sin tirar el resto');

v = validarEventos({ temporada: { ...bien.temporada,
  niveles: [{ xp: 0, free: { tipo: 'euros', cantidad: 9999 } }] } });
ok(!v.temporada && v.avisos.length === 1, 'recompensa del pase en EUROS se rechaza (solo cosméticos: gemas/skin/tema)');

v = validarEventos({ eventos: [{ id: 'm', inicio: '2026-07-05T00:00:00Z', fin: '2026-07-15T00:00:00Z',
  efectos: [{ tipo: 'mision_evento', id: 'x', clase: 'clicsGrifo', objetivo: 5, xp: 10 }] }] });
ok(v.eventos.length === 0, 'mision_evento con clase NO recalculable desde state se rechaza');

/* ---------- activación y caducidad deterministas ---------- */
const lista = validarEventos(bien).eventos;
ok(eventosActivos(lista, T0).length === 1, 'evento activo dentro de su ventana');
ok(eventosActivos(lista, Date.parse('2026-07-20T00:00:00Z')).length === 0, 'evento caducado deja de estar activo (fin exclusivo)');
ok(eventosActivos(lista, Date.parse('2026-07-04T00:00:00Z')).length === 0, 'evento futuro aún no está activo');

ok(factorIngresosEnVentana(lista, T0 - 1000, T0 + 1000) === 2, 'factor de evento aplica si solapa la ventana entre guardados');
ok(factorIngresosEnVentana(lista, Date.parse('2026-07-16T00:00:00Z'), Date.parse('2026-07-17T00:00:00Z')) === 1,
  'factor vuelve a ×1 fuera de la ventana del evento');

const tempo = validarEventos(bien).temporada;
ok(temporadaEnGracia(tempo, Date.parse('2026-07-31T12:00:00Z')), 'periodo de gracia: se puede reclamar justo tras el fin');
ok(!temporadaEnGracia(tempo, Date.parse('2026-07-31T00:00:00Z') + GRACIA_RECLAMO_MS + 1), 'pasada la gracia, se acabó');

/* ---------- API con archivo temporal editable "en caliente" ---------- */
const dir = mkdtempSync(join(tmpdir(), 'eventos-'));
const rutaEventos = join(dir, 'eventos.json');
const enUnaHora = new Date(Date.now() + 3600_000).toISOString();
const haceUnaHora = new Date(Date.now() - 3600_000).toISOString();
writeFileSync(rutaEventos, JSON.stringify({
  eventos: [{ id: 'vivo', nombre: { es: 'Vivo' }, inicio: haceUnaHora, fin: enUnaHora,
    efectos: [{ tipo: 'mult_ingresos', factor: 1.5 }, { tipo: 'regalo_diario', gemas: 5 }] }],
  temporada: { id: 't-test', inicio: haceUnaHora, fin: enUnaHora, xpMisionDiaria: 10, xpMisionSemanal: 25,
    niveles: [{ xp: 0, free: { tipo: 'gemas', cantidad: 10 } },
              { xp: 30, free: { tipo: 'gemas', cantidad: 15 }, premium: { tipo: 'skin', id: 1 } }] },
}));

const db = migrate(openDb(':memory:'));
const server = createApp(db, { config: { eventosFile: rutaEventos, rateAuthMax: 1000 } }).listen(0);
const base = `http://localhost:${server.address().port}/api`;
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

try {
  const ev = await call('GET', '/eventos');
  ok(ev.status === 200 && ev.data.activos.length === 1 && ev.data.activos[0].id === 'vivo',
    'GET /api/eventos sirve el evento activo del archivo');
  ok(ev.data.temporada && ev.data.temporada.activa === true, 'GET /api/eventos sirve la temporada activa');
  ok(typeof ev.data.ahora === 'number', 'GET /api/eventos incluye el reloj del servidor (para la cuenta atrás)');

  // "en caliente": editar el archivo cambia la respuesta sin reiniciar el servidor
  writeFileSync(rutaEventos, JSON.stringify({ eventos: [], temporada: null }));
  const ev2 = await call('GET', '/eventos');
  ok(ev2.data.activos.length === 0 && ev2.data.temporada === null,
    'editar eventos.json aplica en caliente (sin reiniciar)');

  /* ---------- pase de temporada (verificado en servidor) ---------- */
  // (re)ponemos la temporada + una misión de evento recalculable
  writeFileSync(rutaEventos, JSON.stringify({
    eventos: [{ id: 'vivo', inicio: haceUnaHora, fin: enUnaHora,
      efectos: [{ tipo: 'mision_evento', id: 'reto-ritmo', clase: 'ritmo', objetivo: 5, xp: 40,
        texto: { es: 'Alcanza 5€/s' } }] }],
    temporada: { id: 't-test', inicio: haceUnaHora, fin: enUnaHora, xpMisionDiaria: 10, xpMisionSemanal: 25,
      niveles: [{ xp: 0, free: { tipo: 'gemas', cantidad: 10 } },
                { xp: 30, free: { tipo: 'gemas', cantidad: 15 }, premium: { tipo: 'skin', id: 1 } }] },
  }));

  const R = await call('POST', '/register', { body: { email: 'eva@bar.es', password: 'temporada1', name: 'Eva', country: 'ES' } });
  const tk = R.data.token;
  ok(R.status === 201, 'registro de la jugadora de pruebas');

  // estado con ritmo real ≥5€/s: bar 0 abierto con Estanco nivel 5 (5×1€/s) → recalculable
  const stConRitmo = { v: 4, ts: 1, gemas: 0, estrellas: 0,
    bares: [{ ab: true, tema: 0, n: [0, 5, 0, 0, 0, 0, 0] }] };
  await call('PUT', '/save', { token: tk, body: { state: stConRitmo, totalGanado: 100 } });

  // nivel 0 (xp 0) reclamable de salida; nivel 1 (xp 30) todavía no
  let rl = await call('POST', '/pase/reclamar', { token: tk, body: { nivel: 1, via: 'free' } });
  ok(rl.status === 400 && rl.data.error === 'xp_insuficiente', 'reclamar un nivel sin XP suficiente se rechaza');

  // misión de evento: el SERVIDOR recalcula el ritmo desde el state guardado y concede el XP
  let rm = await call('POST', '/pase/mision', { token: tk, body: { evento: 'vivo', mision: 'reto-ritmo' } });
  ok(rm.status === 200 && rm.data.xp === 40, 'misión de evento verificada en servidor concede su XP (ritmo recalculado del state)');
  rm = await call('POST', '/pase/mision', { token: tk, body: { evento: 'vivo', mision: 'reto-ritmo' } });
  ok(rm.status === 400 && rm.data.error === 'ya_reclamada', 'la misma misión de evento no se puede reclamar dos veces');

  rl = await call('POST', '/pase/reclamar', { token: tk, body: { nivel: 1, via: 'free' } });
  ok(rl.status === 200 && rl.data.recompensa.tipo === 'gemas', 'con XP ya se reclama el nivel free (recompensa cosmética)');
  rl = await call('POST', '/pase/reclamar', { token: tk, body: { nivel: 1, via: 'free' } });
  ok(rl.status === 400 && rl.data.error === 'ya_reclamado', 'el mismo nivel free no se puede reclamar dos veces');

  rl = await call('POST', '/pase/reclamar', { token: tk, body: { nivel: 1, via: 'premium' } });
  ok(rl.status === 403 && rl.data.error === 'premium_requerido', 'el carril premium exige tener el pase premium');
  const rp = await call('POST', '/pase/premium', { token: tk });
  ok(rp.status === 200, 'compra (stub) del pase premium');
  rl = await call('POST', '/pase/reclamar', { token: tk, body: { nivel: 1, via: 'premium' } });
  ok(rl.status === 200 && rl.data.recompensa.tipo === 'skin', 'con premium, el carril premium entrega su cosmético');

  // el XP y los reclamos viven en el state (sobreviven a un GET /save)
  const sv = await call('GET', '/save', { token: tk });
  const pase = sv.data.state.pase;
  ok(pase && pase.xp === 40 && pase.premium === true && pase.reclamados.includes('1f') && pase.reclamados.includes('1p'),
    'el pase persiste en state (xp, premium, reclamos) y sobrevive a guardar/cargar');

  // SEGURIDAD: un state falsificado con pase premium/XP inflado NO cuela por /save (el pase es
  // propiedad del servidor: /save ignora el que venga del cliente y conserva el real).
  const stFalso = { ...stConRitmo, ts: 2, pase: { id: 't-test', xp: 99999, misiones: [], reclamados: [], premium: true } };
  await call('PUT', '/save', { token: tk, body: { state: stFalso, totalGanado: 100 } });
  const svTrasFalso = await call('GET', '/save', { token: tk });
  ok(svTrasFalso.data.state.pase.xp === 40,
    'un pase falsificado enviado por /save se ignora: el XP real del servidor se conserva');

  // misión de evento SIN el progreso real: otro jugador sin ritmo
  const R2 = await call('POST', '/register', { body: { email: 'gus@bar.es', password: 'temporada2', name: 'Gus', country: 'ES' } });
  await call('PUT', '/save', { token: R2.data.token, body: { state: { v: 4, ts: 1, bares: [{ ab: true, n: [0, 0, 0, 0, 0, 0, 0] }] }, totalGanado: 1 } });
  const rm2 = await call('POST', '/pase/mision', { token: R2.data.token, body: { evento: 'vivo', mision: 'reto-ritmo' } });
  ok(rm2.status === 400 && rm2.data.error === 'objetivo_no_cumplido',
    'sin el progreso real en el state, el servidor NO concede la misión de evento (no se fía del cliente)');
  /* ---------- autoridad económica × evento (mult_ingresos entra en las cotas) ---------- */
  // App aparte con autoridad en ENFORCE (config remota temporal) y SIN eventos al principio.
  const rutaRemota = join(dir, 'remota.json');
  writeFileSync(rutaRemota, JSON.stringify({ flags: { autoridadEconomia: 'enforce' } }));
  const rutaEventos2 = join(dir, 'eventos2.json');
  writeFileSync(rutaEventos2, JSON.stringify({ eventos: [] }));
  const db2 = migrate(openDb(':memory:'));
  const server2 = createApp(db2, { config: { eventosFile: rutaEventos2, configRemotaFile: rutaRemota, rateAuthMax: 1000 } }).listen(0);
  const base2 = `http://localhost:${server2.address().port}/api`;
  const call2 = async (method, path, { token, body } = {}) => {
    const res = await fetch(base2 + path, { method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  const backdatar = (playerId, seg) => db2.prepare('UPDATE players SET updated_at=? WHERE id=?').run(Date.now() - seg * 1000, playerId);

  try {
    const J = await call2('POST', '/register', { body: { email: 'ivo@bar.es', password: 'eventazo11', name: 'Ivo', country: 'ES' } });
    const tj = J.data.token;
    // Estanco nivel 10 en el bar 0 → 10 €/s pasivos. Primer guardado = línea base (gracia aparte).
    const st = { v: 4, ts: 1, bares: [{ ab: true, n: [0, 10, 0, 0, 0, 0, 0] }] };
    await call2('PUT', '/save', { token: tj, body: { state: st, totalGanado: 100 } });

    // SIN evento: pedir +100000€ tras 1000 s es implausible (cota ≈ 40000) → enforce recorta.
    backdatar(J.data.playerId, 1000);
    const sin = await call2('PUT', '/save', { token: tj, body: { state: st, totalGanado: 100_100 } });
    ok(sin.data.flag === 'recortado_por_autoridad' && sin.data.totalGanado < 100_100,
      'enforce SIN evento: un salto ×2.5 sobre lo plausible se recorta');

    // CON evento mult_ingresos ×3 activo: el mismo salto pasa a ser plausible → NO se recorta.
    writeFileSync(rutaEventos2, JSON.stringify({ eventos: [{ id: 'x3', inicio: haceUnaHora, fin: enUnaHora,
      efectos: [{ tipo: 'mult_ingresos', factor: 3 }] }] }));
    const base3 = sin.data.totalGanado;
    backdatar(J.data.playerId, 1000);
    const con = await call2('PUT', '/save', { token: tj, body: { state: st, totalGanado: base3 + 100_000 } });
    ok(con.data.flag === null && con.data.totalGanado === base3 + 100_000,
      'enforce CON evento ×3: el mismo aumento es legítimo y NO se recorta (la cota conoce el factor)');
  } finally {
    server2.close();
  }
} finally {
  server.close();
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de eventos fallida(s)`); process.exit(1); }
console.log('\n🎪 LIVE-OPS OK');
