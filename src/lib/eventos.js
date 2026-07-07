// Live-ops: carga y validación del "lenguaje de eventos" (ARQUITECTURA-EVENTOS.md §1 y §6).
// El archivo config/eventos.json se relee EN CADA petición (es diminuto): editarlo y guardar
// basta para lanzar/parar un evento, sin reiniciar el servidor ni re-publicar la app.
//
// Filosofía de validación: un JSON mal editado a mano NUNCA tira el servidor ni apaga los
// demás eventos — cada entrada inválida se DESCARTA sola, con el motivo en la consola del
// servidor, y el resto sigue funcionando.
import { readFileSync } from 'node:fs';
import './economySim.js';
const EconomiaEv = globalThis.Economia;

// Tipos de efecto que el cliente sabe interpretar (conjunto acotado, documentado en la
// arquitectura). Los clientes IGNORAN tipos desconocidos, así que añadir uno nuevo aquí no
// rompe apps viejas — pero mientras no exista, mejor rechazarlo al validar para avisar al
// dueño de la errata.
const CLASES_MISION = new Set(['ritmo', 'nivel_fuente', 'bares_abiertos', 'estrellas', 'multiplicador']);
const TIPOS_RECOMPENSA = new Set(['gemas', 'skin', 'tema']); // SOLO cosméticos: jamás euros/producción

const esFecha = (s) => typeof s === 'string' && Number.isFinite(Date.parse(s));
const esHex = (s) => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s);
const enRango = (n, a, b) => Number.isFinite(n) && n >= a && n <= b;

function validarEfecto(e) {
  if (!e || typeof e !== 'object') return 'efecto no es un objeto';
  switch (e.tipo) {
    case 'mult_ingresos':
      return enRango(e.factor, 1, 3) ? null : 'mult_ingresos.factor fuera de 1..3';
    case 'bar_tematico':
      if (!(e.bar === 'todos' || (Number.isInteger(e.bar) && e.bar >= 0 && e.bar < 20))) return 'bar_tematico.bar inválido';
      return esHex(e.color) ? null : 'bar_tematico.color debe ser #rrggbb';
    case 'descuento_cosmeticos':
      return enRango(e.porcentaje, 5, 70) ? null : 'descuento_cosmeticos.porcentaje fuera de 5..70';
    case 'regalo_diario':
      return enRango(e.gemas, 1, 50) ? null : 'regalo_diario.gemas fuera de 1..50 (los regalos en € están prohibidos: ranking)';
    case 'regalo_receta':
      // RECETARIO: regala la receta indicada mientras el evento está activo (bonus micro →
      // cosmético-compatible). Los clientes viejos lo ignoran (forward-compat).
      return EconomiaEv.RECETAS.some(rr => rr.id === e.receta) ? null : `regalo_receta.receta desconocida '${e.receta}'`;
    case 'puntas_largas':
      // HORAS PUNTA: todas las ráfagas duran el máximo (120 s) durante el evento. Sin
      // parámetros; dentro del duty que la cota anti-cheat ya asume → cero impacto. Los
      // clientes viejos lo ignoran (forward-compat).
      return null;
    case 'candidato_legendario':
      // PERSONAL: garantiza 1 legendario en la bolsa (abre el 5º slot, siempre legendario, de
      // personal.js) mientras el evento esté activo. Sin parámetros. Los clientes viejos lo
      // IGNORAN (el intérprete descarta tipos desconocidos — forward-compat de diseño).
      return null;
    case 'mision_evento':
      if (typeof e.id !== 'string' || !e.id) return 'mision_evento.id requerido';
      if (!CLASES_MISION.has(e.clase)) return `mision_evento.clase desconocida '${e.clase}' (válidas: ${[...CLASES_MISION].join(', ')})`;
      if (e.clase === 'nivel_fuente' && !(Number.isInteger(e.fuente) && e.fuente >= 0 && e.fuente < 7)) return 'mision_evento.fuente fuera de 0..6';
      if (!enRango(e.objetivo, 1, 1e9)) return 'mision_evento.objetivo inválido';
      return enRango(e.xp, 1, 200) ? null : 'mision_evento.xp fuera de 1..200';
    default:
      return `tipo de efecto desconocido '${e.tipo}'`;
  }
}

function validarRecompensa(r) {
  if (!r || typeof r !== 'object' || !TIPOS_RECOMPENSA.has(r.tipo)) return false;
  if (r.tipo === 'gemas') return enRango(r.cantidad, 1, 500);
  return Number.isInteger(r.id) && r.id >= 0 && r.id < 50; // skins/temas por índice del catálogo del juego
}

