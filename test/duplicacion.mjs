// GUARDIA DE LÓGICA DUPLICADA — el talón de Aquiles documentado del proyecto (CLAUDE.md).
// Si el catálogo de misiones del juego (HTML) y el del backend (src/lib/missions.js) divergen,
// o el juego deja de consumir el módulo canónico de economía, ESTA suite falla en CI.
//
// Estrategia por bloque:
//  A) Misiones (única duplicación real que queda): se EXTRAE la sección duplicada del HTML
//     (entre sus marcadores) y se EJECUTA con node:vm; después se comparan rotación, objetivos
//     y recompensas contra el backend sobre cientos de entradas deterministas.
//  B) Economía: el HTML debe consumir Economia.* (fuente única) y NO re-definir fórmulas;
//     el adaptador del backend (economySim.js) debe re-exportar exactamente el módulo canónico.
//  C) Config espejo: los DEFECTOS del cliente (CFG) deben coincidir con los del servidor
//     (remoteConfig.js) en todas las claves que el cliente conoce.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as MB from '../src/lib/missions.js';
import * as Sim from '../src/lib/economySim.js';
import '../web/economia.js';
import { CONFIG_REMOTA_DEFECTOS } from '../src/routes/remoteConfig.js';

const Economia = globalThis.Economia;
const html = readFileSync(new URL('../web/imperio-de-bares.html', import.meta.url), 'utf8');

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- A) misiones: extraer la sección duplicada del HTML y ejecutarla ---------- */
const ini = html.indexOf('const FUENTE_COCTELERO');
const fin = html.indexOf('function textoDeMision');
ok(ini > 0 && fin > ini, 'la sección duplicada de misiones sigue localizable en el HTML (marcadores intactos)');

let juego = null;
try {
  const codigo = html.slice(ini, fin) +
    '\n;({ fechaUTC, semanaUTC, idsMisionesDelDia, idsMisionesDeLaSemana, objetivoYRecompensa })';
  juego = vm.runInNewContext(codigo, { Math, Date, Set, Number, Object });
} catch (e) {
  ok(false, `la sección de misiones del HTML se puede ejecutar aislada (${e.message})`);
}

if (juego) {
  // Rotación diaria: 400 fechas seguidas → mismos ids y misma fuente de la misión 6.
  let rotacionIgual = true, semanalIgual = true;
  for (let i = 0; i < 400; i++) {
    const fecha = new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10);
    if (!eq(juego.idsMisionesDelDia(fecha), MB.idsMisionesDelDia(fecha))) { rotacionIgual = false; break; }
  }
  for (let est = 0; est <= 15; est++)
    if (!eq(juego.idsMisionesDeLaSemana('2026-07-06', est), MB.idsMisionesDeLaSemana('2026-07-06', est))) { semanalIgual = false; break; }
  ok(rotacionIgual, 'DUPLICACIÓN misiones: la rotación diaria coincide juego↔backend en 400 fechas');
  ok(semanalIgual, 'DUPLICACIÓN misiones: la selección semanal coincide juego↔backend (0..15 estrellas)');

  // Objetivos y recompensas: rejilla determinista de stats × los 14 tipos × ambos periodos.
  const muestras = [];
  for (const tierMax of [0, 1, 3, 7, 12, 20])
    for (const ritmo of [0, 2.5, 40, 1234.56])
      muestras.push({ tierMax, baresAbiertos: Math.min(tierMax, 20), mejorBarRitmo: ritmo / 2,
        estrellas: tierMax, mult: 1 + tierMax * 0.05, ritmo, nivelFuente: tierMax % 9 });
  let objetivosIgual = true; let donde = '';
  bucle: for (const stats of muestras) for (let id = 1; id <= 14; id++) for (const periodo of [undefined, 'semanal']) {
    const a = juego.objetivoYRecompensa(id, stats, { periodo });
    const b = MB.objetivoYRecompensa(id, stats, { periodo });
    if (!eq(a, b)) { objetivosIgual = false; donde = `id=${id} periodo=${periodo} tierMax=${stats.tierMax} ritmo=${stats.ritmo}: juego=${JSON.stringify(a)} backend=${JSON.stringify(b)}`; break bucle; }
  }
  ok(objetivosIgual, `DUPLICACIÓN misiones: objetivo y recompensa idénticos en ${muestras.length * 14 * 2} combinaciones${objetivosIgual ? '' : ' → ' + donde}`);
}

/* ---------- B) economía: fuente única de verdad ---------- */
ok(html.includes('Economia.FUENTES') && html.includes('Economia.G_UP') && html.includes('Economia.multPasivo')
  && html.includes('Economia.estrellasPorReforma') && html.includes('Economia.TRASPASO'),
  'ECONOMÍA: el juego consume el módulo canónico (Economia.*) para fórmulas clave');
ok(!html.includes("{k:'grifo'") && !/G_UP\s*=\s*5\.5/.test(html) && !/TRASPASO\.push/.test(html),
  'ECONOMÍA: el HTML no re-define tablas/fórmulas económicas por su cuenta');
ok(Sim.G_UP === Economia.G_UP && Sim.FUENTES === Economia.FUENTES
  && Sim.multPasivo === Economia.multPasivo && Sim.acotarTotalGanado === Economia.acotarTotalGanado
  && Sim.progresoPlausible === Economia.progresoPlausible,
  'ECONOMÍA: economySim.js (backend) re-exporta EXACTAMENTE el módulo canónico (misma identidad)');

/* ---------- C) config espejo: defectos del cliente (CFG) vs del servidor ---------- */
const mCfg = html.match(/const CFG=\{[\s\S]*?\n\};/);
ok(!!mCfg, 'CONFIG: el bloque de defectos CFG sigue localizable en el HTML');
if (mCfg) {
  let cfg = null;
  try { cfg = vm.runInNewContext(mCfg[0].replace(/^const CFG=/, '(') .replace(/;$/, ')'), {}); }
  catch (e) { ok(false, `CONFIG: CFG del HTML evaluable aislado (${e.message})`); }
  if (cfg) {
    const difs = [];
    for (const [k, v] of Object.entries(cfg.flags || {}))
      if (CONFIG_REMOTA_DEFECTOS.flags[k] !== v) difs.push(`flags.${k}: juego=${v} servidor=${CONFIG_REMOTA_DEFECTOS.flags[k]}`);
    for (const [k, v] of Object.entries(cfg.balance || {}))
      if (CONFIG_REMOTA_DEFECTOS.balance[k] !== v) difs.push(`balance.${k}: juego=${v} servidor=${CONFIG_REMOTA_DEFECTOS.balance[k]}`);
    ok(difs.length === 0, `CONFIG: los defectos del cliente coinciden con los del servidor${difs.length ? ' → ' + difs.join('; ') : ''}`);
  }
}

/* ciudad-modelo.js y economia.js no necesitan guardia de divergencia: son EL MISMO archivo en
   navegador (script src) y en Node (import) — la duplicación es imposible por construcción. */

if (fallos) { console.error(`\n💥 ${fallos} guardia(s) de duplicación fallida(s)`); process.exit(1); }
console.log('\n🛡️ GUARDIA DE DUPLICACIÓN OK');
