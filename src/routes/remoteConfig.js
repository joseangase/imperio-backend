import { Router } from 'express';
import { readFileSync } from 'node:fs';

/* Configuración remota: flags de features + parámetros de balance que el juego lee al arrancar.
   Sirve para cambiar comportamiento SIN re-publicar la app (apagar anuncios, pausar eventos,
   ajustar el boost...). El archivo `config/remota.json` se relee EN CADA petición (es diminuto),
   así que editarlo y guardar basta: no hay que reiniciar el servidor.

   Contrato con el juego (imperio-de-bares.html): el juego lleva estos mismos valores como
   constantes de fallback — si el servidor no responde (offline, file://), juega con los valores
   de fábrica. Por eso los DEFECTOS de aquí deben coincidir con las constantes del juego:
   si cambias un valor de balance "de fábrica", cámbialo en los dos sitios (lógica duplicada,
   ver CLAUDE.md). */
const DEFECTOS = {
  flags: {
    tutorialActivo: true,      // el tutorial está EN PAUSA de diseño, pero funcionalmente existe
    eventosActivos: true,      // misiones diarias/semanales
    anunciosActivos: true,     // filas de anuncio recompensado en la Tienda (gemas y boost)
    notificacionesActivas: true, // sección de recordatorios en la Tienda
    // Autoridad económica del SERVIDOR ('off'|'shadow'|'enforce'): la lee src/lib/autoridad.js
    // (no el juego). En caliente: cambiarla aquí aplica al siguiente guardado. Ver
    // ARQUITECTURA-BACKEND.md §3 — el paso a 'enforce' lo decide el dueño.
    autoridadEconomia: 'shadow',
    // Muro del clan (chat): APAGADO hasta que el dueño fije su política de moderación y lo
    // active editando config/remota.json (ARQUITECTURA-CLANES.md §5). Con false, los endpoints
    // /clans/muro* devuelven 403.
    muroClanActivo: false,
  },
  balance: {
    boostMult: 2,              // multiplicador del boost por anuncio (economySim: MULT_BOOST_MAX)
    boostMinutos: 30,          // duración del boost
    topeOfflineHoras: 10,      // tope de ganancia offline
  },
  version: 1,                  // súbelo al cambiar algo, por si el cliente quiere reaccionar
};

export function remoteConfigRouter(rutaArchivo) {
  const r = Router();
  r.get('/config', (_req, res) => {
    let cfg = DEFECTOS;
    try {
      const enDisco = JSON.parse(readFileSync(rutaArchivo, 'utf8'));
      // fusión superficial por sección: lo que no esté en el archivo conserva el defecto
      cfg = { ...DEFECTOS, ...enDisco,
        flags: { ...DEFECTOS.flags, ...(enDisco.flags || {}) },
        balance: { ...DEFECTOS.balance, ...(enDisco.balance || {}) } };
    } catch { /* sin archivo o JSON roto → defectos; nunca 500 por esto */ }
    res.json(cfg);
  });
  return r;
}

export { DEFECTOS as CONFIG_REMOTA_DEFECTOS };
