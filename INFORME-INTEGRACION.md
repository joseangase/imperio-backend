# INFORME DE INTEGRACIÓN — rama `integracion` (2026-07-07)

**Estado final: las 6 ramas integradas, cero conflictos, suite de calidad completa en VERDE
(10 bloques, ~170 aserciones). Tag de respaldo `pre-integracion` sobre main. Main intacto —
lo promueves tú.**

---

## 1. Qué se integró, en qué orden y por qué este orden

El encargo proponía integrar `backend-autoritativo` primero. **Los handoffs revelan una
dependencia distinta** (cláusula de adaptación aplicada): las ramas NO son hermanas, son una
CADENA — cada una se creó desde la anterior (documentado en cada HANDOFF-*.md y verificado
con `git merge-base --is-ancestor`). `backend-autoritativo` ya CONTIENE ciudad y publicación,
así que integrarla "primero" es materialmente imposible. El orden seguido es el único
compatible con la ascendencia — y cumple igualmente los objetivos del encargo: la fuente única
de economía existe y la guardia de duplicación quedó en verde.

| # | Merge | Suite tras el merge |
|---|---|---|
| 1 | `feature/publicacion` (PWA, monetización/notificaciones stub, config remota, Capacitor) | ✅ smoke de esa etapa |
| 2 | `feature/ciudad-editable` (motor de ciudad data-driven, editor con BFS, arte por capas) | ✅ + tests de ciudad |
| 3 | `feature/backend-autoritativo` (economía canónica compartida, autoridad shadow, auth endurecida) | ✅ |
| 4 | `feature/eventos-temporadas` (live-ops, pase de temporada verificado) | ✅ + tests live-ops |
| 5 | `feature/clanes` (objetivos cooperativos, ligas, muro tras flag) | ✅ + tests clanes |
| 6 | `feature/qa-suite` (suite de 10 bloques, guardias, fix del replay de misiones) | ✅ suite completa |

**Conflictos: NINGUNO** (consecuencia directa de la cadena lineal — cada merge fue limpio).
**Ramas fuera: NINGUNA.**

**Lógica duplicada (objetivo clave):** al terminar existe UNA fuente de las fórmulas
económicas (`web/economia.js`, consumida por el juego como `<script>` y por el backend vía el
adaptador `economySim.js` con identidad exacta). El catálogo de misiones sigue duplicado por
diseño (HTML suelto), pero VIGILADO: la guardia de `test/duplicacion.mjs` lo ejecuta con
node:vm y compara 400 fechas + 672 combinaciones contra el backend — **en verde**.

**Migraciones encadenadas:** `test/migracion.mjs` carga fixtures de las 3 épocas del formato
contra la API con TODAS las features aplicadas (época 1 MVP → época 2 misiones → época 3 mapa)
y una BD del esquema original con datos: nada se pierde. **En verde.**

**Flags en valor seguro (verificado en la rama):** `autoridadEconomia: "shadow"`,
`muroClanActivo: false`, plantilla de eventos CADUCADA (nada activo por defecto), `.env` fuera
del repo (untracked y sin secretos).

## 2. Pruebas de sistema (todo junto)

**Automatizado** — `test/sistema.mjs` (bloque 10 de la suite, 19 aserciones): registro →
guardar desde "móvil" → login en "PC" (token propio) → fusión multi-dispositivo sin pisar nada
→ misión verificada (+XP de pase) → evento activo con misión de evento → reclamo del pase →
crear clan + aportar (cobrado del dinero en mano; el ranking individual NO se infla) →
rankings individual y estacional → editar el mapa (validado con el mismo modelo del editor) →
**reabrir sesión y comprobar que NADA del viaje se perdió**. ✅

**Manual en navegador (hecho, no automatizable sin browser):** arranque limpio del juego
integrado sin errores de consola, ciudad renderizada correcta (carriles, cebras, edificios),
editor abre y funciona, banner/eventos y sección de clan ya verificados en sus fases. Queda
para ti el paseo de gusto: `npm start` + `python3 -m http.server 8124 --directory web`.

**Rendimiento (medido en el juego integrado, peor caso = editor abierto + noche con halos):**
0,07 ms/frame (día normal: 0,02 ms) sobre un presupuesto de 16,7 ms a 60fps — margen de ~240×,
holgado incluso para un móvil 20 veces más lento. Reconstruir la caché de ciudad (solo al
editar/cambiar mapa): 2,4 ms. **Fluido con todo activo.**

## 3. INFORME DE SEGURIDAD (auditoría defensiva del código integrado)

