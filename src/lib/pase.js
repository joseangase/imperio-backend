// Pase de temporada — lógica pura (ARQUITECTURA-EVENTOS.md §2). El XP SOLO lo concede el
// servidor: aquí viven las reglas que comparten los endpoints (/pase/*) y el hook de XP del
// reclamo de misiones. Recompensas SIEMPRE cosméticas (gemas/skin/tema), jamás producción.
import { statsDeState } from './missions.js';

// state.pase saneado y alineado con la temporada vigente: si cambia el id (temporada nueva),
// el pase anterior se archiva (se descarta: lo ya reclamado vive en state.gemas/skins/temas).
export function paseDe(state, temporada) {
  const p = state?.pase;
  if (p && typeof p === 'object' && p.id === temporada.id) {
    return { id: p.id, xp: Math.max(0, Number(p.xp) || 0),
      misiones: Array.isArray(p.misiones) ? p.misiones : [],
      reclamados: Array.isArray(p.reclamados) ? p.reclamados : [],
      premium: !!p.premium };
  }
  return { id: temporada.id, xp: 0, misiones: [], reclamados: [], premium: false };
}

// Progreso REAL de una misión de evento, recalculado desde el state guardado (nunca del
// cliente). Las clases son el subconjunto recalculable — lista blanca en eventos.js.
export function progresoMisionEvento(state, mision) {
  const stats = statsDeState(state, mision.fuente ?? 4);
  switch (mision.clase) {
    case 'ritmo': return stats.ritmo;
    case 'nivel_fuente': return stats.nivelFuente;
    case 'bares_abiertos': return stats.baresAbiertos;
    case 'estrellas': return stats.estrellas;
    case 'multiplicador': return stats.mult;
    default: return 0;
  }
}

// Suma XP del pase dentro del state (mutándolo), alineando con la temporada. Devuelve el pase.
export function sumarXpPase(state, temporada, xp) {
  const pase = paseDe(state, temporada);
  pase.xp += Math.max(0, xp);
  state.pase = pase;
  return pase;
}
