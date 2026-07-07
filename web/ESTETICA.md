# Imperio de Bares — Lenguaje visual (ESTÉTICA)

> **Estado: APROBADO por el dueño (2026-07-06).** Spec cerrado. Confirmado además: radios de esquina
> a **8px** (antes 10px), el rojo teja `#c0532f` se conserva como *color de identidad de bar* (no de
> ciudad), y las casas/bares cerrados van en **tierra desaturada** (no gris). Cualquier cambio
> estético del juego debe cumplir este documento.

Documento de dirección de arte e interfaz. Se escribe ANTES de tocar código: cualquier cambio
estético del juego (`imperio-de-bares.html` y sus estilos) debe cumplir lo que hay aquí.

> **Cómo leer este documento**
> - 🔒 **[DECISIÓN DEL DUEÑO]** — cerrado, no se cambia. Solo se pueden proponer añadidos.
> - ➕ **[AÑADIDO]** — regla propuesta para mantener coherencia; abierta a discusión.

---

## 1. Dirección general 🔒 [DECISIÓN DEL DUEÑO]

- **Estilo:** pixel art cálido de ciudad, inspirado en la estructura de manzanas y parcelas de los
  city-builders retro (edificios modulares sobre parcelas, calles en cuadrícula) pero con la calidez
  de color de los juegos de pueblo acogedor (tonos tierra, luz ámbar) — **NO** gris corporativo ni
  neón frío en la vista de ciudad.
- El juego trata de bares en una **ciudad mediterránea**: la luz debe sentirse **cálida, de tarde**.

### Traducción práctica de la dirección ➕ [AÑADIDO]
- **Hora del día implícita:** tarde dorada. Las sombras tiran a marrón cálido, nunca a azul/gris frío.
- **Temperatura de color global:** todo lo de ciudad e interfaz vive en el eje ámbar↔tierra↔verde
  cálido. El único frío permitido es el **cian de gemas/premium** (`#5ad1e8`), y solo en elementos
  de moneda premium, nunca en superficies grandes de ciudad.
- **Contraste emocional:** ciudad = acogedora y viva; interfaz = madera y dorado de taberna.

---

## 2. Paleta base 🔒 [DECISIÓN DEL DUEÑO]

> Los **interiores de bar** tienen paletas propias por temática (ver §7). Esta paleta es para
> **ciudad + interfaz**.

### Ciudad
| Uso | Color(es) |
|---|---|
| Suelo urbano (asfalto) | `#6f6a60` / `#78736a` |
| Aceras | `#9a948a` |
| Césped | `#3f6b3a` / `#396235` |
| Árboles | `#2e7d32` (copa) · tronco `#5a3a22` |
| Edificios genéricos (casas no-bar) — fachadas | gama tierra: `#c9a97a`, `#b08a5e`, `#d9b98a` |
| Edificios genéricos — tejados | `#8b3a2f` y `#7a4a2b` |

### Interfaz
| Uso | Color |
|---|---|
| Acento dorado cálido | `#e8b84b` |
| Madera | `#7a4a2b` |
| Fondo de paneles | `#191410` |
| Texto crema | `#f2e9d8` |
| Gemas / premium | `#5ad1e8` (ya en uso, se mantiene) |

### Tokens CSS propuestos para esta paleta ➕ [AÑADIDO]
Nombres de variable para usar en `:root` (varios ya existen hoy con el mismo valor — continuidad):

```css
:root{
  /* --- Interfaz (ya existentes, se mantienen) --- */
  --tinta:#191410;   /* fondo de paneles */
  --crema:#f2e9d8;   /* texto sobre oscuro */
  --oro:#e8b84b;     /* acento dorado / acción primaria */
  --madera:#7a4a2b;  /* acción secundaria, marcos */
  --gema:#5ad1e8;    /* moneda premium (gemas) */
  --estrella:#ffd35a;/* prestigio (⭐), ya en uso */
  --borde:#332a22;   /* borde neutro de controles */

  /* --- Ciudad (nuevos / a formalizar) --- */
  --acera:#9a948a;
  --asfalto:#6f6a60;  --asfalto2:#78736a;
  --cesped:#3f6b3a;   --cesped2:#396235;
  --arbol:#2e7d32;    --tronco:#5a3a22;
  --luz:#ffe08a;      /* farolas / luz ámbar de tarde (ya en uso) */

  /* Edificios genéricos (casas no-bar) — antes eran GRIS, pasan a tierra */
  --casa-a:#c9a97a;  --casa-b:#b08a5e;  --casa-c:#d9b98a;
  --tejado-a:#8b3a2f; --tejado-b:#7a4a2b;
}
```

