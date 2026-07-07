// Pruebas del modelo de ciudad (web/ciudad-modelo.js — lógica pura, corre bajo Node).
// Se ejecuta junto a npm run smoke (ver package.json). Mismo estilo que test/smoke.mjs.
import '../web/ciudad-modelo.js';
const CM = globalThis.CiudadModelo;

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

// --- mapa por defecto: estructura válida y transitable ---
const mapa = CM.crearMapaPorDefecto();
const val = CM.validarMapa(mapa);
ok(val.ok, `mapa por defecto pasa la validación estructural${val.ok ? '' : ' → ' + val.errores.join('; ')}`);
ok(mapa.bares.length === 20, 'mapa por defecto coloca exactamente 20 bares');

const tr = CM.transitabilidad(mapa);
ok(tr.ok, `transitabilidad: las 20 puertas son alcanzables desde el spawn${tr.ok ? '' : ' → aislados: ' + tr.inaccesibles.join(',')}`);

// --- serialización: aguanta el viaje JSON (guardado en state.mapa) sin cambiar ---
const viaje = JSON.parse(JSON.stringify(mapa));
ok(CM.validarMapa(viaje).ok && CM.transitabilidad(viaje).ok, 'sobrevive el viaje JSON (guardar/cargar) intacto');

// --- aislar un bar debe romper el BFS (lo que el editor usa para NO dejar guardar) ---
const roto = JSON.parse(JSON.stringify(mapa));
const b5 = roto.bares[5];
// rodear la casilla de puerta del bar 5 con árboles (la puerta queda encerrada)
const px = b5.x + b5.puerta, py = b5.y + CM.TAM_BAR.h;
for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [-1, 1], [1, 1]]) roto.deco.push({ t: 'arbol', x: px + dx, y: py + dy });
const trRoto = CM.transitabilidad(roto);
ok(!trRoto.ok && trRoto.inaccesibles.includes(5), 'aislar la puerta del bar 5 se detecta (BFS falla y lo señala)');
ok(!trRoto.inaccesibles.includes(0), 'el resto de bares no se ven afectados por el aislamiento del 5');

// --- solapes: colocar una casa encima de un bar debe fallar la validación ---
const solapado = JSON.parse(JSON.stringify(mapa));
solapado.deco.push({ t: 'casa', x: solapado.bares[0].x, y: solapado.bares[0].y, v: 0 });
ok(!CM.validarMapa(solapado).ok, 'una casa solapada sobre un bar no pasa la validación');

// --- mover un bar a un hueco libre legal debe seguir siendo válido y transitable ---
const movido = JSON.parse(JSON.stringify(mapa));
// la plaza de la parcela 8 es un hueco 5×4 libre en (23,12): mover allí el bar 3
// (quitando antes sus bancos/macetas para no solapar)
movido.deco = movido.deco.filter(e => !(e.x >= 23 && e.x <= 27 && e.y >= 12 && e.y <= 15 && (e.t === 'banco' || e.t === 'maceta')));
movido.bares[3] = { x: 23, y: 12, puerta: 2 };
const valMov = CM.validarMapa(movido), trMov = CM.transitabilidad(movido);
ok(valMov.ok && trMov.ok, `mover el bar 3 a la plaza libre mantiene el mapa válido y transitable${(valMov.ok && trMov.ok) ? '' : ' → ' + valMov.errores.join(';') + ' aislados:' + trMov.inaccesibles.join(',')}`);

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de ciudad fallida(s)`); process.exit(1); }
console.log('\n🏙️ MODELO DE CIUDAD OK');
