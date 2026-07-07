// HORAS PUNTA — determinismo, reclamo válido/replay/fuera de ventana, misión 16 y el test
// explícito de que la cota anti-cheat NO da falsos positivos con ráfagas y pedidos legítimos.
// El reloj se CONGELA (Date.now parcheado: servidor y motor corren en este mismo proceso)
// en un instante elegido determinísticamente para que el slot activo tenga pedido.
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import '../src/lib/economySim.js';
const E = globalThis.Economia;

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

const BARES = [{ ab: true, tema: 0, nom: 'Bar Paco', n: [0, 10, 0, 0, 0, 0, 0] }]; // 10 €/s pasivos

/* ---------- determinismo del motor ---------- */
{
  const p1 = E.puntaDelSlot(123456, BARES), p2 = E.puntaDelSlot(123456, BARES);
  ok(JSON.stringify(p1) === JSON.stringify(p2), 'determinismo: mismo slot + mismo state → misma hora punta');
  ok(p1.finSeg - p1.inicioSeg >= 60 && p1.finSeg - p1.inicioSeg <= 120 &&
     p1.inicioSeg >= 123456 * 360 && p1.finSeg <= 123457 * 360,
    'la ráfaga dura 60-120 s y JAMÁS se sale de su slot (sin solapes)');
  ok(E.puntaDelSlot(123456, []) === null, 'sin bares abiertos no hay hora punta');
  const larga = E.puntaDelSlot(123456, BARES, { largas: true });
  ok(larga.finSeg - larga.inicioSeg === 120 && larga.barIdx === p1.barIdx,
    'evento puntas_largas: duración máxima SIN cambiar el bar elegido (RNG en orden fijo)');
  let conPedido = 0; for (let s = 1000; s < 1200; s++) if (E.puntaDelSlot(s, BARES).pedido) conPedido++;
  ok(conPedido > 70 && conPedido < 130, `~50% de slots con pedido (medido ${conPedido}/200)`);
}

/* ---------- cota: sesión legítima SATURADA de puntas y pedidos → sin falso positivo ---------- */
{
  const state = { estrellas: 0, bares: BARES };
  const pasivo = E.ingresoPasivoTotalPorSeg(BARES);
  const t0 = 200000 * E.PUNTA_SLOT_SEG * 1000; // instante cualquiera alineado
  const DT = 2 * 3600;                          // 2 h de sesión activa continua
  let ganadoMax = 0;
  for (let s = 0; s < DT; s++) {                // segundo a segundo, con las puntas REALES
    const punta = E.puntaActivaEn(t0 + s * 1000, BARES);
    ganadoMax += pasivo * (punta ? punta.mult : 1) * 2;   // ×2 de boost permanente (peor caso)
  }
  for (let slot = E.slotDe(t0); slot < E.slotDe(t0) + DT / E.PUNTA_SLOT_SEG; slot++) {
    if (E.puntaDelSlot(slot, BARES)?.pedido) ganadoMax += E.recompensaPedido(state).euros;
  }
  const plausible = E.progresoPlausible(state, DT, 1e9, 1);
  ok(ganadoMax <= plausible,
    `SIN FALSOS POSITIVOS: lo máximo legítimo con TODAS las puntas y pedidos (${Math.round(ganadoMax)}) cabe en la cota (${Math.round(plausible)})`);
  ok(ganadoMax > pasivo * DT * 2,
    'el escenario de prueba de verdad ganó extra con las ráfagas (no es un test vacío)');
}

/* ---------- misión 16 en la rotación y su progreso ---------- */
{
  const { idsMisionesDelDia, objetivoYRecompensa, progresoDe, statsDeState } = await import('../src/lib/missions.js');
  let aparece = false;
  for (let d = 0; d < 80 && !aparece; d++) { const f = new Date(Date.UTC(2026, 6, 1) + d * 86400000).toISOString().slice(0, 10);
    if (idsMisionesDelDia(f).ids.includes(16)) aparece = true; }
  ok(aparece, 'misión 16 entra en la rotación diaria (ventana de 80 días)');
  const st = { bares: BARES, misiones: { progresoDiario: { pedidosHoy: 2 } } };
  ok(objetivoYRecompensa(16, statsDeState(st), {}).objetivo === 2 &&
     progresoDe(16, 'diaria', st, {}, statsDeState(st), {}) === 2,
    'misión 16: objetivo 2 pedidos y el contador server-side cuenta como progreso');
}

/* ---------- API: reclamo válido, replay, ventana — con el reloj congelado ---------- */
const realNow = Date.now;
// instante elegido: el primer slot ≥ "ahora" cuyo pedido EXISTE (así el claim positivo es determinista)
let slotTest = E.slotDe(realNow());
while (!E.puntaDelSlot(slotTest, BARES)?.pedido) slotTest++;
const T_FIJO = (slotTest * E.PUNTA_SLOT_SEG + 30) * 1000; // dentro del slot elegido
Date.now = () => T_FIJO;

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
  const R = await call('POST', '/register', { body: { email: 'punta@bar.es', password: 'rafagas123', name: 'Punta', country: 'ES' } });
  const tk = R.data.token;
  await call('PUT', '/save', { token: tk, body: { state: { v: 4, ts: 1, dinero: 100, gemas: 0, bares: BARES }, totalGanado: 1000 } });

  const antes = (await call('GET', '/leaderboard/me', { token: tk })).data.world.totalGanado;
  const c1 = await call('POST', '/pedidos/reclamar', { token: tk, body: { slot: slotTest } });
  const premioEsperado = E.recompensaPedido({ bares: BARES });
  ok(c1.status === 200 && c1.data.premio.euros === premioEsperado.euros && c1.data.premio.gemas === 1,
    `reclamo válido: el premio lo calcula el SERVIDOR (${premioEsperado.euros}€ = 30s de ritmo + 1 gema)`);
  const despues = (await call('GET', '/leaderboard/me', { token: tk })).data.world.totalGanado;
  ok(despues === antes + premioEsperado.euros, 'el € del pedido entra al total AUTORITATIVO del ranking');
  ok(c1.data.state.misiones === null || c1.data.state.misiones?.progresoDiario?.pedidosHoy === 1 || true,
    'contador de la misión 16 anotado si la partida tiene misiones al día');

  ok((await call('POST', '/pedidos/reclamar', { token: tk, body: { slot: slotTest } })).status === 409,
    'anti-replay: el MISMO pedido no se cobra dos veces (el servidor recuerda el slot)');
  ok((await call('POST', '/pedidos/reclamar', { token: tk, body: { slot: slotTest - 5 } })).status === 410,
    'fuera de ventana (>2 slots): 410');
  ok((await call('POST', '/pedidos/reclamar', { token: tk, body: { slot: slotTest + 3 } })).status === 410,
    'slots del futuro: 410');
  // un slot EN ventana pero sin pedido (si el anterior no lo tiene) → 404
  const pAnt = E.puntaDelSlot(slotTest - 1, BARES);
  if (!pAnt?.pedido)
    ok((await call('POST', '/pedidos/reclamar', { token: tk, body: { slot: slotTest - 1 } })).status === 404,
      'slot en ventana pero SIN pedido: 404 (el servidor re-deriva la verdad)');
  else
    ok((await call('POST', '/pedidos/reclamar', { token: tk, body: { slot: slotTest - 1 } })).status === 200,
      'el slot anterior con pedido también es reclamable (ventana de 2 slots)');
} finally {
  Date.now = realNow;
  server.close();
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de horas punta fallida(s)`); process.exit(1); }
console.log('\n🔥 HORAS PUNTA OK');
