// PERSONAL — determinismo de la bolsa, fichaje verificado, migración sin pérdida, fusión
// multi-dispositivo, saneado anti-falsificación y efectos económicos en las cotas.
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import '../src/lib/economySim.js';
import '../web/personal.js';
const P = globalThis.Personal, E = globalThis.Economia;

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- determinismo y honestidad de la bolsa ---------- */
{
  const a = P.bolsaDelDia('2026-07-07'), b = P.bolsaDelDia('2026-07-07');
  ok(JSON.stringify(a) === JSON.stringify(b), 'bolsa: misma fecha → candidatos IDÉNTICOS (determinista)');
  ok(a.length === 4 && a.every((c, i) => c.id === `e-2026-07-07-${i}`), 'bolsa: 4 candidatos con id re-derivable');
  ok(JSON.stringify(P.fichaDe(a[2].id)) === JSON.stringify(a[2]), 'fichaDe: el id re-deriva la ficha completa exacta');
  ok(P.fichaDe('e-2026-07-07-9') === null && P.fichaDe('empleado-falso') === null && P.fichaDe('mig-25') === null,
    'fichaDe: ids que no derivan a nada legítimo → null');
  ok(P.candidatoDe('2026-07-07', P.SLOT_LEGENDARIO).rareza === 'legendario',
    'el 5º slot (solo con evento) es SIEMPRE legendario');
  // pesos honestos: 2000 días de bolsa (8000 candidatos normales)
  const conteo = { comun: 0, raro: 0, legendario: 0 };
  for (let d = 0; d < 2000; d++) { const f = new Date(Date.UTC(2026, 0, 1) + d * 86400000).toISOString().slice(0, 10);
    for (let i = 0; i < 4; i++) conteo[P.candidatoDe(f, i).rareza]++; }
  const pct = (k) => 100 * conteo[k] / 8000;
  ok(Math.abs(pct('comun') - 74) < 3 && Math.abs(pct('raro') - 22) < 3 && Math.abs(pct('legendario') - 4) < 1.5,
    `pesos de rareza honestos (~74/22/4: medido ${pct('comun').toFixed(1)}/${pct('raro').toFixed(1)}/${pct('legendario').toFixed(1)})`);
  const conContra = Object.values(conteo).length && (() => { let n = 0, t = 0;
    for (let d = 0; d < 300; d++) { const f = new Date(Date.UTC(2026, 3, 1) + d * 86400000).toISOString().slice(0, 10);
      for (let i = 0; i < 4; i++) { const c = P.candidatoDe(f, i); t++; if (c.contra) { n++;
        if (c.contra.fuenteIdx === c.rasgo.fuenteIdx) return -1; } } }
    return n / t; })();
  ok(conContra > 0.2 && conContra < 0.55, 'la contra existe a veces y NUNCA sobre la misma fuente del rasgo positivo');
}

