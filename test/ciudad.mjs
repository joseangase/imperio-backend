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

// --- casos límite (QA): mapas extremos que un editor humano puede llegar a crear ---
{
  // 1) mapa "pelado": sin NINGÚN decorado (ni árboles de borde) → sigue siendo válido y transitable
  const pelado = JSON.parse(JSON.stringify(mapa));
  pelado.deco = [];
  ok(CM.validarMapa(pelado).ok && CM.transitabilidad(pelado).ok,
    'caso límite: un mapa sin ningún decorado sigue siendo válido y transitable');

  // 2) mapa "bosque": un árbol en CADA casilla de césped (máxima densidad de props legal:
  //    aceras y calles quedan libres) → las 20 puertas siguen alcanzables por las aceras
  const bosque = JSON.parse(JSON.stringify(mapa));
  const col = CM.calcularColision(bosque);
  for (let y = 1; y < CM.ALTO - 1; y++) for (let x = 1; x < CM.ANCHO - 1; x++)
    if (bosque.terreno[y][x] === '.' && !col.bloqueado(x, y)) bosque.deco.push({ t: 'arbol', x, y });
  const valBosque = CM.validarMapa(bosque), trBosque = CM.transitabilidad(bosque);
  ok(valBosque.ok && trBosque.ok,
    `caso límite: densidad máxima de árboles en el césped no aísla ningún bar (${bosque.deco.length} props)`);

  // 3) bar pegado al borde jugable inferior (huella hasta la antepenúltima fila, puerta en la
  //    penúltima, con el anillo de árboles del borde justo debajo): intercambiamos las
  //    colocaciones de los bares 15 y 19 para no solapar nada — debe seguir todo conectado
  //    porque el césped y las aceras de alrededor son transitables.
  const borde = JSON.parse(JSON.stringify(mapa));
  const sitioViejo19 = borde.bares[19];
  borde.bares[15] = { ...sitioViejo19 };                       // el 15 ocupa la parcela del 19
  borde.bares[19] = { x: 1, y: CM.ALTO - 6, puerta: 2 };       // huella y=42..45, puerta en y=46
  const valBorde = CM.validarMapa(borde), trBorde = CM.transitabilidad(borde);
  ok(valBorde.ok && trBorde.ok,
    `caso límite: un bar pegado al borde jugable sigue siendo alcanzable${valBorde.ok ? '' : ' → ' + valBorde.errores.join(';')}${trBorde.ok ? '' : ' → aislados: ' + trBorde.inaccesibles.join(',')}`);

  // 4) el MISMO bar con sus dos únicos accesos sellados con árboles → el BFS lo señala a ÉL
  const sellado = JSON.parse(JSON.stringify(borde));
  const puerta = { x: sellado.bares[19].x + sellado.bares[19].puerta, y: sellado.bares[19].y + CM.TAM_BAR.h };
  const colSell = CM.calcularColision(sellado);
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
    const px = puerta.x + dx, py = puerta.y + dy;
    if (px > 0 && py > 0 && px < CM.ANCHO - 1 && py < CM.ALTO - 1 && !colSell.bloqueado(px, py))
      sellado.deco.push({ t: 'arbol', x: px, y: py });
  }
  const trSell = CM.transitabilidad(sellado);
  ok(!trSell.ok && trSell.inaccesibles.includes(19) && trSell.inaccesibles.length === 1,
    'caso límite: sellar sus accesos con árboles se detecta y señala exactamente al bar 19');
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de ciudad fallida(s)`); process.exit(1); }
console.log('\n🏙️ MODELO DE CIUDAD OK');
