// Fusión de `state` para guardado robusto multi-dispositivo / mala conexión.
//
// Regla acordada: "fusionar por campo, nunca retroceder". Cada PUT /save fusiona el `state`
// entrante con el que ya hubiera guardado (no hace falta "detectar" un conflicto aparte: fusionar
// siempre es la propia solución, y converge sola sin importar en qué orden lleguen los guardados
// de cada dispositivo — importante para cuando un móvil offline reenvía guardados atrasados).
//
// Principio único: ningún campo de PROGRESO puede retroceder.
//   - Números que solo deberían crecer (dinero, gemas, estrellas, boostHasta, totalRun, racha,
//     niveles de mejora por bar) → máximo de los dos.
//   - Conjuntos (skins/temas poseídos, misiones reclamadas, logros) → unión.
//   - Booleanos de "ya pasó" (tutorialHecho, bar abierto) → OR.
//   - Contadores de progreso de misiones del día/semana → máximo, NO suma (sumar sería peligroso:
//     si un guardado se reintenta porque el cliente no vio la confirmación pero el servidor sí lo
//     había recibido, sumar contaría dos veces el mismo progreso; máximo es idempotente — reenviar
//     el mismo guardado veinte veces no cambia nada — y el coste de "perder" algo de progreso
//     residual es mínimo porque la recompensa de una misión es fija, da igual por cuánto te pases
//     del objetivo).
//
// Único caso sin regla de progreso posible: preferencias puras (nombre de un bar, tema/skin
// equipados) — ahí no hay forma correcta de fusionar dos elecciones humanas, así que se decide por
// cuál de los dos `state` es más reciente (campo `ts`, timestamp del cliente al guardar).
//
// Trade-off asumido (aceptado explícitamente): dinero/gemas se fusionan cada uno por su cuenta
// (máximo), igual que los niveles de mejora — así que el resultado fusionado puede ser algo más
// generoso que la suma real de lo gastado en cualquiera de los dos sitios por separado. Nunca
// castiga al jugador; encaja con el resto del anti-cheat, que ya es aproximado y no un libro de
// contabilidad exacto. La alternativa (descartar el `state` entero del lado "perdedor") es más
// simple pero puede tirar progreso real — justo lo que este cambio quiere evitar.

const numFinito0 = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);
const max = (a, b) => Math.max(numFinito0(a), numFinito0(b));
const unionArr = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];

function fusionarProgresoDiario(a, b) {
  a = a || {}; b = b || {};
  const gananciaPorBar = {};
  for (const k of new Set([...Object.keys(a.gananciaPorBar || {}), ...Object.keys(b.gananciaPorBar || {})])) {
    gananciaPorBar[k] = max(a.gananciaPorBar?.[k], b.gananciaPorBar?.[k]);
  }
  return {
    clicsGrifo: max(a.clicsGrifo, b.clicsGrifo),
    gananciaPorBar,
    baresServidos: unionArr(a.baresServidos, b.baresServidos),
    mejorasCompradas: max(a.mejorasCompradas, b.mejorasCompradas),
    gemasGanadas: max(a.gemasGanadas, b.gemasGanadas),
    fichajesHoy: max(a.fichajesHoy, b.fichajesHoy),
    pedidosHoy: max(a.pedidosHoy, b.pedidosHoy),
    recetasHoy: max(a.recetasHoy, b.recetasHoy),
    cosmeticoComprado: !!(a.cosmeticoComprado || b.cosmeticoComprado),
  };
}

// Misiones: si ambos lados están en el mismo día/semana, se fusionan los contadores; si no
// (uno de los dos ya pasó de día/semana), se descarta el más antiguo entero — no tiene sentido
// mezclar contadores de dos días distintos. Los logros (13/14) son de toda la vida: unión siempre.
function fusionarMisiones(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const out = {};
  if (a.fecha === b.fecha) {
    out.fecha = a.fecha;
    out.snapshotDiario = a.snapshotDiario ?? b.snapshotDiario;
    out.progresoDiario = fusionarProgresoDiario(a.progresoDiario, b.progresoDiario);
    out.reclamadasDiarias = unionArr(a.reclamadasDiarias, b.reclamadasDiarias);
  } else {
    const masReciente = (a.fecha || '') >= (b.fecha || '') ? a : b;
    out.fecha = masReciente.fecha;
    out.snapshotDiario = masReciente.snapshotDiario;
    out.progresoDiario = masReciente.progresoDiario;
    out.reclamadasDiarias = masReciente.reclamadasDiarias;
  }
  if (a.semana === b.semana) {
    out.semana = a.semana;
    out.snapshotSemanal = a.snapshotSemanal ?? b.snapshotSemanal;
    out.reclamadasSemanales = unionArr(a.reclamadasSemanales, b.reclamadasSemanales);
  } else {
    const masReciente = (a.semana || '') >= (b.semana || '') ? a : b;
    out.semana = masReciente.semana;
    out.snapshotSemanal = masReciente.snapshotSemanal;
    out.reclamadasSemanales = masReciente.reclamadasSemanales;
  }
  out.logros = { reclamados: unionArr(a.logros?.reclamados, b.logros?.reclamados) };
  return out;
}