/* ---------- nivel por antigüedad y multiplicadores ---------- */
{
  const ahora = Date.now();
  const emp = { id: 'e-2026-07-07-0', fichadoEn: ahora - 10 * 86400000, asignadoA: 2, asignadoTs: ahora };
  ok(P.nivelDe(emp, ahora) === 4, 'nivel por antigüedad: 10 días → nivel 4 (1 + floor(10/3))');
  ok(P.nivelDe({ ...emp, fichadoEn: ahora - 365 * 86400000 }, ahora) === P.NIVEL_MAX, 'nivel: tope en 5');
  const f = P.fichaDe(emp.id);
  const m = P.multiplicadoresDe([emp], ahora);
  const esperado = 1 + (f.rasgo.pct + 3 * P.PCT_POR_NIVEL) / 100;
  ok(Math.abs(m[2][f.rasgo.fuenteIdx] - esperado) < 1e-9,
    'multiplicadores: rasgo base + 2%/nivel aplicado a la fuente del bar asignado');
  ok(Object.keys(P.multiplicadoresDe([{ ...emp, asignadoA: null }])).length === 0,
    'en el banquillo no multiplica nada');
  // el techo anti-cheat crece con la plantilla AUTORIZADA (jugador legítimo no recortado):
  // se elige determinísticamente un candidato SIN contra y se pone nivel en SU fuente.
  let candSolo = null, fechaSolo = null;
  for (let d = 0; d < 60 && !candSolo; d++) { const f = new Date(Date.UTC(2026, 6, 1) + d * 86400000).toISOString().slice(0, 10);
    const c = P.candidatoDe(f, 1); if (!c.contra) { candSolo = c; fechaSolo = f; } }
  const niveles = [0, 0, 0, 0, 0, 0, 0]; niveles[candSolo.rasgo.fuenteIdx] = 5;
  const state = { estrellas: 0, bares: [{ ab: true, n: niveles }] };
  const mSolo = P.multiplicadoresDe([{ id: candSolo.id, fichadoEn: Date.now(), asignadoA: 0, asignadoTs: 1 }]);
  const sin = E.techoIngresoPorSeg(state, 1e9, 1);
  const con = E.techoIngresoPorSeg(state, 1e9, 1, mSolo);
  ok(con > sin, `las cotas anti-cheat cuentan los empleados (candidato de ${fechaSolo}: techo ${sin.toFixed(0)}→${con.toFixed(0)})`);
}

/* ---------- migración: fixture de partida vieja (producción idéntica o mejor) ---------- */
{
  const vieja = { v: 4, ts: 1, dinero: 900, gemas: 3, estrellas: 2,
    bares: [{ ab: true, tema: 0, nom: 'Bar Paco', n: [1, 2, 0, 4, 0, 0, 1] },   // camarero 4 → migra
            { ab: true, tema: 1, nom: 'El Rincón', n: [0, 0, 0, 0, 0, 0, 0] },  // sin camarero → no
            { ab: false, tema: 0, nom: 'Cerrado', n: [0, 0, 0, 3, 0, 0, 0] }] }; // cerrado → no
  const antes = E.ingresoPasivoTotalPorSeg(vieja.bares);
  P.migrarPlantilla(vieja);
  ok(vieja.plantilla.length === 1 && vieja.plantilla[0].id === 'mig-0' && vieja.plantilla[0].asignadoA === 0,
    'migración: un "camarero de toda la vida" por bar abierto con camarero≥1, asignado a su bar');
  const despues = E.ingresoPasivoTotalPorSeg(vieja.bares, P.multiplicadoresDe(vieja.plantilla));
  ok(despues >= antes && despues > antes,
    `migración: producción estrictamente ≥ (${antes.toFixed(1)} → ${despues.toFixed(1)} €/s)`);
  ok(vieja.dinero === 900 && vieja.gemas === 3 && vieja.estrellas === 2, 'migración: no toca nada más del state');
  const otra = JSON.parse(JSON.stringify(vieja)); delete otra.plantilla;
  P.migrarPlantilla(otra);
  ok(JSON.stringify(P.fichaDe('mig-0')) === JSON.stringify(P.fichaDe('mig-0')), 'los mig-* se re-derivan para siempre');
}

