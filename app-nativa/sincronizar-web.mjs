/* Copia la versión web del juego (../web) a www/ — el webDir que empaqueta Capacitor — y crea
   www/index.html (Capacitor y las tiendas esperan index.html como entrada; el juego se llama
   imperio-de-bares.html y NO se renombra para no romper la web ni el PWA).

   Uso:  npm run sincronizar   (luego `npx cap sync` para volcarlo a android/ e ios/)

   La versión web queda intacta: www/ es una copia desechable (está en .gitignore). */
import { cpSync, rmSync, copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const ORIGEN = join(AQUI, '..', 'web');
const DESTINO = join(AQUI, 'www');

if (!existsSync(ORIGEN)) { console.error('No existe ../web — ¿repo incompleto?'); process.exit(1); }
rmSync(DESTINO, { recursive: true, force: true });
mkdirSync(DESTINO, { recursive: true });
cpSync(ORIGEN, DESTINO, { recursive: true });
copyFileSync(join(DESTINO, 'imperio-de-bares.html'), join(DESTINO, 'index.html'));
console.log('✔ web/ copiada a www/ (con index.html). Ahora: npx cap sync');