> **Nota de acento de bar:** el rojo teja `#c0532f` (`--acento`) se usa hoy como color del panel de
> un bar abierto y como marca de cada bar (`PALETA[]`). No está en la paleta base del dueño, pero es
> un color de *identidad de bar*, no de ciudad; se conserva como tal (ver §7).

---

## 3. Reglas de interfaz

### 3.1 Radios de esquina ➕ [AÑADIDO — valores concretos]
Escala de 3 pasos, coherente en TODO. (Hoy hay mezcla de 6/7/8/10 px; se unifica.)
| Token | Valor | Se usa en |
|---|---|---|
| `--r-panel` | **8px** | modales, panel de bar, registro, canvas, botones del d-pad (superficies grandes) |
| `--r-control` | **6px** | botones normales, inputs, filas de lista, chips de acción |
| `--r-chip` | **4px** | etiquetas/badges pequeñas, barras de progreso |

### 3.2 Bordes ➕ [AÑADIDO — valores concretos]
| Token | Valor | Se usa en |
|---|---|---|
| `--b-panel` | **3px** | paneles grandes, canvas, modales |
| `--b-control` | **2px** | botones, filas, inputs |

- **Color de borde por defecto:** `--borde` (`#332a22`).
- **Bordes de énfasis** (solo para jerarquía, no decorativos): dorado `--oro` en modales/registro,
  acento de bar en el panel de bar. Un panel tiene **un solo** color de borde de énfasis, no varios.

### 3.3 Sombras ➕ [AÑADIDO — estilo pixel art, sin desenfoque]
Sombra dura, desplazada, **sin blur** (coherente con el pixel art). Nada de sombras difusas.

- **Paneles / superficies:** `box-shadow: 0 3px 0 #000;` (grandes primarios pueden usar `0 4px 0 #000`).
- **Botones en reposo:** `0 3px 0 <sombra-del-color>` — la sombra es un tono más oscuro del propio
  botón, no negro puro, para que "flote" cálido. Tabla de sombras por color:

  | Botón | Sombra |
  |---|---|
  | Oro `#e8b84b` | `#a97f1e` |
  | Cian/gema `#5ad1e8` | `#2f8ea0` |
  | Estrella `#ffd35a` | `#b8912f` |
  | Madera `#7a4a2b` | `#4d2e1a` |
  | Crema `#f2e9d8` (botón claro) | `#9c927e` |
  | Neutro oscuro `#2a211a` | `#000` |

- **Botón `:active` (pulsado):** `transform: translateY(2px)` (3px en botones primarios grandes) y
  la sombra baja a `0 1px 0 <mismo color>`. Da el "clic físico" retro. Es la ÚNICA animación de botón.

### 3.4 Tipografía ➕ [AÑADIDO — escala concreta]
- **Fuente:** `Press Start 2P` (se mantiene 🔒). Es una fuente pixel gruesa; los tamaños son pequeños
  a propósito y **no deben bajar de 7px** o se vuelve ilegible.
- Escala (tokens propuestos):

  | Token | Tamaño | Rol | line-height |
  |---|---|---|---|
  | `--t-titulo` | **15px** | Título de pantalla (H1: "IMPERIO DE BARES") | 1.3 |
  | `--t-panel` | **12px** | Título de panel/modal (H2: "Tienda", "Bar Paco") | 1.3 |
  | `--t-boton` | **11px** | Texto de botón primario | 1.4 |
  | `--t-seccion` | **9px** | Encabezado de sección dentro de un panel | 1.5 |
  | `--t-texto` | **8px** | Cuerpo, filas, info, botones secundarios | **1.7** |
  | `--t-mini` | **7px** | Meta muy densa (ritmo "/s", contadores). Uso escaso. | 1.6 |

- **line-height:** Press Start 2P necesita aire. Cuerpo mínimo **1.7**; títulos 1.3.
- **Nunca** estirar/comprimir la fuente ni usar cursiva falsa; el énfasis se hace con **color**
  (dorado/crema) o con `<b>`, no con tamaños intermedios fuera de la escala.

