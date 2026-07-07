// Prueba de humo: arranca la API con una BD temporal y ejerce todos los flujos.
import { openDb, migrate } from '../src/db.js';
import { createApp } from '../src/server.js';
import { idsMisionesDelDia, fechaUTC, asegurarMisionesActualizadas, misionesActivas } from '../src/lib/missions.js';

const db = migrate(openDb(':memory:'));
// Mailer capturador: el transporte de email es inyectable (src/lib/mailer.js); aquí guardamos el
// último email "enviado" para poder leer el código de recuperación en las pruebas.
const emails = [];
const mailerCaptura = { async enviar(m) { emails.push(m); } };
// eventosFile inexistente: el smoke debe ser DETERMINISTA aunque el dueño edite el
// config/eventos.json real (un evento mult_ingresos activo cambiaría las cotas de /save).
// Los live-ops tienen su propia suite con archivos temporales: test/eventos.mjs.
const server = createApp(db, { mailer: mailerCaptura, config: { eventosFile: './config/__sin-eventos-en-tests__.json' } }).listen(0);
const base = `http://localhost:${server.address().port}/api`;

const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

// Simula que ha pasado tiempo real desde el último guardado (como jugar un rato sin sincronizar).
const backdatar = (playerId, segundos) =>
  db.prepare('UPDATE players SET updated_at=? WHERE id=?').run(Date.now() - segundos * 1000, playerId);

// Estado con el bar 0 (tier 1) con niveles [grifo,tabaco,delivery,camarero,coctelero,tragaperras,auto].
const estadoConBar0 = (niveles) => ({ dinero: 10, bares: [{ ab: true, tema: 0, nombre: 'Bar Paco', n: niveles }] });

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✅' : '❌'} ${msg}`); if (!cond) fallos++; };

