// Proyección PÚBLICA del state para visitas de clan (ARQUITECTURA-VISITAS.md §1).
// Construida por PICK con LISTA BLANCA — jamás por delete: un campo futuro del state NO se
// filtra aunque nadie se acuerde de esta función. El test anti-fuga (test/visitas.mjs) vigila.
export const CAMPOS_PUBLICOS = ['nombre', 'mapa', 'bares'];

export function proyeccionPublica(state, player) {
  return {
    nombre: player?.name || '???',
    mapa: state?.mapa ?? null,                              // la ciudad que hizo en el editor
    bares: (Array.isArray(state?.bares) ? state.bares : []).map(b => ({
      ab: !!b?.ab, tema: Number(b?.tema) || 0, nom: typeof b?.nom === 'string' ? b.nom : '',
    })),                                                    // SOLO lo visual: nunca niveles/economía
  };
}
