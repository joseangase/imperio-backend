// Filtro BÁSICO de palabrotas para texto entre usuarios (muro del clan, nombres de clan).
// ⚠️ Es una primera barrera, NO moderación completa: la política real (lista definitiva,
// idiomas, revisión de reportes/ocultos, sanciones) la decide el DUEÑO antes de activar el
// muro (flags.muroClanActivo, apagado por defecto). Ver ARQUITECTURA-CLANES.md §5.
//
// Estrategia: normalizar (minúsculas, sin acentos, leetspeak básico, letras repetidas
// colapsadas, sin separadores) y buscar las palabras como SUBCADENA de la forma normalizada.
// Lista corta y flagrante a propósito: mejor pocos falsos positivos que un filtro "listillo".

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '€': 'e' };

// es/en, flagrantes. El dueño puede ampliar la lista (o sustituirla) al fijar su política.
const PALABRAS = [
  'puta', 'puto', 'polla', 'coño', 'gilipollas', 'maricon', 'cabron', 'joder', 'mierda',
  'follar', 'zorra', 'subnormal', 'retrasado', 'nazi', 'hitler',
  'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'nigger', 'faggot', 'retard', 'whore', 'dick',
];

export function normalizarTexto(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')     // sin acentos
    .replace(/[0134570@$€]/g, (ch) => LEET[ch] || ch)      // leetspeak básico
    .replace(/(.)\1{2,}/g, '$1$1')                         // "putaaaa" → "putaa"
    .replace(/[^a-zñ]/g, '');                              // fuera separadores/signos
}

export function contieneInapropiado(texto) {
  const norm = normalizarTexto(texto);
  const normSinDobles = norm.replace(/(.)\1+/g, '$1');     // "puuta" → "puta"
  return PALABRAS.some((p) => norm.includes(p) || normSinDobles.includes(p));
}