try {
  ok((await call('GET', '/health')).data.ok === true, 'health responde');

  // Config remota: pública, con flags + balance, y con defectos sanos aunque falte el archivo
  // (los defectos ante archivo ausente/roto los garantiza remoteConfig.js con su try/catch).
  const cfg = await call('GET', '/config');
  ok(cfg.status === 200 && cfg.data.flags && typeof cfg.data.flags.anunciosActivos === 'boolean',
    'config remota: responde con flags');
  ok(cfg.data.balance && cfg.data.balance.boostMult === 2 && cfg.data.balance.topeOfflineHoras === 10,
    'config remota: balance con los valores de fábrica');

  // Registro (con y sin consentimiento) + validaciones
  const A = await call('POST', '/register', { body: { email: 'ana@bar.es', password: 'panecillo1', name: 'Ana', country: 'ES', adsConsent: true } });
  ok(A.status === 201 && A.data.token, 'registro Ana (consiente publicidad)');
  const B = await call('POST', '/register', { body: { email: 'ben@bar.es', password: 'cerveza2024', name: 'Ben', country: 'ES', adsConsent: false } });
  ok(B.status === 201, 'registro Ben (sin publicidad)');
  const C = await call('POST', '/register', { body: { email: 'cid@bar.pt', password: 'tapasyvino', name: 'Cid', country: 'PT', adsConsent: false } });
  ok(C.status === 201, 'registro Cid (Portugal)');
  ok((await call('POST', '/register', { body: { email: 'no-email', password: 'panecillo1' } })).status === 400, 'rechaza email inválido');
  ok((await call('POST', '/register', { body: { email: 'ana@bar.es', password: 'panecillo1' } })).status === 409, 'rechaza email duplicado');
  ok((await call('POST', '/register', { body: { email: 'sinpass@bar.es', password: 'corta' } })).status === 400, 'rechaza contraseña corta');
  ok((await call('POST', '/register', { body: { email: 'sinpass@bar.es' } })).status === 400, 'rechaza registro sin contraseña');

  const tA = A.data.token, tB = B.data.token, tC = C.data.token;

  // Login: correcto, contraseña incorrecta, y recuperar partida desde "otro dispositivo"
  const loginOk = await call('POST', '/login', { body: { email: 'ana@bar.es', password: 'panecillo1' } });
  ok(loginOk.status === 200 && loginOk.data.token && loginOk.data.token !== tA, 'login correcto (token nuevo, distinto del de registro)');
  ok((await call('POST', '/login', { body: { email: 'ana@bar.es', password: 'contraseña-mala' } })).status === 401, 'login rechaza contraseña incorrecta');
  ok((await call('POST', '/login', { body: { email: 'no-existe@bar.es', password: 'panecillo1' } })).status === 401, 'login rechaza email inexistente');

  // Guardado + anti-abuso económico (economySim.js): cada jugador "lleva 2h sin sincronizar"
  // (backdatar) y su `state` trae mejoras reales de sobra para justificar lo que reclama.
  backdatar(A.data.playerId, 7200);
  const saveA = await call('PUT', '/save', { token: tA, body: { state: estadoConBar0([2, 30, 20, 10, 0, 0, 0]), totalGanado: 500000 } });
  ok(saveA.data.ok && saveA.data.totalGanado === 500000 && saveA.data.flag === null,
    'Ana guarda 500k (justificado por sus mejoras: no se recorta)');

  backdatar(B.data.playerId, 7200);
  const saveB = await call('PUT', '/save', { token: tB, body: { state: estadoConBar0([1, 15, 10, 5, 0, 0, 0]), totalGanado: 300000 } });
  ok(saveB.data.ok && saveB.data.totalGanado === 300000 && saveB.data.flag === null, 'Ben guarda 300k');

  backdatar(C.data.playerId, 7200);
  const saveC = await call('PUT', '/save', { token: tC, body: { state: estadoConBar0([1, 10, 5, 0, 0, 0, 0]), totalGanado: 120000 } });
  ok(saveC.data.ok && saveC.data.totalGanado === 120000 && saveC.data.flag === null, 'Cid guarda 120k');

  const baja = await call('PUT', '/save', { token: tA, body: { state: estadoConBar0([2, 30, 20, 10, 0, 0, 0]), totalGanado: 1 } });
  ok(baja.data.totalGanado === 500000 && baja.data.flag === 'no_decrece', 'el total ganado no puede bajar');
  const load = await call('GET', '/save', { token: tA });
  ok(load.data.state.dinero === 10, 'carga la partida de Ana');

  // Ingresos imposibles: cuenta recién creada (sin backdatar, sin ninguna mejora en `state`)
  // que reclama de golpe mil millones. Sin bares ni mejoras el ingreso plausible es 0 €/s,
  // así que debe recortarse exactamente a lo que ya tenía (0), no a lo reclamado.
  const D = await call('POST', '/register', { body: { email: 'deco@bar.fr', password: 'tramposillo', name: 'Deco', country: 'FR' } });
  const saveTrampa = await call('PUT', '/save', { token: D.data.token, body: { state: {}, totalGanado: 999_999_999 } });
  ok(saveTrampa.data.flag === 'recortado_por_economia' && saveTrampa.data.totalGanado === 0,
    'recorta un guardado con ingresos imposibles (mil millones sin ninguna mejora que lo justifique)');

  // Margen del PRIMER guardado: cuenta recién registrada (sin backdatar) que llega con un
  // "state" ya avanzado, como si hubiera jugado un buen rato en local antes de registrarse.
  // El primer guardado debe pasar sin recorte (usa el margen fijo, no el segundo transcurrido).
  // (5.000€ es imposible en el segundo transcurrido desde el registro sin margen —el techo sería
  // ~70€ para este `state`—, pero queda muy por debajo del 1º puesto de Ana, así que no descoloca el ranking.)
  const E = await call('POST', '/register', { body: { email: 'elx@bar.de', password: 'jugueenlocal1', name: 'Elx', country: 'DE' } });
  const estadoElx = estadoConBar0([1, 5, 5, 0, 0, 0, 0]);
  const savePrimero = await call('PUT', '/save', { token: E.data.token, body: { state: estadoElx, totalGanado: 5_000 } });
  ok(savePrimero.data.flag === null && savePrimero.data.totalGanado === 5_000,
    'primer guardado con margen: no se recorta aunque el registro fue "hace 1 segundo"');
  // El SEGUNDO guardado ya no tiene margen: el mismo salto ahora sí se recorta.
  const saveSegundo = await call('PUT', '/save', { token: E.data.token, body: { state: estadoElx, totalGanado: 50_000 } });
  ok(saveSegundo.data.flag === 'recortado_por_economia' && saveSegundo.data.totalGanado > 5_000 && saveSegundo.data.totalGanado < 5_200,
    'el margen del primer guardado no se repite: el segundo salto grande sí se recorta');

  // ---- AUTORIDAD ECONÓMICA off/shadow/enforce (ARQUITECTURA-BACKEND.md §3) ----
  // Escenario que la cota legacy NO pilla: un mes sin abrir el juego y el cliente reclama el
  // ingreso pasivo del mes ENTERO (la legacy asume ingreso continuo, así que lo permite; el
  // juego real solo habría dado el tope offline de 10 h + una sesión).
  const V = await call('POST', '/register', { body: { email: 'vera@bar.fr', password: 'autoridad1', name: 'Vera', country: 'FR' } });
  const estadoVera = estadoConBar0([0, 10, 0, 0, 0, 0, 0]); // Estanco nv.10, tier 1 → 10 €/s pasivos
  await call('PUT', '/save', { token: V.data.token, body: { state: estadoVera, totalGanado: 1000 } }); // 1º guardado (gracia, no se juzga)
  const discrepanciasVera = () => db.prepare('SELECT * FROM discrepancias WHERE player_id=? ORDER BY id').all(V.data.playerId);
  ok(discrepanciasVera().length === 0, 'autoridad: el primer guardado (gracia) no genera discrepancia');

  const MES = 30 * 24 * 3600, RECLAMO_MES = 10 * MES; // todo el mes de pasivo, sin boost
  backdatar(V.data.playerId, MES);
  const saveShadow = await call('PUT', '/save', { token: V.data.token, body: { state: estadoVera, totalGanado: 1000 + RECLAMO_MES } });
  ok(saveShadow.data.totalGanado === 1000 + RECLAMO_MES && saveShadow.data.flag === null,
    'modo SHADOW (defecto): NO recorta ni marca nada — el jugador no nota ningún cambio');
  ok(discrepanciasVera().length === 1 && discrepanciasVera()[0].modo === 'shadow' && discrepanciasVera()[0].aplicado === 0,
    'modo SHADOW: la discrepancia queda registrada (sin aplicar) para que el dueño la revise');
  ok(discrepanciasVera()[0].ratio > 5,
    'modo SHADOW: el ratio registrado refleja el tamaño del exceso (reclama >5× lo plausible)');

  process.env.AUTORIDAD_ECONOMIA = 'off';
  backdatar(V.data.playerId, MES);
  const saveOff = await call('PUT', '/save', { token: V.data.token, body: { state: estadoVera, totalGanado: 1000 + 2 * RECLAMO_MES } });
  ok(saveOff.data.ok && discrepanciasVera().length === 1,
    'modo OFF (rollback): el recálculo refinado ni se ejecuta — no se registra discrepancia nueva');

  process.env.AUTORIDAD_ECONOMIA = 'enforce';
  backdatar(V.data.playerId, MES);
  const antesEnforce = saveOff.data.totalGanado;
  const saveEnforce = await call('PUT', '/save', { token: V.data.token, body: { state: estadoVera, totalGanado: antesEnforce + RECLAMO_MES } });
  ok(saveEnforce.data.flag === 'recortado_por_autoridad' && saveEnforce.data.totalGanado < antesEnforce + RECLAMO_MES,
    'modo ENFORCE: el cálculo del servidor manda — recorta el reclamo imposible');
  ok(saveEnforce.data.totalGanado >= antesEnforce + 2_400_000 && saveEnforce.data.totalGanado <= antesEnforce + 2_500_000,
    'modo ENFORCE: el recorte deja exactamente lo plausible (8h activas ×1.5 de horas punta + 10h offline; a mano: 2.448.000)');
  const ultimaDisc = discrepanciasVera().at(-1);
  ok(ultimaDisc.modo === 'enforce' && ultimaDisc.aplicado === 1,
    'modo ENFORCE: la discrepancia queda registrada como APLICADA');
  delete process.env.AUTORIDAD_ECONOMIA; // volver al defecto (shadow) para el resto de pruebas

  // Guardado legítimo bajo shadow: 2 h jugando de verdad → ni discrepancia ni recorte.
  const nDiscAntes = discrepanciasVera().length;
  backdatar(V.data.playerId, 7200);
  const saveLegit = await call('PUT', '/save', { token: V.data.token,
    body: { state: estadoVera, totalGanado: saveEnforce.data.totalGanado + 7200 * 10 } });
  ok(saveLegit.data.flag === null && discrepanciasVera().length === nDiscAntes,
    'autoridad: un guardado legítimo (2h de pasivo real) no genera discrepancia ni recorte');
  // Vera acumuló totales enormes para estas pruebas: se borra (RGPD) para no descolocar el
  // ranking de las pruebas siguientes. Sus discrepancias registradas sobreviven (auditoría).
  await call('DELETE', '/account', { token: V.data.token });
  ok(discrepanciasVera().length === nDiscAntes,
    'las discrepancias registradas sobreviven al borrado de la cuenta (auditoría)');

  // Multi-dispositivo: el token de /login (loginOk) es "otro dispositivo" con el mismo email;
  // debe ver la misma partida que Ana guardó con su token de registro (tA).
  const loadOtroDispositivo = await call('GET', '/save', { token: loginOk.data.token });
  ok(loadOtroDispositivo.data.state.dinero === 10, 'recupera la partida de Ana desde "otro dispositivo" (nuevo token, mismo email)');
  ok((await call('GET', '/me', { token: tA })).status === 200, 'el token original de Ana sigue siendo válido (varios dispositivos a la vez)');

  // Tutorial de onboarding: el flag de completado/saltado es JSON normal dentro de `state`
  // (no hay endpoint ni columna nueva), así que ya viaja con el guardado normal. Se comprueba
  // que sobrevive a guardar/cargar y que se ve igual desde "otro dispositivo".
  const estadoConTutorial = { ...estadoConBar0([2, 30, 20, 10, 0, 0, 0]), tutorialHecho: true };
  const saveTutorial = await call('PUT', '/save', { token: tA, body: { state: estadoConTutorial, totalGanado: 500000 } });
  ok(saveTutorial.data.ok, 'Ana guarda su partida con tutorialHecho:true en el state');
  const loadTutorial = await call('GET', '/save', { token: tA });
  ok(loadTutorial.data.state.tutorialHecho === true, 'el flag de tutorial persiste tras guardar/cargar');
  const loadTutorialOtroDispositivo = await call('GET', '/save', { token: loginOk.data.token });
  ok(loadTutorialOtroDispositivo.data.state.tutorialHecho === true,
    'el flag de tutorial se ve también desde "otro dispositivo" (no vuelve a pedir el tutorial)');

  // Guardado robusto multi-dispositivo / mala conexión (src/lib/mergeEstado.js): dos "dispositivos"
  // de la misma cuenta guardan progreso divergente; ninguno debe borrar lo del otro al fusionar.
  const U = await call('POST', '/register', { body: { email: 'uma@bar.it', password: 'dosmoviles1', name: 'Uma', country: 'IT' } });
  ok(U.status === 201, 'registro Uma (para probar la fusión multi-dispositivo)');
  const tMovil = U.data.token;
  const loginPC = await call('POST', '/login', { body: { email: 'uma@bar.it', password: 'dosmoviles1' } });
  const tPC = loginPC.data.token;
  ok(tPC && tPC !== tMovil, 'Uma inicia sesión también en el "PC" (token distinto, misma cuenta)');

  // Móvil: sube el Grifo, dinero/gemas propios, nombra el bar, y NO ha hecho el tutorial todavía.
  // Además trae un mapa personalizado de la ciudad (marcador mínimo: el backend no lo interpreta).
  backdatar(U.data.playerId, 7200);
  const mapaMovil = { v: 1, marca: 'mapa-del-movil' };
  const estadoMovil = { dinero: 100, gemas: 20, ts: 1000, mapa: mapaMovil,
    bares: [{ ab: true, n: [1, 10, 0, 0, 0, 0, 0], nom: 'Bar del Móvil', tema: 0 }], tutorialHecho: false };
  const saveMovil = await call('PUT', '/save', { token: tMovil, body: { state: estadoMovil, totalGanado: 1000 } });
  ok(saveMovil.data.ok && saveMovil.data.totalGanado === 1000, 'el móvil guarda su progreso (sin conexión hasta ahora)');

  // PC: cargó un estado más antiguo, pero sube el Delivery, tiene más gemas, renombra el bar
  // distinto, y SÍ hizo el tutorial. Guarda más tarde (ts mayor) con buena conexión.
  backdatar(U.data.playerId, 7200);
  const estadoPC = { dinero: 50, gemas: 80, ts: 2000,
    bares: [{ ab: true, n: [0, 3, 20, 0, 0, 0, 0], nom: 'Bar del PC', tema: 1 }], tutorialHecho: true };
  const savePC = await call('PUT', '/save', { token: tPC, body: { state: estadoPC, totalGanado: 1500 } });
  const bFusion = savePC.data.state.bares[0];
  ok(savePC.data.state.dinero === 100, 'fusión: dinero = máximo de los dos (100 del móvil, no se pierde)');
  ok(savePC.data.state.gemas === 80, 'fusión: gemas = máximo de los dos (80 del PC)');
  ok(bFusion.n[0] === 1 && bFusion.n[1] === 10 && bFusion.n[2] === 20,
    'fusión: niveles de mejora = máximo por casilla (Grifo del móvil + Delivery del PC, ninguno se pierde)');
  ok(savePC.data.state.tutorialHecho === true, 'fusión: tutorialHecho = OR (true en cuanto uno de los dos lo tenga)');
  ok(bFusion.nom === 'Bar del PC' && bFusion.tema === 1,
    'fusión: nombre/tema del bar (preferencia, no progreso) los decide el guardado más reciente (ts mayor)');
  ok(savePC.data.state.mapa && savePC.data.state.mapa.marca === 'mapa-del-movil',
    'fusión: el mapa de ciudad se CONSERVA aunque el guardado más reciente (PC) no traiga mapa');

  // El móvil reconecta y reenvía su guardado ANTIGUO (mismo ts de antes, ya desfasado). No debe
  // borrar nada de lo que aportó el PC mientras tanto — la fusión es segura de reintentar.
  backdatar(U.data.playerId, 7200);
  const saveMovilReconecta = await call('PUT', '/save', { token: tMovil, body: { state: estadoMovil, totalGanado: 1200 } });
  const bReconecta = saveMovilReconecta.data.state.bares[0];
  ok(saveMovilReconecta.data.state.gemas === 80, 'reconectar con datos viejos no borra las gemas que aportó el PC');
  ok(bReconecta.n[2] === 20, 'reconectar con datos viejos no borra el nivel de Delivery que aportó el PC');
  ok(saveMovilReconecta.data.state.tutorialHecho === true, 'reconectar con datos viejos no "deshace" el tutorial ya completado');
  ok(bReconecta.nom === 'Bar del PC', 'reconectar con datos viejos no pisa el nombre más reciente puesto desde el PC');
  ok(saveMovilReconecta.data.totalGanado === 1500, 'totalGanado sigue su propia regla de siempre (nunca baja) durante la fusión');

  // Mapa como PREFERENCIA por ts (nunca mezcla): un guardado MÁS RECIENTE con otro mapa gana entero.
  backdatar(U.data.playerId, 7200);
  const savePCMapa = await call('PUT', '/save', { token: tPC,
    body: { state: { ...estadoPC, ts: 3000, mapa: { v: 1, marca: 'mapa-del-pc' } }, totalGanado: 1500 } });
  ok(savePCMapa.data.state.mapa.marca === 'mapa-del-pc',
    'fusión: un mapa más reciente (ts mayor) sustituye ENTERO al anterior (preferencia, no mezcla)');
  backdatar(U.data.playerId, 7200);
  const saveMovilViejoMapa = await call('PUT', '/save', { token: tMovil,
    body: { state: estadoMovil, totalGanado: 1200 } }); // ts 1000, mapa viejo
  ok(saveMovilViejoMapa.data.state.mapa.marca === 'mapa-del-pc',
    'fusión: reenviar un guardado viejo con mapa antiguo NO pisa el mapa más reciente');

  // Y lo mismo se ve al cargar desde cualquiera de los dos dispositivos (ANTES del reset de
  // contraseña de abajo, que revoca los tokens de Uma a propósito).
  const loadFinalMovil = await call('GET', '/save', { token: tMovil });
  ok(loadFinalMovil.data.state.gemas === 80 && loadFinalMovil.data.state.bares[0].n[2] === 20,
    'el estado fusionado final se ve igual de completo desde el móvil');

  // ---- Recuperación de contraseña (token de un solo uso + caducidad + revocación de sesiones) ----
  const rOlvidada = await call('POST', '/password/olvidada', { body: { email: 'uma@bar.it' } });
  ok(rOlvidada.status === 200 && emails.length === 1 && emails[0].para === 'uma@bar.it',
    'password olvidada: genera el email de recuperación (transporte inyectado, nada se envía de verdad)');
  const rFantasma = await call('POST', '/password/olvidada', { body: { email: 'noexiste@bar.xx' } });
  ok(rFantasma.status === 200 && emails.length === 1,
    'password olvidada: responde 200 también para emails NO registrados (no revela quién existe) y no manda nada');
  const codigo = emails[0].texto.match(/[0-9a-f]{64}/)[0];
  ok((await call('POST', '/password/restablecer', { body: { token: codigo, password: 'corta' } })).status === 400,
    'restablecer: rechaza una contraseña nueva inválida sin quemar el código');
  ok((await call('POST', '/password/restablecer', { body: { token: 'f'.repeat(64), password: 'nuevaclave99' } })).status === 400,
    'restablecer: rechaza un código inexistente');
  const rCambio = await call('POST', '/password/restablecer', { body: { token: codigo, password: 'nuevaclave99' } });
  ok(rCambio.status === 200, 'restablecer: cambia la contraseña con el código correcto');
  ok((await call('POST', '/password/restablecer', { body: { token: codigo, password: 'otramas1234' } })).status === 400,
    'restablecer: el código es de UN SOLO USO (el segundo canje falla)');
  ok((await call('POST', '/login', { body: { email: 'uma@bar.it', password: 'dosmoviles1' } })).status === 401,
    'la contraseña antigua deja de valer');
  const loginNuevo = await call('POST', '/login', { body: { email: 'uma@bar.it', password: 'nuevaclave99' } });
  ok(loginNuevo.status === 200, 'la contraseña nueva funciona');
  ok((await call('GET', '/me', { token: tMovil })).status === 401,
    'restablecer REVOCA las sesiones antiguas (el token del móvil ya no vale: sesión robada = fuera)');
  ok((await call('GET', '/me', { token: loginNuevo.data.token })).status === 200,
    'la sesión nueva tras el cambio de contraseña funciona con la misma partida');
  // Código caducado: se fabrica uno y se retrasa su expiración por debajo de ahora.
  await call('POST', '/password/olvidada', { body: { email: 'uma@bar.it' } });
  const codigoCaducado = emails.at(-1).texto.match(/[0-9a-f]{64}/)[0];
  db.prepare('UPDATE password_resets SET expira=? WHERE player_id=?').run(Date.now() - 1000, U.data.playerId);
  ok((await call('POST', '/password/restablecer', { body: { token: codigoCaducado, password: 'dagarratela1' } })).status === 400,
    'restablecer: un código caducado (30 min) no vale');

  // ---- Rate limit de endpoints sensibles: app aparte con límite minúsculo (3/ventana) ----
  const dbRL = migrate(openDb(':memory:'));
  const serverRL = createApp(dbRL, { mailer: mailerCaptura, config: { rateAuthMax: 3 } }).listen(0);
  const baseRL = `http://localhost:${serverRL.address().port}/api`;
  let ultimo429 = 0;
  for (let i = 0; i < 5; i++) {
    const rr = await fetch(baseRL + '/login', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'x@y.zz', password: 'loquesea123' }) });
    ultimo429 = rr.status;
  }
  ok(ultimo429 === 429, 'rate limit de auth: martillear /login acaba en 429 (fuerza bruta frenada)');
  serverRL.close();

  // ---- Concurrencia: dos dispositivos guardan A LA VEZ (Promise.all) ----
  // El ciclo leer-fusionar-escribir de /save va en transacción (BEGIN IMMEDIATE) y la fusión es
  // por máximo/unión: pase lo que pase con el orden, no puede perderse ni duplicarse progreso.
  const W = await call('POST', '/register', { body: { email: 'wil@bar.pt', password: 'concurrente1', name: 'Wil', country: 'PT' } });
  const tW2 = (await call('POST', '/login', { body: { email: 'wil@bar.pt', password: 'concurrente1' } })).data.token;
  await call('PUT', '/save', { token: W.data.token, body: { state: { gemas: 5, ts: 1, bares: [{ ab: true, n: [1, 0, 0, 0, 0, 0, 0] }] }, totalGanado: 100 } });
  backdatar(W.data.playerId, 3600);
  const estadoDispA = { gemas: 30, ts: 100, bares: [{ ab: true, n: [5, 0, 0, 0, 0, 0, 0], nom: 'Bar de A' }] };
  const estadoDispB = { gemas: 40, ts: 200, bares: [{ ab: true, n: [1, 0, 7, 0, 0, 0, 0], nom: 'Bar de B' }] };
  const [simA, simB] = await Promise.all([
    call('PUT', '/save', { token: W.data.token, body: { state: estadoDispA, totalGanado: 150 } }),
    call('PUT', '/save', { token: tW2, body: { state: estadoDispB, totalGanado: 160 } }),
  ]);
  ok(simA.status === 200 && simB.status === 200, 'concurrencia: los dos guardados simultáneos responden 200');
  const trasSim = (await call('GET', '/save', { token: W.data.token })).data;
  ok(trasSim.state.gemas === 40 && trasSim.state.bares[0].n[0] === 5 && trasSim.state.bares[0].n[2] === 7,
    'concurrencia: no se pierde nada — el estado final tiene el máximo/unión de AMBOS dispositivos');
  ok(trasSim.state.bares[0].nom === 'Bar de B' && trasSim.totalGanado === 160,
    'concurrencia: preferencia por ts más reciente y totalGanado = el mayor legítimo, sin duplicar');
  // Anti-replay: reenviar el MISMO guardado dos veces a la vez no duplica nada (fusión idempotente).
  backdatar(W.data.playerId, 3600);
  await Promise.all([
    call('PUT', '/save', { token: W.data.token, body: { state: estadoDispB, totalGanado: 160 } }),
    call('PUT', '/save', { token: W.data.token, body: { state: estadoDispB, totalGanado: 160 } }),
  ]);
  const trasReplay = (await call('GET', '/save', { token: W.data.token })).data;
  ok(trasReplay.state.gemas === 40 && trasReplay.totalGanado === 160 && trasReplay.state.bares[0].n[0] === 5,
    'anti-replay: reenviar el mismo guardado (incluso en paralelo) no cambia NADA — fusión idempotente');

  // Ranking
  const wr = await call('GET', '/leaderboard?scope=world&limit=10');
  ok(wr.data.tabla[0].name === 'Ana' && wr.data.tabla[0].rank === 1, 'ranking mundial: Ana 1ª');
  const cr = await call('GET', '/leaderboard?scope=country&country=ES');
  ok(cr.data.tabla.length === 2, 'ranking España: 2 jugadores (no cuenta a Cid/PT)');
  const me = await call('GET', '/leaderboard/me', { token: tB });
  ok(me.data.world.rank === 2 && me.data.country.rank === 2, 'posición de Ben: 2º mundial y en ES');

  // Consentimiento RGPD: retirar
  ok((await call('PATCH', '/consent', { token: tA, body: { adsConsent: false } })).data.adsConsent === false, 'Ana retira consentimiento');
  ok((await call('GET', '/me', { token: tA })).data.adsConsent === false, 'consentimiento retirado persiste');

  // Clanes
  const clan = await call('POST', '/clans', { token: tA, body: { name: 'Grupo Sol', tag: 'SOL' } });
  ok(clan.status === 201, 'Ana crea clan Grupo Sol');
  ok((await call('POST', `/clans/${clan.data.clanId}/join`, { token: tB })).data.ok, 'Ben se une al clan');
  const cd = await call('GET', `/clans/${clan.data.clanId}`);
  ok(cd.data.miembros.length === 2 && cd.data.total === 800000, 'clan: 2 miembros, total 800k');
  ok((await call('GET', '/clans-leaderboard')).data.tabla[0].name === 'Grupo Sol', 'ranking de clanes');

  // Misiones diarias/semanales (src/lib/missions.js + POST /missions/claim)
  const hoyMisiones = fechaUTC();
  const rot1 = idsMisionesDelDia(hoyMisiones), rot2 = idsMisionesDelDia(hoyMisiones);
  ok(JSON.stringify(rot1) === JSON.stringify(rot2), 'misiones: la rotación diaria es determinista (misma fecha = mismas misiones)');
  const idServirHoy = rot1.ids[0]; // 1er slot de la rotación: siempre del grupo "servir" (1, 2 o 3)

  const estadoBaseMision = () => ({ dinero: 10, bares: [{ ab: true, n: [0, 0, 0, 0, 0, 0, 0] }] });
  const completarMisionServir = (estado) => {
    if (idServirHoy === 1) estado.misiones.progresoDiario.clicsGrifo = 999999;
    else if (idServirHoy === 2) estado.misiones.progresoDiario.gananciaPorBar = { 0: 999999 };
    else estado.misiones.progresoDiario.baresServidos = [0, 1, 2];
  };

  const estadoProgreso = estadoBaseMision();
  asegurarMisionesActualizadas(estadoProgreso);
  const progresoAntes = misionesActivas(estadoProgreso).diarias.find((m) => m.id === idServirHoy).progreso;
  completarMisionServir(estadoProgreso);
  const progresoDespues = misionesActivas(estadoProgreso).diarias.find((m) => m.id === idServirHoy).progreso;
  ok(progresoDespues > progresoAntes, 'misiones: el progreso sube con la acción correspondiente (servir/comprar/etc.)');

  const M = await call('POST', '/register', { body: { email: 'mia@bar.de', password: 'misionsegura1', name: 'Mia', country: 'DE' } });
  ok(M.status === 201, 'registro Mia (para probar misiones)');
  const tM = M.data.token;

  const sinCompletar = await call('POST', '/missions/claim', { token: tM, body: { state: estadoBaseMision(), id: idServirHoy, periodo: 'diaria' } });
  ok(sinCompletar.status === 400 && sinCompletar.data.error === 'no_completada', 'misiones: no se puede reclamar sin completar el objetivo');

  const estadoParaReclamar = estadoBaseMision();
  asegurarMisionesActualizadas(estadoParaReclamar);
  completarMisionServir(estadoParaReclamar);
  const reclamo1 = await call('POST', '/missions/claim', { token: tM, body: { state: estadoParaReclamar, id: idServirHoy, periodo: 'diaria' } });
  ok(reclamo1.status === 200 && reclamo1.data.ok && reclamo1.data.recompensa && reclamo1.data.recompensa.cantidad > 0,
    'misiones: reclama la misión completada y recibe recompensa');

  const reclamo2 = await call('POST', '/missions/claim', { token: tM, body: { state: reclamo1.data.state, id: idServirHoy, periodo: 'diaria' } });
  ok(reclamo2.status === 409 && reclamo2.data.error === 'ya_reclamada', 'misiones: reclamar la misma misión dos veces no la vuelve a dar');
  const meTrasReclamo = await call('GET', '/me', { token: tM });
  ok(meTrasReclamo.data.totalGanado === reclamo1.data.totalGanado, 'misiones: el segundo intento de reclamo no duplica la recompensa');

  // Exportar + borrar (RGPD)
  ok((await call('GET', '/account/export', { token: tC })).data.cuenta.email === 'cid@bar.pt', 'Cid exporta sus datos');
  ok((await call('DELETE', '/account', { token: tC })).data.borrado, 'Cid borra su cuenta');
  ok((await call('GET', '/me', { token: tC })).status === 401, 'cuenta borrada: token ya no vale');

  console.log(fallos === 0 ? '\n🎉 TODAS LAS PRUEBAS OK' : `\n💥 ${fallos} prueba(s) fallaron`);
} catch (e) {
  console.error('Error en la prueba:', e); fallos++;
} finally {
  server.close();
  process.exit(fallos === 0 ? 0 : 1);
}
