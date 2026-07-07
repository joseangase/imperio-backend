// TALENTOS — saneado/autoridad, presupuesto de poder (contrato de balance), migración sin
// empeorar, compra válida/inválida, respec en la Reforma y fusión multi-dispositivo.
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import '../src/lib/economySim.js';
const E = globalThis.Economia;

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- modelo: saneado y presupuesto de poder ---------- */
{
  const s1 = E.sanearTalentos({ gen: 2, gastados: ['g1', 'g2', 'i1'] }, 3);
  ok(JSON.stringify(s1.gastados.sort()) === JSON.stringify(['g1', 'g2', 'i1']) && s1.gen === 2,
    'sanear: una compra legal (coste 3 ≤ 3 estrellas) pasa entera');
  ok(E.sanearTalentos({ gastados: ['g2', 'g3'] }, 99).gastados.length === 0,
    'sanear: sin el nodo anterior de la rama, nada (lineal de verdad)');
  ok(JSON.stringify(E.sanearTalentos({ gastados: ['g1', 'g2', 'g3', 'g4'] }, 2).gastados) === JSON.stringify(['g1', 'g2']),
    'sanear: el prefijo se corta donde se acaba el presupuesto de estrellas');
  ok(E.sanearTalentos({ gastados: ['g7', 'hack', 'x9'] }, 99).gastados.length === 0,
    'sanear: nodos inventados o sueltos → fuera');
  ok(E.puntosGastados({ gastados: ['g1', 'g2', 'g3'] }) === 4, 'puntosGastados suma costes reales (1+1+2)');

  // CONTRATO DE BALANCE: presupuesto de poder del árbol COMPLETO (si alguien infla un nodo,
  // esto se pone rojo y obliga a recalibrar conscientemente).
  const todo = { gastados: Object.values(E.TALENTOS).flat().map(n => n.id) };
  const ef = E.efectosTalentos(todo);
  ok(ef.pasivoMult <= 1.80 + 1e-9, `contrato: pasivo global del árbol completo ≤ ×1.80 (real ×${ef.pasivoMult.toFixed(3)})`);
  ok(ef.autoMult <= 1.30 + 1e-9, `contrato: el auto-camarero (solo su fuente) ≤ ×1.30 (real ×${ef.autoMult.toFixed(2)})`);
  ok(ef.clicMult <= 9 + 1e-9, `contrato: clic del árbol completo ≤ ×9 (real ×${ef.clicMult.toFixed(2)})`);
  ok(ef.topeOfflineExtraSeg <= 12 * 3600, `contrato: offline extra ≤ 12 h (real ${ef.topeOfflineExtraSeg / 3600} h)`);
  ok(ef.descTraspasos >= 0.55 && ef.descMejoras >= 0.75, 'contrato: los descuentos de BARRIO no rompen la curva (≥×0.55/×0.75)');
  const coste = Object.values(E.TALENTOS).flat().reduce((a, n) => a + n.coste, 0);
  ok(coste === 51, `el árbol completo cuesta 51 puntos (17 por rama): elegir importa (real ${coste})`);
}

