// Fechas en hora de Bogotá. "Hoy" nunca sale de toISOString (eso es UTC).
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });

export const hoyBogota = (d = new Date()) => fmt.format(d); // YYYY-MM-DD

// Día en Bogotá de una fecha con hora. En UTC, lo que llega después de las 7 p. m. quedaría con el día siguiente.
export const diaBogota = (iso: string) => (iso.length === 10 ? iso : hoyBogota(new Date(iso)));

// Fecha de un correo → ISO (o solo el día, si no trae hora). Sin zona horaria se toma la de Bogotá. null = no se entiende.
export function fechaCorreo(s: string): string | null {
  const m = s.trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}:?\d{2})?)?$/i);
  if (m && !m[2]) return m[1];
  const zona = m?.[3]?.replace(/^([+-]\d{2})(\d{2})$/, '$1:$2') ?? '-05:00';
  // "11/12/2026" es 11 de diciembre: Date lo leería como 12 de noviembre.
  if (!m && /^\s*\d{1,2}[/-]\d{1,2}[/-]\d{4}/.test(s)) return normalizarFecha(s);
  const d = new Date(m ? `${m[1]}T${m[2]}${zona}` : s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// "martes, 10 de noviembre de 2026 16:31" o "… 4:31 p. m." → ISO (o solo el día, si no trae hora).
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function fechaLarga(s: string): string | null {
  const m = s.toLowerCase().match(/(\d{1,2}) de ([a-z]+) (?:de |del )?(\d{4})(?:\D{1,12}(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?)?/);
  const mes = m ? MESES.indexOf(m[2].replace('setiembre', 'septiembre')) + 1 : 0;
  if (!m || !mes) return null;
  const dia = `${m[3]}-${String(mes).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (!m[4]) return dia;
  const h = (Number(m[4]) % 12) + (m[6] === 'p' || (!m[6] && Number(m[4]) >= 12) ? 12 : 0);
  return fechaCorreo(`${dia}T${String(h).padStart(2, '0')}:${m[5]}`);
}

export function diasEntre(desde: string, hasta: string): number {
  const a = Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10));
  const b = Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export function sumarDias(dia: string, n: number): string {
  const t = Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10)) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

// dd/mm/aaaa, dd-mm-aaaa o aaaa-mm-dd → aaaa-mm-dd
export function normalizarFecha(s: string): string | null {
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
