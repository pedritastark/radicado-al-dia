// Las fuentes escriben algunos nombres en MAYÚSCULAS. Solo se cambia la forma, nunca las palabras.
const MENORES = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'para', 'con']);
const enMayusculas = (s: string) => s === s.toUpperCase() && /\p{L}/u.test(s);

// "JUZGADO 004 CIVIL DEL CIRCUITO DE BOGOTÁ D.C." → "Juzgado 004 Civil del Circuito de Bogotá D.C."
export function nombreDespacho(nombre: string): string {
  return nombre.split('·').map((x) => x.trim()).filter(Boolean).map((parte) => (!enMayusculas(parte) ? parte
    : parte.replace(/[\p{L}.]+/gu, (p, i: number) => {
      if (/^(?:[IVX]+|(?:\p{L}\.)+)$/u.test(p)) return p; // números romanos y siglas
      const m = p.toLowerCase();
      return i > 0 && MENORES.has(m) ? m : m[0].toUpperCase() + m.slice(1);
    }))).join(' · ');
}

// "ACCIONES POPULARES" → "Acciones populares"
export const enFrase = (s: string) => (enMayusculas(s) ? s[0] + s.slice(1).toLowerCase() : s);
