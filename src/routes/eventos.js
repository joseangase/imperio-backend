import { Router } from 'express';
import { leerEventos, eventosActivos, eventosProximos, temporadaActiva, temporadaEnGracia } from '../lib/eventos.js';

// Live-ops, pública y sin auth: el juego la lee al arrancar (y puede refrescarla al volver la
// pestaña). El archivo se relee en cada petición → lanzar/parar un evento = editar y guardar.
export function eventosRouter(rutaArchivo) {
  const r = Router();
  r.get('/eventos', (_req, res) => {
    const { eventos, temporada } = leerEventos(rutaArchivo);
    const ahora = Date.now();
    res.json({
      ahora, // reloj del servidor: el cliente pinta la cuenta atrás contra ESTO, no contra su reloj
      activos: eventosActivos(eventos, ahora),
      proximos: eventosProximos(eventos, ahora),
      temporada: temporada ? { ...temporada,
        activa: temporadaActiva(temporada, ahora),
        enGracia: temporadaEnGracia(temporada, ahora) } : null,
    });
  });
  return r;
}