// Devuelve { eventos, temporada, avisos } con SOLO lo válido. `avisos` lista lo descartado.
export function validarEventos(json) {
  const avisos = [];
  const eventos = [];
  const ids = new Set();
  for (const ev of Array.isArray(json?.eventos) ? json.eventos : []) {
    const donde = `evento '${ev?.id || '?'}'`;
    if (typeof ev?.id !== 'string' || !ev.id) { avisos.push(`${donde}: id requerido`); continue; }
    if (ids.has(ev.id)) { avisos.push(`${donde}: id duplicado`); continue; }
    if (!esFecha(ev.inicio) || !esFecha(ev.fin)) { avisos.push(`${donde}: fechas inválidas`); continue; }
    if (Date.parse(ev.fin) <= Date.parse(ev.inicio)) { avisos.push(`${donde}: fin debe ser posterior a inicio`); continue; }
    const efectos = [];
    let malo = null;
    for (const ef of Array.isArray(ev.efectos) ? ev.efectos : []) {
      const err = validarEfecto(ef);
      if (err) { malo = `${donde}: ${err}`; break; }
      efectos.push(ef);
    }
    if (malo) { avisos.push(malo); continue; } // un efecto malo descarta SU evento, no los demás
    if (!efectos.length) { avisos.push(`${donde}: sin efectos`); continue; }
    ids.add(ev.id);
    eventos.push({ id: ev.id, nombre: ev.nombre || {}, icono: ev.icono || '🎉',
      inicio: ev.inicio, fin: ev.fin, efectos });
  }

  let temporada = null;
  const t = json?.temporada;
  if (t) {
    const errores = [];
    if (typeof t.id !== 'string' || !t.id) errores.push('temporada.id requerido');
    if (!esFecha(t.inicio) || !esFecha(t.fin) || Date.parse(t.fin) <= Date.parse(t.inicio)) errores.push('temporada: fechas inválidas');
    const niveles = Array.isArray(t.niveles) ? t.niveles : [];
    if (!niveles.length || niveles.length > 100) errores.push('temporada.niveles debe tener 1..100 niveles');
    let xpPrev = -1;
    for (const [i, n] of niveles.entries()) {
      if (!enRango(n?.xp, 0, 1e6) || n.xp <= xpPrev) { errores.push(`temporada.niveles[${i}]: xp debe ser creciente`); break; }
      xpPrev = n.xp;
      if (n.free !== undefined && !validarRecompensa(n.free)) { errores.push(`temporada.niveles[${i}].free inválida (solo gemas/skin/tema)`); break; }
      if (n.premium !== undefined && !validarRecompensa(n.premium)) { errores.push(`temporada.niveles[${i}].premium inválida (solo gemas/skin/tema)`); break; }
    }
    if (errores.length) avisos.push(...errores);
    else temporada = { id: t.id, nombre: t.nombre || {}, inicio: t.inicio, fin: t.fin,
      xpMisionDiaria: enRango(t.xpMisionDiaria, 0, 100) ? t.xpMisionDiaria : 10,
      xpMisionSemanal: enRango(t.xpMisionSemanal, 0, 200) ? t.xpMisionSemanal : 25,
      niveles };
  }
  return { eventos, temporada, avisos };
}

export const GRACIA_RECLAMO_MS = 3 * 24 * 3600 * 1000; // reclamos del pase hasta 3 días tras el fin

export const eventoActivo = (ev, ahora) => ahora >= Date.parse(ev.inicio) && ahora < Date.parse(ev.fin);
export const eventosActivos = (eventos, ahora = Date.now()) => eventos.filter(ev => eventoActivo(ev, ahora));
export const eventosProximos = (eventos, ahora = Date.now(), horizonteMs = 7 * 24 * 3600 * 1000) =>
  eventos.filter(ev => Date.parse(ev.inicio) > ahora && Date.parse(ev.inicio) <= ahora + horizonteMs);
export const temporadaActiva = (t, ahora = Date.now()) => !!t && eventoActivo(t, ahora);
export const temporadaEnGracia = (t, ahora = Date.now()) =>
  !!t && ahora >= Date.parse(t.inicio) && ahora < Date.parse(t.fin) + GRACIA_RECLAMO_MS;

// Mayor factor de mult_ingresos de los eventos que SOLAPAN la ventana [desdeMs, hastaMs].
// Generoso a propósito: si el evento cubrió aunque sea un trozo de la ventana entre dos
// guardados, la cota admite el factor entero — mejor no recortar a un jugador legítimo.
export function factorIngresosEnVentana(eventos, desdeMs, hastaMs) {
  let f = 1;
  for (const ev of eventos) {
    const i = Date.parse(ev.inicio), fi = Date.parse(ev.fin);
    if (fi <= desdeMs || i >= hastaMs) continue; // no solapa
    for (const e of ev.efectos) if (e.tipo === 'mult_ingresos') f = Math.max(f, e.factor);
  }
  return f;
}

// Lee y valida el archivo. Nunca lanza: sin archivo o roto → sin eventos (y aviso).
export function leerEventos(rutaArchivo) {
  try {
    const res = validarEventos(JSON.parse(readFileSync(rutaArchivo, 'utf8')));
    if (res.avisos.length) console.warn('⚠️ eventos.json:', res.avisos.join(' | '));
    return res;
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('⚠️ eventos.json ilegible:', e.message);
    return { eventos: [], temporada: null, avisos: [] };
  }
}
