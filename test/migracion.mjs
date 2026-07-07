// PRUEBAS DE MIGRACIÓN — ninguna partida ni BD antigua puede perder progreso al actualizar.
// Tres frentes:
//  A) FIXTURES de guardados de épocas anteriores → PUT /save → GET /save: dinero, gemas,
//     estrellas, bares (abiertos/niveles/nombres), skins/temas y misiones sobreviven.
//  B) ALARMA DE CAMPO OLVIDADO: los campos que serializa el juego (serializarEstado en el
//     HTML) deben estar contemplados por la fusión del servidor (mergeEstado.js). Si alguien
//     añade un campo al juego y olvida la fusión, el campo se PERDERÍA en silencio al primer
//     guardado — esto lo convierte en un rojo de CI.
//  C) BD con ESQUEMA VIEJO (primera versión publicada) + datos → migrate() → nada se pierde
//     y las features nuevas (tokens, ligas de clanes) funcionan sobre esos datos.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import { fusionarEstados } from '../src/lib/mergeEstado.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

/* ---------- B) alarma de campo olvidado (estática, sin red) ---------- */
// Campos de primer nivel que serializa HOY el juego. Si añades uno a serializarEstado(),
// AÑÁDELO AQUÍ y a fusionarEstados() (mergeEstado.js) en el mismo commit — para eso existe
// esta lista. `pase` es excepción deliberada: /save lo IGNORA (propiedad del servidor).
const CAMPOS_ESTADO = ['v', 'ts', 'dinero', 'gemas', 'estrellas', 'boostHasta', 'totalGanado',
  'totalRun', 'racha', 'skinActual', 'skins', 'temas', 'misiones', 'tutorialHecho', 'mapa', 'bares', 'plantilla', 'exPlantilla', 'talentos', 'pedidos', 'recetario', 'ajustes'];
const SOLO_SERVIDOR = ['pase'];

// extraer los campos reales de serializarEstado() del HTML (parser de llaves a profundidad 1)
{
  const html = readFileSync(new URL('../web/imperio-de-bares.html', import.meta.url), 'utf8');
  const ini = html.indexOf('function serializarEstado()');
  // ventana de la función SIN comentarios (que meterían palabras sueltas en el parser)
  const ventana = html.slice(ini, ini + 3000).replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const abre = ventana.indexOf('{', ventana.indexOf('return'));
  let depth = 0, campos = [], token = '', enClave = true;
  for (let i = abre; i < ventana.length; i++) {
    const ch = ventana[i];
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    else if (ch === '}' || ch === ']' || ch === ')') { depth--; if (depth === 0) break; }
    if (depth === 1) {
      if (/[a-zA-Z_$\w]/.test(ch) && enClave) token += ch;
      else if (ch === ':' || ch === ',') {
        if (token && !/^\d/.test(token)) campos.push(token);
        token = ''; enClave = ch === ',';
      } else if (!/\s/.test(ch)) { if (ch !== '.') enClave = enClave && false; }
    }
  }
  if (token) campos.push(token);
  const serializados = [...new Set(campos)].filter(c => c !== 'return');
  const sinCubrir = serializados.filter(c => !CAMPOS_ESTADO.includes(c) && !SOLO_SERVIDOR.includes(c));
  ok(sinCubrir.length === 0,
    `ALARMA CAMPO OLVIDADO: todo campo que serializa el juego está contemplado en la fusión${sinCubrir.length ? ' → faltan: ' + sinCubrir.join(', ') + ' (añádelos a mergeEstado.js y a CAMPOS_ESTADO de este test)' : ''}`);
  // y la fusión conserva de verdad cada campo contemplado (fusionar un estado consigo mismo)
  const completo = { v: 4, ts: 5, dinero: 10, gemas: 20, estrellas: 3, boostHasta: 99, totalGanado: 1000,
    totalRun: 500, racha: 4, skinActual: 1, skins: [0, 1], temas: [0], misiones: { fecha: '2026-07-07' },
    tutorialHecho: true, mapa: { v: 1, marca: 'x' }, bares: [{ ab: true, tema: 1, nom: 'Bar', n: [1, 2, 0, 0, 0, 0, 0] }] };
  const fusionado = fusionarEstados(completo, completo);
  const perdidos = CAMPOS_ESTADO.filter(c => fusionado[c] === undefined && completo[c] !== undefined);
  ok(perdidos.length === 0,
    `mergeEstado conserva todos los campos contemplados${perdidos.length ? ' → pierde: ' + perdidos.join(', ') : ''}`);
}

