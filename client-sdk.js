/* SDK de cliente para conectar "Imperio de Bares" (el HTML) con este backend.
   Cópialo al juego (o pégalo en un <script>) y usa las funciones. Guarda el token
   en localStorage. Cambia API_BASE por la URL de tu servidor. */
const API_BASE = 'http://localhost:3000/api';   // ← tu PC ahora; tu dominio al migrar
const TOKEN_KEY = 'imperio_token';

const tok   = () => localStorage.getItem(TOKEN_KEY);
const setTok = (t) => localStorage.setItem(TOKEN_KEY, t);

async function api(method, path, body) {
  const res = await fetch(API_BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(tok() ? { authorization: 'Bearer ' + tok() } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.status), { status: res.status, data });
  return data;
}

export const Imperio = {
  estaRegistrado: () => !!tok(),

  // Llamar desde el formulario de registro del juego (email + contraseña + casilla de publicidad).
  async registrar({ email, password, adsConsent, name, country }) {
    const r = await api('POST', '/register', { email, password, adsConsent, name, country });
    setTok(r.token);
    return r;
  },

  // Llamar desde "ya tengo cuenta". Sirve para recuperar la misma partida en otro dispositivo:
  // cada login emite un token nuevo, así puedes tener varios dispositivos con sesión a la vez.
  async login(email, password) {
    const r = await api('POST', '/login', { email, password });
    setTok(r.token);
    return r;
  },

  me:            () => api('GET', '/me'),
  actualizarConsentimiento: (adsConsent) => api('PATCH', '/consent', { adsConsent }),
  exportarDatos: () => api('GET', '/account/export'),
  borrarCuenta:  () => api('DELETE', '/account'),

  // Guardar/cargar. 'state' es tu objeto de partida; 'totalGanado' es el ranking justo.
  guardar: (state, totalGanado, extra = {}) => api('PUT', '/save', { state, totalGanado, ...extra }),
  cargar:  () => api('GET', '/save'),

  rankingMundial: (limit = 50) => api('GET', `/leaderboard?scope=world&limit=${limit}`),
  rankingPais:    (country, limit = 50) => api('GET', `/leaderboard?scope=country&country=${country}&limit=${limit}`),
  miPosicion:     () => api('GET', '/leaderboard/me'),

  crearClan:  (name, tag) => api('POST', '/clans', { name, tag }),
  unirseClan: (id) => api('POST', `/clans/${id}/join`),
  salirClan:  () => api('POST', '/clans/leave'),
  verClan:    (id) => api('GET', `/clans/${id}`),
  rankingClanes: (limit = 50) => api('GET', `/clans-leaderboard?limit=${limit}`),
};

/* CÓMO ENGANCHARLO AL JUEGO (en el #btnEntrar del HTML):
   import { Imperio } from './client-sdk.js';
   $('btnEntrar').onclick = async () => {
     try {
       await Imperio.registrar({ email, password: $('regPassword').value, adsConsent: $('regAds').checked,
         name: 'Hostelero', country: (navigator.language||'es').slice(-2).toUpperCase() });
       const guardado = await Imperio.cargar();   // recupera partida si existía
       $('registro').style.display='none';
     } catch (e) { alert('No se pudo registrar: ' + e.message); }
   };
   // "Ya tengo cuenta" (mismo email, otro dispositivo → recupera la misma partida):
   // await Imperio.login(email, password); const guardado = await Imperio.cargar();
   // Y cada 30-60 s, o al salir: Imperio.guardar(estadoDelJuego, totalGanado); */
