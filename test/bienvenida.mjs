// BIENVENIDA — política de aparición y tablón de novedades (lógica PURA, testable bajo Node).
// El DOM/contador/juice son de navegador y se verifican a mano (HANDOFF-BIENVENIDA.md); la
// coincidencia "mostrado === aplicado" es estructural (mismo `g`) y se comprobó en navegador.
import '../web/bienvenida.js';
const B = globalThis.Bienvenida;

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- debeMostrar: umbral + guards ---------- */
const base = { segAusente: 9999, umbral: 600, tutorialHecho: true, gananciaOffline: 5000, sinBienvenida: false };
ok(B.debeMostrar(base) === true, 'se muestra con ausencia > umbral, ganancia > 0, fuera de onboarding');
ok(B.debeMostrar({ ...base, segAusente: 300 }) === false, 'NO se muestra si la ausencia es menor que el umbral (10 min)');
ok(B.debeMostrar({ ...base, tutorialHecho: false }) === false, 'JAMÁS en la primera sesión / onboarding (guard tutorialHecho)');
ok(B.debeMostrar({ ...base, gananciaOffline: 0 }) === false, 'NO se muestra sin ganancia offline (nada que celebrar)');
ok(B.debeMostrar({ ...base, sinBienvenida: true }) === false, 'respeta la preferencia "no mostrar resumen"');
ok(B.debeMostrar({ ...base, umbral: 20000 }) === false, 'el umbral es configurable (uno alto la suprime)');

/* ---------- novedades: orden, sin spam, capado, tope ---------- */
ok(B.novedades({ gananciaOffline: 100 }).length === 1, 'sin novedades pendientes → solo la línea de offline (nada de spam)');
ok(B.novedades({ gananciaOffline: 100 })[0].i18nKey === 'offline', 'la primera línea es siempre la ganancia offline');
ok(B.novedades({ gananciaOffline: 100, topeAlcanzado: true })[0].i18nKey === 'offlineTope',
  'con el tope alcanzado, la línea offline usa su variante (incentivo honesto)');

// candidatos: solo si hay bolsa nueva Y hueco libre
ok(B.novedades({ gananciaOffline: 1, candidatosNuevos: 3, huecosLibres: 0 }).length === 1,
  'candidatos sin hueco libre → no aparece la línea');
ok(B.novedades({ gananciaOffline: 1, candidatosNuevos: 3, huecosLibres: 2 }).some(l => l.tipo === 'candidatos'),
  'candidatos con hueco libre → aparece, con deep-link a abrirCandidatos');
ok(B.novedades({ gananciaOffline: 1, candidatosNuevos: 3, huecosLibres: 2 }).find(l => l.tipo === 'candidatos').accion === 'abrirCandidatos',
  'la línea de candidatos deep-linkea a abrirCandidatos');

// cada tipo aparece solo si aplica
ok(!B.novedades({ gananciaOffline: 1, misionesPorReclamar: 0 }).some(l => l.tipo === 'misiones'), 'sin misiones por reclamar → sin línea');
ok(B.novedades({ gananciaOffline: 1, misionesPorReclamar: 2 }).some(l => l.tipo === 'misiones'), 'con misiones por reclamar → línea + deep-link');
ok(B.novedades({ gananciaOffline: 1, diarioPendiente: true }).some(l => l.tipo === 'diario'), 'racha diaria pendiente → línea');
ok(B.novedades({ gananciaOffline: 1, eventoActivo: true }).some(l => l.tipo === 'evento'), 'evento activo → línea');
ok(B.novedades({ gananciaOffline: 1, clanCercaMeta: true, clanPct: 80 }).some(l => l.tipo === 'clan'), 'bote de clan cerca de la meta → línea');
ok(B.novedades({ gananciaOffline: 1, puntaEnSeg: 120 }).some(l => l.tipo === 'punta'), 'hora punta inminente → línea (sin deep-link)');

// capado a 5 aunque haya de todo
const todo = { gananciaOffline: 1, candidatosNuevos: 2, huecosLibres: 1, misionesPorReclamar: 3,
  diarioPendiente: true, eventoActivo: true, clanCercaMeta: true, clanPct: 90, puntaEnSeg: 60 };
ok(B.novedades(todo).length === B.MAX_LINEAS, `nunca más de ${B.MAX_LINEAS} líneas (no abrumar) aunque haya de todo`);
ok(B.novedades(todo)[0].tipo === 'offline', 'con todo pendiente, la ganancia offline sigue siendo la primera');

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de bienvenida fallida(s)`); process.exit(1); }
console.log('\n🏠 BIENVENIDA OK');
