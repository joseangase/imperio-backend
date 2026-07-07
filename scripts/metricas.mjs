/* Observabilidad mínima, sin servicios externos: lee la BD local y resume lo que el dueño
   necesita para vigilar el modo shadow y la salud del servidor.

   Uso:  node --experimental-sqlite scripts/metricas.mjs   (o: npm run metricas)
   BD:   ./data/imperio.db por defecto (o DB_FILE=... como el servidor).

   Qué mira:
   - Jugadores y guardados/día (metricas_eventos).
   - DISCREPANCIAS del recálculo económico (modo shadow/enforce): cuántas, de qué tamaño
     (ratio reclamado/plausible), cuántas se aplicaron, y los jugadores con más avisos.
     → Con esto se decide el paso a 'enforce' (ver HANDOFF-BACKEND.md).
   - Errores 5xx por día. */
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';

const RUTA = process.env.DB_FILE || './data/imperio.db';
if (!existsSync(RUTA)) { console.error(`No existe la BD en ${RUTA} (¿servidor sin arrancar aún?)`); process.exit(1); }
const db = new DatabaseSync(RUTA, { readOnly: true });
const uno = (sql, ...a) => db.prepare(sql).get(...a) || {};
const todos = (sql, ...a) => db.prepare(sql).all(...a);
const existe = (t) => !!uno(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, t).name;

console.log(`📊 Métricas de Imperio de Bares — ${RUTA}\n`);

console.log(`Jugadores registrados: ${uno('SELECT COUNT(*) AS n FROM players').n}`);
console.log(`Partidas guardadas:    ${uno('SELECT COUNT(*) AS n FROM saves').n}`);

if (existe('metricas_eventos')) {
  const eventos = todos(`SELECT dia, tipo, n FROM metricas_eventos ORDER BY dia DESC, tipo LIMIT 30`);
  if (eventos.length) { console.log('\nEventos por día (últimos):');
    for (const e of eventos) console.log(`  ${e.dia}  ${e.tipo.padEnd(14)} ${e.n}`); }
}

if (existe('discrepancias')) {
  const d = uno(`SELECT COUNT(*) AS n, COALESCE(AVG(ratio),0) AS media, COALESCE(MAX(ratio),0) AS maximo,
                        SUM(aplicado) AS aplicadas FROM discrepancias`);
  console.log(`\nDiscrepancias del recálculo económico: ${d.n} (aplicadas: ${d.aplicadas || 0})`);
  if (d.n > 0) {
    console.log(`  ratio reclamado/plausible → media ×${d.media.toFixed(1)}, máximo ×${d.maximo.toFixed(1)}`);
    console.log('  (ratio ≈1 = el modelo del servidor casi cuadra; ratios altos = reclamos imposibles)');
    const top = todos(`SELECT d.player_id, COUNT(*) AS avisos, MAX(d.ratio) AS peor, p.name
                       FROM discrepancias d LEFT JOIN players p ON p.id=d.player_id
                       GROUP BY d.player_id ORDER BY avisos DESC LIMIT 10`);
    console.log('  Jugadores con más avisos:');
    for (const t of top) console.log(`    ${(t.name || '(cuenta borrada)').padEnd(16)} avisos:${String(t.avisos).padEnd(4)} peor ratio ×${t.peor.toFixed(1)}`);
    const recientes = todos(`SELECT ts, dt_seg, aumento_cliente, aumento_plausible, ratio, modo, aplicado
                             FROM discrepancias ORDER BY ts DESC LIMIT 5`);
    console.log('  Últimas 5:');
    for (const r of recientes) console.log(`    ${new Date(r.ts).toISOString()}  dt=${Math.round(r.dt_seg)}s  cliente=+${Math.round(r.aumento_cliente)}€  plausible=+${Math.round(r.aumento_plausible)}€  ×${r.ratio.toFixed(1)}  [${r.modo}${r.aplicado ? ', APLICADA' : ''}]`);
  } else {
    console.log('  Ninguna todavía: o nadie hace trampas, o hay poco tráfico. Déjalo en shadow un tiempo.');
  }
}
console.log('');