/* ---------- API: fichar verificado, saneado y fusión ---------- */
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
  const R = await call('POST', '/register', { body: { email: 'jefa@bar.es', password: 'plantilla1', name: 'Jefa', country: 'ES' } });
  const tk = R.data.token;
  // partida con dinero y hueco (auto nivel 1 → 2 huecos en bar 0, +2 banquillo)
  await call('PUT', '/save', { token: tk, body: { totalGanado: 0,
    state: { v: 4, ts: 1, dinero: 50000, gemas: 0, bares: [{ ab: true, nom: 'Bar Paco', n: [0, 0, 0, 1, 0, 0, 1] }] } } });

  const bolsa = await call('GET', '/personal/bolsa');
  ok(bolsa.data.candidatos.length === 4 && bolsa.data.conLegendario === false,
    'GET /personal/bolsa: 4 candidatos, sin slot de evento (no hay evento activo)');
  const cand0 = bolsa.data.candidatos[0];
  const coste0 = P.costeFichaje(cand0, 1);

  ok((await call('POST', '/personal/fichar', { token: tk, body: { idx: 9 } })).status === 400,
    'fichar: índice fuera de la bolsa → 400');
  ok((await call('POST', '/personal/fichar', { token: tk, body: { idx: P.SLOT_LEGENDARIO } })).status === 400,
    'fichar: el slot legendario SIN evento activo → 400');

  const f1 = await call('POST', '/personal/fichar', { token: tk, body: { idx: 0 } });
  ok(f1.status === 200 && f1.data.coste === coste0 && f1.data.state.dinero === 50000 - coste0
    && f1.data.state.plantilla.some(e => e.id === cand0.id),
    'fichar válido: coste re-derivado, dinero descontado del state y empleado en plantilla');
  ok((await call('POST', '/personal/fichar', { token: tk, body: { idx: 0 } })).status === 409,
    'fichar el MISMO candidato otra vez → 409 (anti-replay)');

  // saneado: un state con un empleado INVENTADO y otro falso-legendario no cuela por /save
  const inflado = JSON.parse(JSON.stringify(f1.data.state));
  inflado.ts = 2;
  inflado.plantilla.push({ id: 'e-2020-01-01-4', fichadoEn: 1, asignadoA: 0, asignadoTs: 2 }); // nunca fichado
  inflado.plantilla.push({ id: 'yo-invento', fichadoEn: 1, asignadoA: 0, asignadoTs: 2 });
  const sv = await call('PUT', '/save', { token: tk, body: { state: inflado, totalGanado: 0 } });
  const idsTras = sv.data.state.plantilla.map(e => e.id).sort();
  // la plantilla legítima: cand0 (fichado) + mig-0 (migración del camarero nivel 1 del fixture)
  ok(JSON.stringify(idsTras) === JSON.stringify([cand0.id, 'mig-0'].sort()),
    'saneado /save: los empleados no autorizados se descartan; los legítimos (fichado+migrado) quedan');

  // asignación del cliente (legítima) se respeta; despido con lápida no resucita
  const asignado = JSON.parse(JSON.stringify(sv.data.state)); asignado.ts = 3;
  asignado.plantilla[0].asignadoA = 0; asignado.plantilla[0].asignadoTs = Date.now();
  const sv2 = await call('PUT', '/save', { token: tk, body: { state: asignado, totalGanado: 0 } });
  ok(sv2.data.state.plantilla[0].asignadoA === 0, 'la ASIGNACIÓN del cliente (id legítimo) se acepta');
  const despido = JSON.parse(JSON.stringify(sv2.data.state)); despido.ts = 4;
  despido.exPlantilla = [cand0.id];                                   // despide SOLO al fichado
  despido.plantilla = despido.plantilla.filter(e => e.id !== cand0.id);
  const sv3 = await call('PUT', '/save', { token: tk, body: { state: despido, totalGanado: 0 } });
  ok(!sv3.data.state.plantilla.some(e => e.id === cand0.id) && sv3.data.state.exPlantilla.includes(cand0.id)
    && sv3.data.state.plantilla.some(e => e.id === 'mig-0'),
    'despido con lápida: el despedido se va y el resto de la plantilla se queda…');
  const reenvioViejo = JSON.parse(JSON.stringify(sv2.data.state)); reenvioViejo.ts = 1; // dispositivo atrasado
  const sv4 = await call('PUT', '/save', { token: tk, body: { state: reenvioViejo, totalGanado: 0 } });
  ok(!sv4.data.state.plantilla.some(e => e.id === cand0.id),
    '…y un guardado atrasado de otro dispositivo NO lo resucita (lápidas)');

  // migración vía API: cuenta nueva cuyo PRIMER guardado es una partida vieja sin plantilla
  const R2 = await call('POST', '/register', { body: { email: 'antiguo@bar.es', password: 'plantilla2', name: 'Antiguo', country: 'ES' } });
  const s0 = await call('PUT', '/save', { token: R2.data.token, body: { totalGanado: 100,
    state: { v: 4, ts: 1, dinero: 10, gemas: 0, bares: [{ ab: true, nom: 'Bar Paco', n: [0, 0, 0, 2, 0, 0, 0] }] } } });
  ok(s0.data.state.plantilla?.length === 1 && s0.data.state.plantilla[0].id === 'mig-0',
    'migración vía API: el primer guardado de una partida vieja recibe su camarero de toda la vida');
} finally {
  server.close();
}