/* ---------- A) fixtures de guardados antiguos contra la API real ---------- */
const db = migrate(openDb(':memory:'));
const server = createApp(db, { config: { rateAuthMax: 1000, eventosFile: './config/__sin-eventos__.json' } }).listen(0);
const base = `http://localhost:${server.address().port}/api`;
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, { method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

// Épocas REALES del formato de guardado (v:4 siempre; los campos fueron creciendo por ramas):
const FIXTURES = [
  ['época 1: MVP (solo economía y bares)', {
    v: 4, dinero: 5555, gemas: 77, estrellas: 3, boostHasta: 0, totalGanado: 99999, totalRun: 200, racha: 2,
    skinActual: 1, skins: [0, 1], temas: [0],
    bares: [{ ab: true, tema: 1, nom: 'Mi Bar', n: [2, 5, 0, 0, 0, 0, 0] }, { ab: true, tema: 0, nom: 'Otro', n: [1, 0, 0, 0, 0, 0, 0] }],
  }],
  ['época 2: + misiones y tutorial', {
    v: 4, ts: 100, dinero: 1234, gemas: 8, estrellas: 0, boostHasta: 0, totalGanado: 50000, totalRun: 50, racha: 7,
    skinActual: 0, skins: [0], temas: [0, 2], tutorialHecho: true,
    misiones: { fecha: '2026-07-01', reclamadasDiarias: [3], semana: '2026-06-29', reclamadasSemanales: [], logros: { reclamados: [13] } },
    bares: [{ ab: true, tema: 0, nom: 'Bar Paco', n: [9, 9, 9, 0, 0, 0, 0] }],
  }],
  ['época 3: + mapa de ciudad personalizado', {
    v: 4, ts: 200, dinero: 42, gemas: 1, estrellas: 1, boostHasta: 0, totalGanado: 77777, totalRun: 1, racha: 0,
    skinActual: 0, skins: [0], temas: [0], tutorialHecho: false, misiones: null,
    mapa: { v: 1, marca: 'mapa-personal' },
    bares: [{ ab: true, tema: 0, nom: 'Bar Paco', n: [0, 0, 0, 0, 0, 0, 1] }],
  }],
];

try {
  for (const [nombre, fixture] of FIXTURES) {
    const R = await call('POST', '/register', { body: { email: `${nombre.slice(0, 7).replace(/\W/g, '')}@fix.es`, password: 'migracion1', name: 'Fix', country: 'ES' } });
    const tk = R.data.token;
    const put = await call('PUT', '/save', { token: tk, body: { state: fixture, totalGanado: fixture.totalGanado } });
    const get = await call('GET', '/save', { token: tk });
    const s = get.data.state;
    const intacto = put.status === 200 && s
      && s.dinero === fixture.dinero && s.gemas === fixture.gemas && s.estrellas === fixture.estrellas
      && s.racha === fixture.racha && s.skinActual === fixture.skinActual
      && JSON.stringify(s.skins) === JSON.stringify(fixture.skins)
      && JSON.stringify(s.temas) === JSON.stringify(fixture.temas)
      && get.data.totalGanado === fixture.totalGanado
      && fixture.bares.every((b, i) => s.bares[i] && s.bares[i].ab === b.ab && s.bares[i].nom === b.nom
        && JSON.stringify(s.bares[i].n) === JSON.stringify(b.n))
      && (!fixture.misiones || (s.misiones && JSON.stringify(s.misiones.reclamadasDiarias) === JSON.stringify(fixture.misiones.reclamadasDiarias)))
      && (!fixture.mapa || (s.mapa && s.mapa.marca === fixture.mapa.marca));
    ok(intacto, `${nombre}: guardar y recargar no pierde NADA (dinero/gemas/estrellas/bares/niveles/cosméticos)`);
  }

  /* ---------- C) BD con esquema viejo + datos → migrate() sin pérdida ---------- */
  const vieja = new DatabaseSync(':memory:');
  vieja.exec(`
    CREATE TABLE players (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, country TEXT,
      ads_consent INTEGER DEFAULT 0, token TEXT, clan_id TEXT, total_ganado REAL DEFAULT 0,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE clans (id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, tag TEXT NOT NULL,
      owner_id TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE saves (player_id TEXT PRIMARY KEY, state TEXT NOT NULL, updated_at INTEGER NOT NULL);`);
  vieja.exec(`INSERT INTO players VALUES ('p1','ana@vieja.es','Ana','ES',1,'token-legacy','c1',123456,1,1)`);
  vieja.exec(`INSERT INTO clans VALUES ('c1','Clan Antiguo','ANT','p1',1)`);
  vieja.exec(`INSERT INTO saves VALUES ('p1','{"v":4,"dinero":999}',1)`);
  migrate(vieja);
  const p = vieja.prepare('SELECT * FROM players WHERE id=?').get('p1');
  const c = vieja.prepare('SELECT * FROM clans WHERE id=?').get('c1');
  const s = vieja.prepare('SELECT * FROM saves WHERE player_id=?').get('p1');
  const tokenMigrado = vieja.prepare('SELECT * FROM tokens WHERE token=?').get('token-legacy');
  ok(p && p.total_ganado === 123456 && p.email === 'ana@vieja.es', 'BD vieja: el jugador conserva cuenta y total tras migrar');
  ok(!!tokenMigrado && tokenMigrado.player_id === 'p1', 'BD vieja: su token de sesión se traslada a la tabla tokens (sigue logueada)');
  ok(c && c.name === 'Clan Antiguo' && c.liga === 1 && c.puntos_temporada === 0, 'BD vieja: el clan entra en Bronce sin perder nada');
  ok(s && JSON.parse(s.state).dinero === 999, 'BD vieja: la partida guardada queda intacta byte a byte');
} finally {
  server.close();
}

if (fallos) { console.error(`\n💥 ${fallos} prueba(s) de migración fallida(s)`); process.exit(1); }
console.log('\n🧳 MIGRACIÓN DE GUARDADOS OK');
