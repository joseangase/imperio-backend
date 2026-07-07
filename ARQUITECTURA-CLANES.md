# Arquitectura — Clanes vivos: objetivos cooperativos, ligas y temporada

Diseño previo a la implementación (rama `feature/clanes`, sobre `feature/eventos-temporadas`).
Los clanes ("grupos gastronómicos") ya existen (crear/unirse/salir/ranking acumulado); esta
fase les da vida: objetivo cooperativo semanal, ligas con ascenso/descenso por temporada, y
ranking estacional. El chat/muro se construye pero queda APAGADO por flag (decisión del dueño).

---

## 1. Esquema de datos (migración suave, sin pérdida)

```sql
-- clans gana 3 columnas (ALTER TABLE si faltan, patrón PRAGMA ya usado con password_hash):
--   liga INTEGER DEFAULT 1        (1=Bronce, 2=Plata, 3=Oro, 4=Diamante)
--   puntos_temporada REAL DEFAULT 0
--   temporada TEXT                (la temporada de liga a la que pertenecen esos puntos)

CREATE TABLE clan_aportes (          -- aporte acumulado de un jugador a su clan en una semana
  clan_id TEXT, semana TEXT, player_id TEXT,
  cantidad REAL DEFAULT 0,
  recompensa_reclamada INTEGER DEFAULT 0,
  PRIMARY KEY (clan_id, semana, player_id)
);
CREATE TABLE ligas_historial (       -- foto del cierre de cada temporada (por clan)
  temporada TEXT, clan_id TEXT, liga INTEGER, puntos REAL, posicion INTEGER,
  resultado TEXT,                    -- 'asciende' | 'desciende' | 'se_mantiene'
  PRIMARY KEY (temporada, clan_id)
);
CREATE TABLE temporadas_liga (       -- mutex de liquidación (ver §3): quien inserta, liquida
  temporada TEXT PRIMARY KEY, liquidada_at INTEGER
);
CREATE TABLE liga_recompensas (      -- recompensa de temporada reclamada (una por jugador)
  temporada TEXT, player_id TEXT, PRIMARY KEY (temporada, player_id)
);
CREATE TABLE clan_muro (             -- muro/chat: APAGADO por flag (ver §5)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_id TEXT, player_id TEXT, texto TEXT, created_at INTEGER,
  reportes INTEGER DEFAULT 0, oculto INTEGER DEFAULT 0
);
CREATE TABLE muro_reportes ( mensaje_id INTEGER, player_id TEXT, PRIMARY KEY (mensaje_id, player_id) );
```

BDs existentes: `CREATE TABLE IF NOT EXISTS` + `ALTER TABLE` condicional — nada se pierde;
clanes viejos reciben `liga=1, puntos=0` y entran en la temporada vigente al primer toque.

## 2. Objetivo cooperativo semanal (server-side, sin carreras)

- **Semana** = `semanaUTC()` (la misma de misiones — `src/lib/missions.js`).
- **Meta del clan** = `2500 × nº miembros × liga` (determinista; más liga = más ambición).
- **Progreso** = `SUM(cantidad)` de `clan_aportes` de esa semana. Nada vive en el cliente.
- **Aportar** (`POST /clans/aportar {cantidad}`): el aporte **GASTA `state.dinero`** del
  jugador (dinero en mano, NO `totalGanado`): el ranking individual por euros GANADOS es
  intocable — aportar no lo infla (de hecho es un sumidero de dinero, deflacionario).
  Flujo, TODO dentro de UNA transacción (`BEGIN IMMEDIATE`, driver síncrono → dos aportes
  simultáneos no se intercalan ni duplican):
  1. leer el save del jugador; exigir `state.dinero ≥ cantidad`;
  2. exigir tope semanal (§4): `aportadoEstaSemana + cantidad ≤ tope(jugador)`;
  3. `state.dinero -= cantidad` y persistir el save;
  4. `UPSERT clan_aportes += cantidad` y `clans.puntos_temporada += cantidad`;
  5. devolver el `state` nuevo + progreso/meta (el cliente repinta, no calcula).
- **Recompensa semanal** (`POST /clans/recompensa-semanal`): si `progreso ≥ meta` y el jugador
  aportó (>0) y no la reclamó esa semana → `gemas = 20 + 5×liga` (cosmético: jamás €), se
  marca `recompensa_reclamada=1` y se escriben las gemas en su `state`. Idempotente.

## 3. Ligas y temporada

- **Divisiones**: 1 Bronce → 2 Plata → 3 Oro → 4 Diamante. Clanes nuevos entran en Bronce.
- **Temporada de liga** = mes natural UTC (`"YYYY-MM"`). Independiente de la temporada de
  eventos (live-ops): son ciclos distintos con propósitos distintos.
- **Puntos** = € aportados al bote (1€ = 1 punto) + **bono del 25% de la meta** cada semana
  que el clan cumple su objetivo (se abona al cumplirse, una vez por semana). Server-side.