/* ---------- migración: fixture de época anterior (nadie empeora) ---------- */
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
  const R = await call('POST', '/register', { body: { email: 'vet@bar.es', password: 'talentos11', name: 'Vet', country: 'ES' } });
  const tk = R.data.token;
  // Partida de ÉPOCA ANTERIOR: 7 estrellas ya ganadas, sin campo talentos.
  const vieja = { v: 4, ts: 1, dinero: 500, gemas: 9, estrellas: 7, totalGanado: 120000, totalRun: 0,
    bares: [{ ab: true, nom: 'Bar Paco', n: [1, 3, 0, 0, 0, 0, 0] }] };
  const multAntes = E.multPasivo(7);
  const s1 = await call('PUT', '/save', { token: tk, body: { state: vieja, totalGanado: 120000 } });
  const st = s1.data.state;
  ok(st.talentos && st.talentos.gen === 0 && st.talentos.gastados.length === 0,
    'migración: partida vieja recibe talentos vacíos (7 estrellas = 7 puntos SIN gastar)');
  ok(E.multPasivo(st.estrellas) === multAntes && st.estrellas === 7 && st.gemas === 9,
    'migración: la Solera (multiplicador de siempre) queda EXACTAMENTE igual — nadie empeora');
  ok(7 - E.puntosGastados(st.talentos) === 7, 'migración: los 7 puntos quedan disponibles para el árbol');

  /* ---------- compra válida/inválida vía /save (autoridad) ---------- */
  const compra = { ...st, ts: 2, talentos: { gen: 0, gastados: ['g1', 'g2', 'i1', 'i2'] } }; // coste 4 ≤ 7
  const s2 = await call('PUT', '/save', { token: tk, body: { state: compra, totalGanado: 120000 } });
  ok(JSON.stringify([...s2.data.state.talentos.gastados].sort()) === JSON.stringify(['g1', 'g2', 'i1', 'i2']),
    'compra legal (4 puntos de 7): el servidor la acepta tal cual');
  const trampa = { ...s2.data.state, ts: 3,
    talentos: { gen: 0, gastados: ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7'] } }; // 34 pts con 7 estrellas
  const s3 = await call('PUT', '/save', { token: tk, body: { state: trampa, totalGanado: 120000 } });
  const gastoTrasTrampa = E.puntosGastados(s3.data.state.talentos);
  ok(gastoTrasTrampa <= 7,
    `autoridad: un árbol inflado (34 pts con 7 estrellas) se recorta al presupuesto real (quedan ${gastoTrasTrampa} pts)`);

  // el techo anti-cheat sube con un build LEGÍTIMO de IMPERIO, no con el falsificado
  const legit = { estrellas: 7, bares: vieja.bares, talentos: { gen: 0, gastados: ['i1', 'i2', 'i3'] } };
  const falso = { estrellas: 7, bares: vieja.bares, talentos: { gen: 0, gastados: ['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7'] } }; // 17 pts > 7
  const techoBase = E.techoIngresoPorSeg({ estrellas: 7, bares: vieja.bares }, 1e9, 1);
  const techoLegit = E.techoIngresoPorSeg(legit, 1e9, 1);
  const techoFalso = E.techoIngresoPorSeg(falso, 1e9, 1);
  ok(techoLegit > techoBase, 'cotas: un build legítimo de IMPERIO sube el techo (sin falsos positivos en shadow)');
  ok(techoFalso < techoLegit * 1.35, 'cotas: el árbol falsificado NO infla el techo más allá de lo saneado');

  /* ---------- respec en la Reforma (gen) y fusión multi-dispositivo ---------- */
  // dispositivo A reforma (respec: gen 1, todo devuelto) mientras B reenvía su build viejo (gen 0)
  const reforma = { ...s2.data.state, ts: 4, talentos: { gen: 1, gastados: [] } };
  await call('PUT', '/save', { token: tk, body: { state: reforma, totalGanado: 120000 } });
  const viejoB = { ...s2.data.state, ts: 2, talentos: { gen: 0, gastados: ['g1', 'g2', 'i1', 'i2'] } };
  const s4 = await call('PUT', '/save', { token: tk, body: { state: viejoB, totalGanado: 120000 } });
  ok(s4.data.state.talentos.gen === 1 && s4.data.state.talentos.gastados.length === 0,
    'respec: el gen más alto gana ENTERO — el dispositivo atrasado no resucita el build viejo');
  // a gen igual: unión (comprar en dos dispositivos suma nodos, nunca duplica)
  const compraA = { ...s4.data.state, ts: 5, talentos: { gen: 1, gastados: ['g1'] } };
  await call('PUT', '/save', { token: tk, body: { state: compraA, totalGanado: 120000 } });
  const compraB = { ...s4.data.state, ts: 6, talentos: { gen: 1, gastados: ['i1', 'i2'] } };
  const s5 = await call('PUT', '/save', { token: tk, body: { state: compraB, totalGanado: 120000 } });
  ok(JSON.stringify([...s5.data.state.talentos.gastados].sort()) === JSON.stringify(['g1', 'i1', 'i2']),
    'fusión a gen igual: unión de nodos de ambos dispositivos, sin duplicar puntos');
} finally {
  server.close();
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de talentos fallida(s)`); process.exit(1); }
console.log('\n⭐ TALENTOS OK');