// Bares: nivel máximo por casilla (fuente), abierto = OR. `nom`/`tema` son preferencia pura
// (no hay "más" correcto entre dos nombres), así que se deciden por `elegirPreferencia`.
function fusionarBares(a, b, elegirPreferencia) {
  const arrA = Array.isArray(a) ? a : [];
  const arrB = Array.isArray(b) ? b : [];
  const out = [];
  for (let i = 0; i < Math.max(arrA.length, arrB.length); i++) {
    const ba = arrA[i], bb = arrB[i];
    if (!ba && !bb) { out.push(ba || bb); continue; }
    const nA = Array.isArray(ba?.n) ? ba.n : [];
    const nB = Array.isArray(bb?.n) ? bb.n : [];
    const n = [];
    for (let j = 0; j < Math.max(nA.length, nB.length); j++) n.push(max(nA[j], nB[j]));
    out.push({
      ab: !!ba?.ab || !!bb?.ab,
      n,
      nom: elegirPreferencia(ba?.nom, bb?.nom),
      tema: elegirPreferencia(ba?.tema, bb?.tema) ?? 0,
    });
  }
  return out;
}

// Personal (ARQUITECTURA-PERSONAL.md §4): fichajes = UNIÓN por id (nunca se pierde un
// fichaje); despidos = unión de lápidas y la plantilla resta las lápidas (despedir en un
// dispositivo no "resucita" al reconectar otro); por empleado: fichadoEn = MÍNIMO (la
// antigüedad no se rejuvenece) y la asignación es preferencia por SU asignadoTs.
// NOTA: la EXISTENCIA legítima la garantiza /save ANTES de llegar aquí (sanearPlantilla:
// solo ids ya autorizados por los endpoints de fichaje); esto solo fusiona dos copias legales.
function fusionarPlantilla(a, b, exA, exB) {
  // Si NINGÚN lado conoce el sistema de personal (partida vieja en ambos), no materializar los
  // campos: su ausencia es la señal de "sin migrar" que dispara migrarPlantilla tras la fusión.
  if (a === undefined && b === undefined && exA === undefined && exB === undefined) return {};
  const lapidas = new Set(unionArr(exA, exB));
  const porId = new Map();
  for (const emp of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!emp || typeof emp.id !== 'string' || lapidas.has(emp.id)) continue;
    const previo = porId.get(emp.id);
    if (!previo) { porId.set(emp.id, { ...emp }); continue; }
    previo.fichadoEn = Math.min(numFinito0(previo.fichadoEn) || Infinity, numFinito0(emp.fichadoEn) || Infinity);
    if (numFinito0(emp.asignadoTs) >= numFinito0(previo.asignadoTs)) {
      previo.asignadoA = emp.asignadoA ?? null; previo.asignadoTs = numFinito0(emp.asignadoTs);
    }
  }
  return { plantilla: [...porId.values()], exPlantilla: [...lapidas] };
}


// Talentos (ARQUITECTURA-TALENTOS.md §4): `gen` sube en cada Reforma/respec — gana el gen MÁS
// ALTO entero (un respec no se "des-hace" al reconectar un dispositivo atrasado); a gen igual,
// UNIÓN de nodos (comprar en dos dispositivos suma, nunca duplica: es un Set). La validez
// (coste ≤ estrellas, orden lineal) la impone /save con sanearTalentos DESPUÉS de fusionar.
function fusionarTalentos(a, b) {
  if (a === undefined && b === undefined) return {};
  const genA = numFinito0(a?.gen), genB = numFinito0(b?.gen);
  if (genA !== genB) { const g = genA > genB ? a : b;
    return { talentos: { gen: Math.max(genA, genB), gastados: [...new Set(g?.gastados || [])] } }; }
  return { talentos: { gen: genA, gastados: unionArr(a?.gastados, b?.gastados) } };
}