- **Cierre/reinicio (liquidación perezosa con mutex, sin cron)**: al tocar cualquier endpoint
  de clanes, si la temporada vigente no está liquidada Y hay clanes con temporada anterior:
  `INSERT OR IGNORE INTO temporadas_liga(mesAnterior)` dentro de la transacción — **solo la
  petición que consigue insertar ejecuta la liquidación** (mutex natural de SQLite):
  - por división: clasificar por `puntos_temporada` (desempate: nombre, estable);
  - **ascienden** los `ceil(20%)` primeros con puntos > 0 (si no están ya en Diamante);
  - **descienden** los `ceil(20%)` últimos (si no están ya en Bronce) — con <5 clanes en la
    división, asciende/desciende como mucho 1;
  - se escribe `ligas_historial` (posición, resultado) y se resetea `puntos=0, temporada=nueva`.
- **Recompensa de temporada** (`POST /clans/recompensa-temporada {temporada}`): si tu clan
  quedó top-3 de su división o ascendió (según `ligas_historial`) → `gemas = 40 + 10×liga`,
  una vez por jugador y temporada (`liga_recompensas`). Limitación asumida y documentada: se
  comprueba la pertenencia ACTUAL al clan (SQLite no guarda la membresía histórica); ventana
  de reclamo = la temporada siguiente entera.

## 4. Anti-abuso

- **Tope de aporte semanal por jugador** = `5.000 + 10% de su total_ganado` (mín. efectivo
  5.000 para nuevos, crece con el progreso legítimo). Por encima → `400 tope_semanal`.
  El tope se calcula sobre `total_ganado` AUTORITATIVO de la BD (ya pasado por las cotas
  anti-cheat de /save) — no sobre nada que diga el cliente.
- **El dinero aportado debe existir**: `state.dinero` guardado (que a su vez viene acotado por
  la economía del juego). Sin dinero → `400 dinero_insuficiente`.
- `cantidad` entera positiva y finita; rate limit general ya existente.
- **Puntos de liga solo por aportes** (que gastan dinero real del juego) — no hay endpoint que
  sume puntos directamente.
- Gemas de recompensa: SOLO cosméticas (regla de siempre); cantidades fijas y acotadas.

## 5. Muro del clan (construido, APAGADO por flag) ⚠️

- Flag `flags.muroClanActivo` en la config remota — **por defecto `false`** (también en los
  DEFECTOS del código). Con el flag apagado, los endpoints devuelven `403 muro_desactivado`.
  **Activarlo es decisión del dueño** (y puede apagarse en caliente editando `remota.json`).
- `POST /clans/muro {texto}`: solo miembros; ≤200 caracteres; **filtro básico de palabrotas**
  (lista es/en con normalización de leetspeak y repeticiones — es un filtro BÁSICO, no
  moderación completa: la política real la decide el dueño antes de activar);
  máx. 1 mensaje/30 s por jugador.
- `GET /clans/muro`: solo miembros; últimos 50 mensajes no ocultos.
- `POST /clans/muro/:id/reportar`: solo miembros, no el autor, un reporte por jugador;
  con **3 reportes el mensaje se auto-oculta** (queda en BD para revisión del dueño).
- Los NOMBRES de clan (ya existentes) pasan también por el filtro al crear.

## 6. Endpoints (resumen)

| Método | Ruta | Auth | Qué hace |
|---|---|---|---|
| GET | `/clans/:id` | — | Ampliado: liga, puntos de temporada, objetivo semanal {meta, progreso, semana} |
| GET | `/clans/mio` | Bearer | Mi clan con mi aporte semanal y tope restante |
| POST | `/clans/aportar` | Bearer | Aporta dinero del state al bote (transacción, topes) |
| POST | `/clans/recompensa-semanal` | Bearer | Gemas si el objetivo se cumplió y aportaste |
| POST | `/clans/recompensa-temporada` | Bearer | Gemas si tu clan ascendió/top-3 (historial) |
| GET | `/clans-leaderboard?periodo=temporada[&liga=N]` | — | Ranking estacional por puntos (el acumulado de siempre sigue igual) |
| POST/GET | `/clans/muro[...]` | Bearer | Muro con filtro+reportes — **403 hasta que el dueño active el flag** |

## 7. UI mínima en el juego
Sección "🍻 Mi clan" al principio del modal de Ranking: nombre+tag, división, objetivo
semanal con barra de progreso, campo de aporte + botón (gasta dinero en mano), recompensas
reclamables, y ranking de clanes por temporada. Sin clan: crear/unirse desde esa misma
sección (endpoints ya existentes). El muro NO se pinta (flag apagado).

## 8. Qué NO hace esta fase (para el dueño)
Activar el muro (flag + política de moderación + quién revisa reportes/ocultos), publicar,
claves, fusionar a main. Tutorial EN PAUSA intacto.