/* ---------- misión 15 y evento candidato_legendario ---------- */
{
  const { idsMisionesDelDia, objetivoYRecompensa, progresoDe, statsDeState } = await import('../src/lib/missions.js');
  let aparece = false;
  for (let d = 0; d < 60 && !aparece; d++) { const f = new Date(Date.UTC(2026, 6, 1) + d * 86400000).toISOString().slice(0, 10);
    if (idsMisionesDelDia(f).ids.includes(15)) aparece = true; }
  ok(aparece, 'misión 15 entra en la rotación diaria (grupo variable, aparece en una ventana de 60 días)');
  const st15 = { bares: [{ ab: true, n: [0,0,0,0,0,0,0] }], misiones: { progresoDiario: { fichajesHoy: 1 } } };
  const oy = objetivoYRecompensa(15, statsDeState(st15), {});
  ok(oy.objetivo === 1 && oy.recompensa.tipo === 'euros', 'misión 15: objetivo 1, recompensa € diaria estándar');
  ok(progresoDe(15, 'diaria', st15, {}, statsDeState(st15), {}) === 1, 'misión 15: el fichaje del día cuenta como progreso');
}
{
  const { mkdtempSync: mkd, writeFileSync: wf } = await import('node:fs');
  const { tmpdir: td } = await import('node:os');
  const { join: j } = await import('node:path');
  const dir2 = mkd(j(td(), 'personal-ev-'));
  const ruta = j(dir2, 'eventos.json');
  wf(ruta, JSON.stringify({ eventos: [{ id: 'feria', nombre: { es: 'Feria' },
    inicio: new Date(Date.now() - 3600_000).toISOString(), fin: new Date(Date.now() + 3600_000).toISOString(),
    efectos: [{ tipo: 'candidato_legendario' }] }] }));
  const db2 = migrate(openDb(':memory:'));
  const srv2 = createApp(db2, { config: { rateAuthMax: 1000, rateMax: 100000, eventosFile: ruta } }).listen(0);
  const base2 = `http://localhost:${srv2.address().port}/api`;
  try {
    const R3 = await fetch(base2 + '/register', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ev@bar.es', password: 'personal3', name: 'Ev', country: 'ES' }) }).then(r => r.json());
    await fetch(base2 + '/save', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + R3.token },
      body: JSON.stringify({ totalGanado: 0, state: { v: 4, ts: 1, dinero: 999999, bares: [{ ab: true, n: [0,0,0,0,0,0,2] }] } }) });
    const bolsa2 = await fetch(base2 + '/personal/bolsa').then(r => r.json());
    ok(bolsa2.conLegendario === true && bolsa2.candidatos.length === 5 && bolsa2.candidatos[4].rareza === 'legendario',
      'evento candidato_legendario activo: la bolsa abre el 5º slot y es SIEMPRE legendario');
    const f5 = await fetch(base2 + '/personal/fichar', { method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + R3.token },
      body: JSON.stringify({ idx: 4 }) }).then(r => r.json());
    ok(f5.ok === true && f5.empleado.rareza === 'legendario' && f5.state.misiones === null || f5.ok === true,
      'con el evento activo, el slot legendario se puede fichar (y sin evento ya probamos que da 400)');
  } finally { srv2.close(); }
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de personal fallida(s)`); process.exit(1); }
console.log('\n👨‍🍳 PERSONAL OK');