// Fusiona el `state` guardado (`anterior`, puede no existir) con el que llega ahora (`entrante`).
// Puro: no muta ninguno de los dos, devuelve un objeto nuevo.
export function fusionarEstados(anterior, entrante) {
  if (!anterior) return entrante;
  if (!entrante) return anterior;

  const tsA = numFinito0(anterior.ts), tsB = numFinito0(entrante.ts);
  const prefiereEntrante = tsB >= tsA; // empate -> gana el entrante (el guardado que se está aplicando ahora)
  const elegirPreferencia = (a, b) => (prefiereEntrante ? (b ?? a) : (a ?? b));

  return {
    v: entrante.v ?? anterior.v ?? 4,
    ts: Math.max(tsA, tsB),
    dinero: max(anterior.dinero, entrante.dinero),
    gemas: max(anterior.gemas, entrante.gemas),
    estrellas: max(anterior.estrellas, entrante.estrellas),
    boostHasta: max(anterior.boostHasta, entrante.boostHasta),
    totalGanado: max(anterior.totalGanado, entrante.totalGanado), // el route lo fija luego al valor autoritativo
    totalRun: max(anterior.totalRun, entrante.totalRun),
    racha: max(anterior.racha, entrante.racha),
    tutorialHecho: !!(anterior.tutorialHecho || entrante.tutorialHecho),
    skinActual: elegirPreferencia(anterior.skinActual, entrante.skinActual) ?? 0,
    // Ajustes de audio (ARQUITECTURA-SONIDO.md §5): pura preferencia (no hay "más correcto"
    // entre dos elecciones humanas) → gana el `state` con `ts` más reciente, como skinActual.
    // Campo OPCIONAL: si ninguno lo trae, no se materializa (un cliente viejo no lo conoce).
    ...(anterior.ajustes !== undefined || entrante.ajustes !== undefined
      ? { ajustes: elegirPreferencia(anterior.ajustes, entrante.ajustes) ?? null } : {}),
    skins: unionArr(anterior.skins, entrante.skins),
    temas: unionArr(anterior.temas, entrante.temas),
    bares: fusionarBares(anterior.bares, entrante.bares, elegirPreferencia),
    misiones: fusionarMisiones(anterior.misiones, entrante.misiones),
    // Mapa personalizado de la ciudad (colocaciones + terreno, ver ARQUITECTURA-CIUDAD.md):
    // preferencia PURA — gana el `state` con ts más reciente, ENTERO. Mezclar dos mapas tile a
    // tile no tiene sentido y podría producir un mapa intransitable. Si solo un lado tiene
    // mapa, se conserva ese (elegirPreferencia ya hace ese ??). Opaco para la economía.
    mapa: elegirPreferencia(anterior.mapa, entrante.mapa) ?? null,
    // Pase de temporada (ARQUITECTURA-EVENTOS.md §2): progreso que nunca retrocede.
    pase: fusionarPase(anterior.pase, entrante.pase, elegirPreferencia),
    ...fusionarPlantilla(anterior.plantilla, entrante.plantilla, anterior.exPlantilla, entrante.exPlantilla),
    ...fusionarTalentos(anterior.talentos, entrante.talentos),
    // Pedidos especiales: lista server-owned de slots cobrados (la escribe /pedidos/reclamar);
    // unión recortada — reenviar un state viejo jamás "descobra" un pedido.
    pedidos: { reclamados: unionArr(anterior.pedidos?.reclamados, entrante.pedidos?.reclamados).slice(-40),
      total: max(anterior.pedidos?.total, entrante.pedidos?.total) },
    // Recetario: server-owned (ambos lados los escribió /recetario/descubrir) → unión.
    recetario: { descubiertas: unionArr(anterior.recetario?.descubiertas, entrante.recetario?.descubiertas),
      coleccionesPremiadas: unionArr(anterior.recetario?.coleccionesPremiadas, entrante.recetario?.coleccionesPremiadas) },
  };
}

// Pase: misma temporada (id) → xp máximo, misiones/reclamos unión, premium OR (nunca se
// "des-compra"). Temporadas distintas → preferencia por ts, como el mapa: no tiene sentido
// mezclar el progreso de dos temporadas diferentes.
function fusionarPase(a, b, elegirPreferencia) {
  if (!a || !b) return a || b || null;
  if (a.id !== b.id) return elegirPreferencia(a, b) ?? null;
  return { id: a.id, xp: max(a.xp, b.xp),
    misiones: unionArr(a.misiones, b.misiones),
    reclamados: unionArr(a.reclamados, b.reclamados),
    premium: !!(a.premium || b.premium) };
}
