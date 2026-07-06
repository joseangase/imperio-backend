// Modo de autoridad económica (ARQUITECTURA-BACKEND.md §3): 'off' | 'shadow' | 'enforce'.
// Prioridad: 1) env AUTORIDAD_ECONOMIA (fija el modo en el arranque/despliegue),
//            2) config/remota.json → flags.autoridadEconomia (EN CALIENTE: editar+guardar basta —
//               es el interruptor de emergencia para volver a 'off' sin reiniciar),
//            3) 'shadow' por defecto (recalcula y registra, no impone — el paso a 'enforce' lo
//               decide el dueño tras revisar las discrepancias, ver HANDOFF-BACKEND.md).
import { readFileSync } from 'node:fs';

const MODOS = new Set(['off', 'shadow', 'enforce']);

export function leerModoAutoridad(config) {
  const env = (process.env.AUTORIDAD_ECONOMIA || '').trim();
  if (MODOS.has(env)) return env;
  try {
    const remota = JSON.parse(readFileSync(config.configRemotaFile, 'utf8'));
    const m = remota?.flags?.autoridadEconomia;
    if (MODOS.has(m)) return m;
  } catch { /* sin archivo o roto → defecto */ }
  return 'shadow';
}
