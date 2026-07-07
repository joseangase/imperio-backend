// ARNÉS DE BALANCE ECONÓMICO — verifica entre versiones que la curva de progresión no se
// desmadra: simula un jugador razonable con las fórmulas CANÓNICAS (web/economia.js) y
// comprueba que los hitos caen dentro de rangos objetivo. Si un cambio de balance hace que
// abrir bares sea trivial o imposible, esto se pone ROJO.
//
// Jugador simulado: juega ACTIVO (2 clics/seg, humano tranquilo), compra con una estrategia
// codiciosa simple (abrir el siguiente bar en cuanto puede; si no, la mejora más barata) y
// sin boosts ni prestigio. Es determinista: mismo balance → mismos números exactos.
//
// LOS RANGOS SON EL CONTRATO DE DISEÑO (calibrados sobre el balance actual, con holgura
// aproximada de ±50%): si cambias fórmulas A PROPÓSITO, recalibra los rangos en el mismo
// commit y dilo; si esto falla sin haber tocado balance, has roto la economía sin querer.
import '../web/economia.js';
const E = globalThis.Economia;

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };
const hms = (s) => s >= 3600 ? `${(s / 3600).toFixed(1)}h` : s >= 60 ? `${(s / 60).toFixed(1)}min` : `${Math.round(s)}s`;

const CLICS_SEG = 2;                       // humano tranquilo (el tope anti-cheat asume 10)
const costeMejora = (barI, f, nivel) =>    // misma fórmula que juego y backend (canónica)
  Math.floor(Math.round(E.FUENTES[f].c0 * Math.pow(E.G_UP, barI)) * Math.pow(E.FUENTES[f].mult, nivel));

function simular(horasMax) {
  const bares = [{ ab: true, n: [0, 0, 0, 0, 0, 0, 0] }];
  const abiertos = () => bares.length;
  const hitos = {};                        // nombre → segundos de juego activo
  let dinero = 0, t = 0, totalGanado = 0;
  const ingreso = () => {
    const pasivo = E.ingresoPasivoTotalPorSeg(bares);
    const mejor = bares.length - 1;        // clica en su mejor bar
    const clics = E.porClicBar(mejor, bares[mejor].n.map(Number)) * CLICS_SEG;
    return pasivo + clics;                 // sin boost ni estrellas: base pura
  };
  while (t < horasMax * 3600) {
    // decisión codiciosa: ¿qué es lo siguiente que quiero comprar?
    let objetivo = null;                   // {coste, aplicar}
    if (abiertos() < E.N_BARES) {
      const i = abiertos();
      objetivo = { coste: E.TRASPASO[i], aplicar: () => bares.push({ ab: true, n: [0, 0, 0, 0, 0, 0, 0] }) };
    }
    // la mejora más barata de cualquier bar abierto puede ganar al traspaso si es más barata
    for (let i = 0; i < bares.length; i++) for (let f = 0; f < E.FUENTES.length; f++) {
      const c = costeMejora(i, f, bares[i].n[f]);
      if (!objetivo || c < objetivo.coste) objetivo = { coste: c, aplicar: () => bares[i].n[f]++ };
    }
    // salto analítico: cuánto tarda en poder pagarlo al ritmo actual
    const rate = ingreso();
    if (rate <= 0) { t += 1; dinero += 0; continue; }  // no debería pasar (clics siempre > 0)
    const espera = Math.max(0, (objetivo.coste - dinero) / rate);
    t += espera; dinero += espera * rate; totalGanado += espera * rate;
    dinero -= objetivo.coste; objetivo.aplicar();

    const n = abiertos();
    if (n >= 2 && !hitos.bar2) hitos.bar2 = t;
    if (n >= 5 && !hitos.bar5) hitos.bar5 = t;
    if (n >= 10 && !hitos.bar10) hitos.bar10 = t;
    if (!hitos.estrella && E.estrellasPorReforma(totalGanado) >= 1) hitos.estrella = t;
    if (n >= 10 && hitos.estrella) break;  // ya tenemos todos los hitos que auditamos
  }
  return { hitos, t };
}

const { hitos } = simular(24 * 14);        // techo de simulación: 14 días de juego activo
console.log(`   hitos simulados → bar 2: ${hms(hitos.bar2)} · bar 5: ${hms(hitos.bar5)} · bar 10: ${hms(hitos.bar10 || Infinity)} · 1ª estrella: ${hms(hitos.estrella)}`);

// Contrato de progresión (juego activo, sin boosts): calibrado sobre el balance actual.
const enRango = (v, min, max) => v !== undefined && v >= min && v <= max;
ok(enRango(hitos.bar2, 2 * 60, 25 * 60),
  `bar 2 se abre entre 2 y 25 min de juego activo (ahora: ${hms(hitos.bar2)})`);
ok(enRango(hitos.bar5, 15 * 60, 3 * 3600),
  `bar 5 se abre entre 15 min y 3 h (ahora: ${hms(hitos.bar5)})`);
ok(enRango(hitos.bar10, 2 * 3600, 48 * 3600),
  `bar 10 se abre entre 2 h y 2 días de juego activo (ahora: ${hms(hitos.bar10 || Infinity)})`);
ok(enRango(hitos.estrella, 60, 30 * 60),
  `la primera estrella es ALCANZABLE entre 1 y 30 min (umbral de diseño: 10.000€ ganados; ahora: ${hms(hitos.estrella)})`);
ok(hitos.bar2 < hitos.bar5 && hitos.bar5 < (hitos.bar10 ?? Infinity),
  'la progresión es estrictamente creciente (cada bar cuesta más tiempo que el anterior)');

// Sanidad estructural del balance (independiente del simulador):
ok(E.TRASPASO.every((c, i) => i === 0 || c > E.TRASPASO[i - 1]), 'los traspasos crecen de forma monótona');
ok(E.TRASPASO[19] / E.TRASPASO[1] > 1000, 'el bar 20 es órdenes de magnitud más caro que el 2 (hay juego a largo plazo)');
const techo1h = E.techoIngresoPorSeg({ bares: [{ ab: true, n: [5, 5, 5, 5, 5, 5, 5] }], estrellas: 0 }, 0);
ok(Number.isFinite(techo1h) && techo1h > 0, 'las cotas anti-cheat producen números finitos y positivos con estados normales');

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de balance fallida(s)`); process.exit(1); }
console.log('\n📈 BALANCE ECONÓMICO OK');
