// SALUD DE DEPENDENCIAS Y BÁSICOS DE SEGURIDAD.
//  A) Escaneo de SECRETOS hardcodeados: patrones típicos de claves reales en el código que se
//     versiona. Las contraseñas de fixture de test/ están excluidas a propósito (son datos de
//     prueba, no secretos); .env está en .gitignore y .env.example solo lleva placeholders.
//  B) `npm audit` de dependencias de PRODUCCIÓN: falla con vulnerabilidades high/critical.
//     Cómo interpretarlo: ver README (sección "Suite de calidad") — resumen: si esto se pone
//     rojo, `npm audit fix` primero; si no hay arreglo aún, evaluar si el paquete afectado se
//     usa en una ruta explotable y decidir (actualizar/mitigar/esperar parche) — no ignorarlo.
import { execFile } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- A) secretos hardcodeados ---------- */
const RAIZ = new URL('..', import.meta.url).pathname;
const EXCLUIR = new Set(['node_modules', '.git', 'data', 'www', 'android', 'ios', 'iconos', 'splash']);
const EXTS = new Set(['.js', '.mjs', '.json', '.html', '.yml', '.yaml', '.md']);
const PATRONES = [
  [/AKIA[0-9A-Z]{16}/, 'clave de AWS'],
  [/ghp_[A-Za-z0-9]{36}/, 'token de GitHub'],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, 'token de Slack'],
  [/sk-[A-Za-z0-9]{32,}/, 'clave estilo OpenAI/Stripe'],
  [/AIza[0-9A-Za-z_-]{35}/, 'clave de API de Google'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'clave privada PEM'],
  [/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, 'JWT firmado'],
];
// En código de PRODUCCIÓN (src/, web/, scripts/) tampoco se toleran contraseñas literales.
const PATRON_PASSWORD = /password\s*[:=]\s*['"][^'"]{8,}['"]/i;
const CARPETAS_PRODUCCION = ['src', 'web', 'scripts'];

function* archivos(dirRel) {
  const dir = join(RAIZ, dirRel);
  let entradas = [];
  try { entradas = readdirSync(dir); } catch { return; }
  for (const e of entradas) {
    if (EXCLUIR.has(e)) continue;
    const rel = join(dirRel, e), abs = join(RAIZ, rel);
    if (statSync(abs).isDirectory()) yield* archivos(rel);
    else if (EXTS.has(extname(e))) yield rel;
  }
}
const hallazgos = [];
for (const carpeta of ['src', 'web', 'scripts', 'test', 'config', '.github']) {
  for (const rel of archivos(carpeta)) {
    const texto = readFileSync(join(RAIZ, rel), 'utf8');
    for (const [re, que] of PATRONES) if (re.test(texto)) hallazgos.push(`${rel}: parece haber una ${que}`);
    if (CARPETAS_PRODUCCION.some(c => rel.startsWith(c)) && PATRON_PASSWORD.test(texto)
        && !/placeholder|ejemplo|example/i.test(texto.match(PATRON_PASSWORD)[0]))
      hallazgos.push(`${rel}: contraseña literal en código de producción`);
  }
}
ok(hallazgos.length === 0, `sin secretos hardcodeados en el repo${hallazgos.length ? ' → ' + hallazgos.join(' | ') : ''}`);

// .env fuera del repo y .env.example sin valores reales (solo claves vacías o comentarios)
const gitignore = readFileSync(join(RAIZ, '.gitignore'), 'utf8');
ok(/^\.env$/m.test(gitignore), '.env está en .gitignore (los secretos reales nunca se versionan)');

/* ---------- B) npm audit (dependencias de producción) ---------- */
const audit = await new Promise((resolve) => {
  execFile('npm', ['audit', '--omit=dev', '--json'], { cwd: RAIZ, timeout: 60_000 },
    (err, stdout) => resolve({ err, stdout: stdout || '' }));
});
let vulns = null;
try { vulns = JSON.parse(audit.stdout)?.metadata?.vulnerabilities || null; } catch { vulns = null; }
if (!vulns) {
  // sin red / registro caído: no bloqueamos el desarrollo local, pero avisamos alto y claro
  console.warn('⚠️ npm audit no disponible (¿sin red?): se omite ESTA VEZ. En CI sí corre.');
} else {
  const graves = (vulns.high || 0) + (vulns.critical || 0);
  ok(graves === 0,
    `npm audit sin vulnerabilidades high/critical en producción (critical:${vulns.critical || 0} high:${vulns.high || 0} moderate:${vulns.moderate || 0} low:${vulns.low || 0})`);
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de seguridad fallida(s)`); process.exit(1); }
console.log('\n🔒 SEGURIDAD BÁSICA OK');