### Arreglado durante la auditoría
| Sev. | Hallazgo | Arreglo |
|---|---|---|
| ALTA (pre-integración) | `/missions/claim` permitía REPLAY (cobrar la misma misión reenviando un state viejo, inflando el ranking) y colar un pase falsificado | Corregido en `feature/qa-suite` (commit `6c1f160`), integrado aquí; cubierto por `test/concurrencia.mjs` con la prueba verificada en rojo sin el fix |
| BAJA | Producción podría arrancar con el mailer de consola imprimiendo códigos de recuperación en los logs sin que nadie lo note | Warning alto y claro al arrancar con `NODE_ENV=production` sin mailer real (commit `dde044b`) |

### Verificado y correcto (sin hallazgo)
- **Autenticación**: contraseñas con scrypt+sal y comparación en tiempo constante; tokens de
  sesión de 256 bits aleatorios; login con mensaje único (sin enumeración); recuperación con
  código hasheado en BD (un volcado no sirve), 30 min, un solo uso, y revocación de TODAS las
  sesiones al cambiarla; `/password/olvidada` responde siempre 200. Rate-limit global
  (120/min/IP) + estricto en `/login|/register|/password/*` (50/15min), con prueba de 429.
- **Autorización/IDOR**: todos los endpoints mutadores operan sobre `req.player` del token
  (revisados uno a uno: save, misiones, pase, clan aportes/recompensas/muro). El muro exige
  pertenencia al clan también para leer y reportar. Lo público expone solo lo diseñado
  (nombre, país, totales) — **nunca emails ni tokens**.
- **Inyección**: todo el acceso a datos usa `prepare` con parámetros `?`; la única plantilla
  en SQL es un condicional CONSTANTE (`clanLeaderboardTemporada`) con el valor igualmente
  parametrizado. Bodies limitados a 256 KB; states a 200 KB; textos con `limpiaTexto` y
  longitudes máximas; JSON malformado → 400 (no 500).
- **Anti-cheat/anti-replay**: fusión idempotente (reenviar un guardado no duplica nada);
  autoridad económica en shadow registrando discrepancias; pase 100% propiedad del servidor
  (strip en /save y /missions/claim, probado con states falsificados); aportes de clan en
  transacción con tope semanal sobre el total AUTORITATIVO y dinero real del state (probado
  concurrente); recompensas y niveles con anti-duplicado por PK.
- **Contenido de usuario**: muro APAGADO por flag; filtro básico también en nombres de clan;
  auto-oculto a 3 reportes con registro en BD para revisión.
- **RGPD tras integrar todo**: exportar/borrar/retirar consentimiento siguen probados en verde
  (bloque smoke).
- **Secretos y dependencias**: escáner en verde (probado con clave plantada); `.env` ignorado;
  `npm audit --omit=dev`: 0 high/critical.
- **Cabeceras**: helmet activo (CSP por defecto, sin x-powered-by).

### Hallazgos ABIERTOS que te dejo (priorizados, con recomendación)
| Sev. | Hallazgo | Recomendación |
|---|---|---|
| MEDIA | **Los tokens de sesión no caducan** ni hay logout/revocación individual (solo el reset de contraseña revoca). Un token filtrado vale para siempre | Añadir `expira` a la tabla `tokens` (p. ej. 90 días, renovable con el uso) + endpoint de logout. Es un cambio de comportamiento (desconectará dispositivos antiguos): decisión tuya de cuándo |
| MEDIA-BAJA | **Trade-off documentado del merge generoso**: un guardado concurrente con dinero anterior al aporte de clan puede "devolver" el dinero aportado (max() por campo). No infla el ranking (totalGanado va aparte) pero sí abarata aportes a quien lo explote a mano | Opción A: aceptarlo (ya está acotado por el tope semanal — recomendada de momento). Opción B: contador de "gasto acumulado" server-side que el merge reste. Decidir tras ver datos reales |
| BAJA | `/register` con email existente devuelve 409 → confirma que ese email tiene cuenta (enumeración por registro; login y olvidada ya están protegidos) | Estándar en la industria y ya rate-limitado. Si quieres cerrarlo del todo: 200 genérico + email de "ya tienes cuenta" cuando haya mailer real |
| BAJA | CORS `*` por defecto (desarrollo) | Ya documentado: en producción `CORS_ORIGIN` al dominio exacto (README). Recordatorio para el despliegue |
| INFO | La autoridad económica sigue en `shadow` (no impone) | Es lo acordado: revisa `npm run metricas` con jugadores reales y decide tú el paso a `enforce` (pasos exactos en HANDOFF-BACKEND.md) |