### 3.5 Contraste 🔒 [DECISIÓN DEL DUEÑO]
- Todo texto debe ser **legible sobre su fondo**.
- Si el fondo es oscuro → el texto es **crema** (`#f2e9d8`).
- **Nunca texto oscuro sobre oscuro.**

#### Corolario práctico ➕ [AÑADIDO]
- Sobre superficies **claras** (botón dorado, cian, crema, estrella) el texto va en **tinta oscura**
  (`#111` / `#191410`) para máximo contraste.
- Texto secundario/atenuado sobre panel oscuro: `#b7ac97` (crema apagada) — es el mínimo permitido;
  no bajar de ahí.
- El cian de gemas nunca se usa como color de texto pequeño sobre oscuro (poco contraste): el cian
  es para **fondos de botón/valor**, el número de gemas en el HUD sí puede ir en cian por ser grande.

---

## 4. Reglas de coherencia adicionales ➕ [AÑADIDO]

### 4.1 Espaciado
Escala de espaciado (padding/gap), en múltiplos coherentes. Nada de valores sueltos tipo 9/11/13px.
| Token | Valor | Uso típico |
|---|---|---|
| `--sp-1` | 4px | separación mínima (icono↔texto) |
| `--sp-2` | 8px | gap entre elementos de una fila, padding de chip |
| `--sp-3` | 12px | padding interior de paneles/filas |
| `--sp-4` | 16px | padding de botón primario, separación entre bloques |
| `--sp-5` | 20px | márgenes de pantalla (registro) |

### 4.2 Jerarquía de acción (color semántico de botones)
Un panel tiene **como mucho una acción primaria** visible a la vez.
| Rol | Color | Ejemplo |
|---|---|---|
| **Primaria / confirmar** | Oro `--oro` | "¡Sirve!", "Crear cuenta", "Reclamar" (diario) |
| **Compra premium / gema** | Cian `--gema` | packs de gemas, cosméticos, "Reclamar" de misión con recompensa |
| **Prestigio** | Estrella `--estrella` | "Reformar (+N ⭐)" |
| **Secundaria / neutra** | Madera `--madera` o dark `#2a211a` | "Salir a la calle", "Renombrar/Decorar" |
| **Terciaria / enlace** | Texto dorado subrayado, sin fondo | "¿Ya tienes cuenta? Inicia sesión" |
| **Peligro / destructivo** | Rojo teja `#c0532f` con texto crema | (futuro) borrar cuenta, salir de clan |

### 4.3 Estados de botón
- **Reposo:** color de rol + sombra dura (§3.3).
- **:active:** `translateY` + sombra reducida (§3.3).
- **:disabled / no disponible:** fondo `#4a453c`, texto `#8f887c`, **sin sombra**,
  `cursor: not-allowed`. (Ya en uso; se estandariza para TODOS los botones, no solo algunos.)
- **Completado/hecho** (p. ej. skin equipada, misión reclamada): se muestra como `:disabled` con
  texto que indica el estado ("Equipado", "Reclamado", "Puesto"), no como botón activo.

### 4.4 Iconografía
- Iconos = **emojis** (💰 📈 💎 🍺 ⭐ 🎁 🛍️ 📋 …). Se mantiene, es parte de la identidad.
- Tamaño de icono coherente: 16px en filas de lista, 12px en botones del HUD.
- Un emoji nunca sustituye a una etiqueta de texto en acciones importantes: siempre emoji **+** texto
  (salvo los botones compactos del HUD, que son solo icono por espacio).

### 4.5 Objetivos táctiles
- Cualquier elemento pulsable con el dedo mide **≥ 44×44px** reales (ya trabajado en el responsive:
  el d-pad y los botones no bajan de ~44px; mantenerlo al rediseñar).

### 4.6 Jerarquía visual dentro de un panel
Orden de lectura de arriba abajo: **cabecera (título) → info/contexto → acción(es) → lista**.
La cabecera de panel usa fondo de color (dorado en modales, acento en panel de bar) con texto oscuro;
el cuerpo es fondo oscuro con texto crema.

### 4.7 Consistencia de "chrome" entre paneles
Todos los paneles (Tienda, Ranking, Misiones, Reforma, Diario, panel de bar, registro) comparten la
MISMA estructura de marco: mismo radio (`--r-panel`), mismo grosor de borde (`--b-panel`), misma
sombra, misma cabecera. Lo único que cambia entre ellos es el **color de énfasis** del borde/cabecera.

---

## 5. Vista de ciudad — reglas de render ➕ [AÑADIDO, aplicando §1–2]

