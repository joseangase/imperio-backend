/* Genera los iconos y el splash PLACEHOLDER de la app, sin dependencias (PNG escrito a mano
   con node:zlib). Son provisionales hasta que el dueño entregue el arte final: una jarra de
   cerveza pixel-art sobre el fondo oscuro de la interfaz (#191410), con la paleta de ESTETICA.md.

   Uso:  node scripts/generar-iconos.mjs
   Salida: web/iconos/*.png y web/splash/splash-2732.png

   Tamaños generados y para qué sirve cada uno:
   - icono-192.png           → PWA (manifest, mínimo requerido por Android/Chrome)
   - icono-512.png           → PWA (manifest) y ficha de Google Play (que pide 512×512)
   - icono-512-maskable.png  → PWA "maskable" (Android lo recorta en círculo/squircle:
                                el dibujo va con margen extra para no perder nada al recortar)
   - icono-1024.png          → App Store (Apple pide 1024×1024 sin transparencia)
   - apple-touch-180.png     → iOS "añadir a pantalla de inicio" (apple-touch-icon)
   - favicon-32.png          → pestaña del navegador
   - splash-2732.png         → pantalla de carga universal de Capacitor (2732×2732; se recorta
                                al centro en cada dispositivo) */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

/* ---------- escritor PNG mínimo (RGBA 8 bits, sin filtros) ---------- */
const TABLA_CRC = (() => { const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff;
  for (const b of buf) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0; }
function chunk(tipo, datos) {
  const len = Buffer.alloc(4); len.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([len, cuerpo, crc]); }
function png(ancho, alto, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  const filas = Buffer.alloc((ancho * 4 + 1) * alto);
  for (let y = 0; y < alto; y++) {
    filas[y * (ancho * 4 + 1)] = 0; // filtro 0 (ninguno)
    rgba.copy(filas, y * (ancho * 4 + 1) + 1, y * ancho * 4, (y + 1) * ancho * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(filas)), chunk('IEND', Buffer.alloc(0)),
  ]); }

/* ---------- lienzo simple ---------- */
function lienzo(ancho, alto, colorFondo) {
  const buf = Buffer.alloc(ancho * alto * 4);
  const px = (x, y, [r, g, b, a = 255]) => { if (x < 0 || y < 0 || x >= ancho || y >= alto) return;
    const i = (y * ancho + x) * 4; buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a; };
  const rect = (x, y, w, h, c) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) px(xx, yy, c); };
  rect(0, 0, ancho, alto, colorFondo);
  return { buf, rect, ancho, alto }; }
const hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255]; };

/* Paleta (ESTETICA.md §2) */
const FONDO = hex('#191410'), ORO = hex('#e8b84b'), CREMA = hex('#f2e9d8'),
      OSCURO = hex('#a97f1e'), BORDE = hex('#332a22');

/* Jarra de cerveza pixel-art en una rejilla lógica de 16×16, dibujada con rects escalados.
   `margen` = fracción del lienzo que queda vacía alrededor (los maskable necesitan más). */
function dibujarJarra(c, margen) {
  const zona = Math.floor(c.ancho * (1 - margen * 2));
  const esc = Math.max(1, Math.floor(zona / 16));
  const off = Math.floor((c.ancho - esc * 16) / 2);
  const R = (gx, gy, gw, gh, col) => c.rect(off + gx * esc, off + gy * esc, gw * esc, gh * esc, col);
  R(3, 2, 8, 2, CREMA);           // espuma
  R(2, 3, 1, 1, CREMA); R(11, 3, 1, 1, CREMA);
  R(3, 4, 8, 9, ORO);             // cuerpo
  R(3, 11, 8, 2, OSCURO);         // base más oscura
  R(4, 5, 1, 6, CREMA);           // brillo
  R(11, 5, 2, 1, ORO); R(12, 6, 1, 4, ORO); R(11, 10, 2, 1, ORO); // asa
  R(3, 13, 8, 1, BORDE);          // sombra
}

function generar(nombre, tam, margen, carpeta = 'web/iconos') {
  const c = lienzo(tam, tam, FONDO);
  dibujarJarra(c, margen);
  const ruta = join(RAIZ, carpeta, nombre);
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, png(tam, tam, c.buf));
  console.log(`✔ ${carpeta}/${nombre} (${tam}×${tam})`);
}

generar('icono-192.png', 192, 0.08);
generar('icono-512.png', 512, 0.08);
generar('icono-512-maskable.png', 512, 0.20); // zona segura maskable: ~60% central
generar('icono-1024.png', 1024, 0.08);
generar('apple-touch-180.png', 180, 0.08);
generar('favicon-32.png', 32, 0.02);
generar('splash-2732.png', 2732, 0.38, 'web/splash'); // logo pequeño centrado sobre fondo liso

console.log('\nIconos PLACEHOLDER generados. Sustituir por el arte final antes de publicar.');