## 4. Cómo revisar y promover (cuando TÚ quieras)
```bash
git checkout integracion && npm run smoke     # 10 bloques en verde
# revisar; cuando te convenza:
git checkout main && git merge integracion    # (o PR en GitHub tras el push)
# marcha atrás si hiciera falta: git reset --hard pre-integracion  (main no se ha tocado)
```

---

# SEGUNDA RONDA (2026-07-07) — 5 ramas nuevas integradas

**Tag de respaldo `pre-integracion-2`** = la `integracion` ya revisable de la 1ª ronda (main
sigue intacto bajo `pre-integracion`). Orden del encargo adaptado de nuevo (era la plantilla
de la 1ª ronda): las 6 ramas listadas YA estaban integradas; lo nuevo es la cadena construida
encima: **personal → talentos → horas-punta → recetario → visitas**, fusionada en ese orden
(ascendencia verificada), **cero conflictos**, suite en verde tras CADA merge (10→15 bloques).

**Sistema y migraciones encadenadas**: el bloque `sistema.mjs` (E2E completo) y `migracion.mjs`
(fixtures de todas las épocas) corren ahora CON las 5 features nuevas aplicadas — en verde; las
features nuevas traen además sus propios recorridos de API (fichaje, árbol, pedidos, recetas,
visitas). Rendimiento: sin pase de navegador nuevo en esta ronda (los overlays nuevos son
banners DOM + 1 halo por frame; el margen medido en la 1ª ronda era ~240×; anotado como pase
de gusto para el dueño).

## Auditoría de seguridad — DELTA de la nueva superficie
Endpoints nuevos desde la 1ª ronda: `/personal/*`, `/pedidos/*`, `/recetario/*`, `/visita/*`
y la ampliación de `/save` (plantilla/talentos/recetario). Cada uno nació con su modelo de
autoridad y sus pruebas (verificadas en rojo/verde durante el desarrollo):
- **IDOR/autorización**: visitas exigen mismo-clan contra la BD en CADA petición (403 probado
  con clan ajeno); el resto opera solo sobre `req.player`. La **proyección pública** usa lista
  blanca por PICK con test anti-fuga a prueba de campos futuros (riesgo nº1 de visitas: cerrado).
- **Anti-cheat/anti-replay**: fichajes/talentos/recetas/pedidos son server-owned o saneados
  contra presupuesto plausible (árbol inflado recortado; 40 recetas inyectadas descartadas;
  pedido replay 409 con reloj congelado; propina PK por día). Las DOS cotas incorporan
  empleados+talentos+recetario+puntas con tests explícitos de no-falsos-positivos y contratos
  de techo (×1.15 recetario, presupuesto del árbol, FACTOR_PUNTA_COTA con recalibrado a mano).
- **Ranking**: propinas y todo lo cosmético jamás tocan totalGanado (tests explícitos).
- **Sin hallazgos nuevos** de severidad. Siguen ABIERTOS de la 1ª ronda (decisión tuya):
  caducidad de tokens (MEDIA), trade-off del merge generoso (MEDIA-BAJA), enumeración por
  /register (BAJA), CORS de producción (BAJA), shadow→enforce (INFO).

---

# TERCERA RONDA (2026-07-07) — 2 ramas nuevas, ya TODAS integradas

**Tag de respaldo `pre-integracion-3`** = la `integracion` de la 2ª ronda. Main sigue intacto
bajo `pre-integracion`. Se integran las 2 últimas ramas de la cadena, en orden de ascendencia
(verificado): **sonido-juice → bienvenida**. Con esto `integracion` contiene **las 13
features**.

| # | Merge | Suite tras el merge |
|---|---|---|
| 1 | `feature/sonido-juice` (audio por síntesis, juice visual, registro central) | ⚠️ rojo transitorio (ver nota) |
| 2 | `feature/bienvenida` (regreso del idle + fix del flake) | ✅ 17 bloques en verde |

**Nota del rojo transitorio (honestidad):** tras merge 1, `sistema.mjs` salió en rojo — NO por
la integración, sino por un flake PREEXISTENTE dependiente de fecha (la misión diaria "servir"
paga € algunos días UTC, inflando el `dinero` que la aserción fijaba a 2000). Ese flake ya
estaba latente en `integracion` desde la 2ª ronda; su corrección determinista (aporte medido
por DELTA) se hizo en `feature/bienvenida`, así que el merge 2 lo trae y deja la suite verde.
Cero conflictos en ambos merges (cadena lineal).

**Estado final:** las 13 features integradas, `npm run smoke` en VERDE (17 bloques), flags en
valor seguro (`shadow` / muro `false` / eventos caducados / `.env` fuera del repo). Todo en
GitHub (main + 13 ramas + `integracion` + tags de respaldo). Main sin tocar — lo promueves tú.
