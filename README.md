# Imperio de Bares — Backend

<!-- ⚠️ Sustituye TU-USUARIO/TU-REPO por tu usuario/repo real de GitHub en cuanto lo subas
     (por ejemplo joseangase/imperio-bares-backend). Hasta entonces el badge no funcionará. -->
[![CI](https://github.com/TU-USUARIO/TU-REPO/actions/workflows/ci.yml/badge.svg)](https://github.com/TU-USUARIO/TU-REPO/actions/workflows/ci.yml)

Cuentas (email + consentimiento RGPD), guardado de partida, ranking mundial/por país y clanes.
Pensado para correr **en tu PC** y migrar a un **servidor externo** sin tocar el código (solo variables de entorno).

## Requisitos
- Node.js **≥ 22.5** (usa el SQLite integrado `node:sqlite`, sin compilar nada), o Docker.

## Arrancar en tu PC
```bash
cp .env.example .env      # ajusta si quieres
npm install
npm start                 # http://localhost:3000
npm run smoke             # prueba end-to-end de toda la API
```
La base de datos es un único archivo en `./data/imperio.db`. Migrar = copiar esa carpeta.

## Con Docker (idéntico en PC y servidor)
```bash
docker compose up --build
```

## Endpoints
| Método | Ruta | Auth | Qué hace |
|---|---|---|---|
| GET | `/api/health` | — | Comprobar que vive |
| POST | `/api/register` | — | Crea cuenta (email oblig., `adsConsent` opcional) → devuelve `token` |
| GET | `/api/me` | Bearer | Perfil |
| PATCH | `/api/consent` | Bearer | Conceder/**retirar** consentimiento de publicidad |
| GET | `/api/account/export` | Bearer | Exportar mis datos (RGPD) |
| DELETE | `/api/account` | Bearer | Borrar cuenta y datos (RGPD) |
| PUT | `/api/save` | Bearer | Guardar partida (`state`, `totalGanado`) |
| GET | `/api/save` | Bearer | Cargar partida |
| GET | `/api/leaderboard?scope=world\|country&country=ES` | — | Ranking por € **ganados** |
| GET | `/api/leaderboard/me` | Bearer | Mi posición mundial y de país |
| POST | `/api/clans` | Bearer | Crear grupo gastronómico |
| POST | `/api/clans/:id/join` | Bearer | Unirse |
| POST | `/api/clans/leave` | Bearer | Salir |
| GET | `/api/clans/:id` | — | Detalle + miembros + total |
| GET | `/api/clans-leaderboard` | — | Ranking de clanes |

Autenticación: `Authorization: Bearer <token>` (el `token` que devuelve `/register`).

## Conectar el juego
Usa `client-sdk.js` (incluido). Engancha `Imperio.registrar(...)` al botón de registro del HTML y llama a `Imperio.guardar(estado, totalGanado)` cada 30–60 s.

## Exponer tu PC de forma SEGURA (léelo)
No abras puertos de tu router directamente. Lo recomendado:
- **Cloudflare Tunnel** (o Tailscale Funnel): publica `localhost:3000` con HTTPS **sin abrir puertos** en tu red doméstica. Es lo más seguro para un PC de casa.
- No lo pongas en tu equipo principal; usa un PC/mini-PC dedicado y haz copias del archivo `data/imperio.db`.
- En `.env`, pon `CORS_ORIGIN` al dominio exacto de tu juego (no `*`) y `NODE_ENV=production`.
- El PC debe estar encendido para dar servicio.

## Migrar a un servidor externo
1. Copia el repo + la carpeta `data/` al VPS y `docker compose up -d` (o `npm start`).
2. Para escala real, cambia SQLite por **Postgres**: toda la lógica de datos está aislada en `src/db.js`; se añade un adaptador y se ajusta `docker-compose.yml`.

## Antes de lanzar de verdad (pendientes conscientes)
- **Autenticación:** ahora es por token (MVP), sin contraseña. Añade contraseña/OAuth o enlace mágico por email.
- **Anti-cheat:** el guardado solo hace comprobaciones de plausibilidad (no decrece, tope por segundo). Un ranking competitivo serio necesita validar la economía en el servidor (recalcular ingresos), no fiarse del cliente.
- **RGPD:** al guardar emails eres responsable del tratamiento. Ten política de privacidad, base legal, almacenamiento seguro y atiende los derechos (los endpoints de exportar/borrar/retirar consentimiento ya están). Considera alojar en la UE. Esto no es asesoría legal.
- **Backups** del archivo de BD y HTTPS siempre en producción.
