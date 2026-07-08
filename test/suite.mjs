// RUNNER DE LA SUITE DE CALIDAD — ejecuta todos los bloques en orden, con cabeceras claras y
// resumen final. `npm run smoke` apunta aquí (el nombre se conserva: es el gate de siempre,
// solo que ahora cubre mucho más). Cada bloque también se puede lanzar suelto:
//   node --experimental-sqlite test/<bloque>.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const AQUI = dirname(fileURLToPath(import.meta.url));

// [archivo, qué cubre] — el orden va de "humo de la API" a comprobaciones transversales.
const BLOQUES = [
  ['smoke.mjs',        'API end-to-end: cuentas, guardado+autoridad, ranking, misiones, RGPD'],
  ['duplicacion.mjs',  'guardia de lógica duplicada juego↔backend (misiones, economía, config)'],
  ['balance.mjs',      'arnés económico: la curva de progresión dentro de rangos-contrato'],
  ['migracion.mjs',    'migración de guardados y BD antiguas sin pérdida + alarma de campo olvidado'],
  ['concurrencia.mjs', 'guardados/reclamos simultáneos y anti-replay (sin pérdida ni duplicación)'],
  ['ciudad.mjs',       'modelo de ciudad: transitabilidad BFS, mapas por defecto y casos límite'],
  ['eventos.mjs',      'live-ops: lenguaje de eventos, caducidad, pase de temporada verificado'],
  ['clanes.mjs',       'clanes: aportes concurrentes, ligas con temporada, anti-abuso, muro'],
  ['talentos.mjs',     'árbol de prestigio: saneado/autoridad, presupuesto de poder, migración, respec, fusión'],
  ['personal.mjs',     'empleados: bolsa determinista, fichaje verificado, migración, lápidas, cotas'],
  ['puntas.mjs',       'horas punta: determinismo, reclamo/replay/ventana, cota sin falsos positivos'],
  ['recetario.mjs',    'recetario: catálogo, techo de bonus, descubrimiento verificado, server-owned, colecciones'],
  ['visitas.mjs',      'visitas de clan: anti-fuga de la proyección, autorización, propinas, likes'],
  ['sonido.mjs',       'audio/juice: fusión ts de las preferencias + tolerancia del registro central'],
  ['bienvenida.mjs',   'bienvenida de vuelta: política de aparición (umbral/guards) y tablón de novedades sin spam'],
  ['sistema.mjs',      'recorrido END-TO-END de todo junto: registro→2 dispositivos→misión→evento→pase→clan→ranking→editar ciudad→reabrir'],
  ['seguridad.mjs',    'secretos hardcodeados + npm audit (producción)'],
];

let rotos = [];
for (const [archivo, cubre] of BLOQUES) {
  console.log(`\n━━━ ${archivo} — ${cubre} ━━━`);
  const r = spawnSync(process.execPath, ['--experimental-sqlite', join(AQUI, archivo)],
    { stdio: 'inherit', cwd: join(AQUI, '..') });
  if (r.status !== 0) rotos.push(archivo);
}

console.log('\n══════════════════════════════════════════');
if (rotos.length) {
  console.error(`💥 SUITE EN ROJO — bloques con fallos: ${rotos.join(', ')}`);
  process.exit(1);
}
console.log(`🏆 SUITE DE CALIDAD COMPLETA EN VERDE (${BLOQUES.length} bloques)`);