- **Luz cálida de tarde:** el tinte general de la escena tira a ámbar. Las farolas (`--luz`
  `#ffe08a`) y las ventanas encendidas refuerzan esa calidez.
- **Aceras** (`--acera` `#9a948a`) diferenciadas del asfalto de calzada (`--asfalto`) — hoy no hay
  distinción; añadir la acera da la lectura de "ciudad" que pide la referencia city-builder.
- **Edificios genéricos (casas no-bar): pasan de gris a TIERRA.** Fachadas en `--casa-a/b/c`, tejados
  en `--tejado-a/b`. Este es el cambio de mayor impacto respecto al estado actual (hoy son grises
  `#6d6d6d`/`#4a4a4a`), y el que mata el "gris corporativo" que el dueño quiere evitar.
- **Bares:** conservan su color de identidad (`PALETA[]`) cuando están abiertos; cuando están
  cerrados se ven apagados pero **cálidos** (tierra desaturada), no gris frío.
- **Cuadrícula de manzanas/parcelas:** se mantiene la estructura modular actual (edificios sobre
  parcelas, calles en rejilla); es justo la referencia que pide el dueño.
- **Vegetación** como respiro de color: árboles (`--arbol`) y césped (`--cesped/2`) rompen la piedra.

---

## 6. Interiores de bar ➕ [AÑADIDO]

- Cada bar tiene **paleta propia por temática** (los `TEMAS` actuales: Taberna, Neón, Playa, Lujo).
  Ahí SÍ cabe algún tono más frío o saturado (p. ej. Neón), porque es un interior temático, no la
  ciudad.
- **Pero el "chrome" de interfaz NO cambia:** el marco del panel de bar, botones, tipografía, radios,
  sombras y reglas de contraste (§3) son los mismos que en el resto del juego. El tema solo cambia el
  **fondo del interior** (`--barbg`) y el color de acento del bar, nunca las reglas de UI.

---

## 7. Cómo se aplica al código actual (qué cambiará cuando toquemos código) ➕ [AÑADIDO]

> Informativo, para la fase siguiente. **Nada de esto se toca hasta tu aprobación.**

1. **Edificios genéricos gris → tierra** en `dibujarEdificio()` (`imperio-de-bares.html`): el cambio
   de mayor impacto visual.
2. **Añadir aceras** (`--acera`) al render del suelo (`dibujarSuelo()`), distintas del asfalto.
3. **Unificar radios/bordes/sombras** de todos los paneles y botones a los tokens de §3 (hoy hay
   6/7/8/10px mezclados).
4. **Formalizar la escala tipográfica** de §3.4 como variables, en vez de tamaños sueltos.
5. **Estandarizar el estado `:disabled`** en todos los botones (§4.3).
6. Todo esto es **solo estético**: no toca lógica de juego, backend, guardado ni i18n. El texto ya
   sale de `i18n/` (ver CLAUDE.md), así que el rediseño no reescribe copys.

---

## 8. Qué NO cambia 🔒/➕
- 🔒 La fuente (`Press Start 2P`).
- 🔒 Las decisiones de paleta y dirección de §1–2.
- ➕ La estructura de manzanas/parcelas y la cuadrícula de calles.
- ➕ Los emojis como iconografía.
- ➕ El cian como color exclusivo de gemas/premium.
- ➕ La lógica del juego, el backend, el guardado y el sistema i18n (esto es solo piel).

---

## 9. Checklist de coherencia (antes de dar por bueno un cambio estético)
- [ ] ¿Los radios usan `--r-panel` / `--r-control` / `--r-chip` y nada más?
- [ ] ¿Los bordes son `--b-panel` (3px) o `--b-control` (2px), con `--borde` salvo énfasis?
- [ ] ¿Las sombras son duras, sin blur, con el tono de sombra correcto del §3.3?
- [ ] ¿Cada tamaño de texto es uno de la escala de §3.4 (nada intermedio)?
- [ ] ¿Todo texto cumple contraste (crema sobre oscuro, tinta sobre claro; nunca oscuro/oscuro)?
- [ ] ¿Hay como mucho una acción primaria (dorada) por panel?
- [ ] ¿Los botones deshabilitados usan el estilo único de §4.3?
- [ ] ¿Ningún elemento táctil baja de 44×44px?
- [ ] En ciudad: ¿nada de gris frío en fachadas? ¿la luz se siente de tarde?
