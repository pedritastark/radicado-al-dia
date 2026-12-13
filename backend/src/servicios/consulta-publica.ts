import { db } from '../db/index.js';
import { datosBasicos, type DatosBasicosCpnu } from '../connectors/cpnu-directo.js';
import { urlBusqueda } from '../connectors/publicaciones.js';
import { hoyBogota, sumarDias } from '../domain/fechas.js';
import { jurisdiccion, parsear } from '../domain/radicado.js';

// Página pública por radicado (sin sesión). Un directorio de enlaces a fuentes oficiales más lo básico de la CPNU.
// No guarda nada ni lo asocia a nadie, no usa Croma (créditos) y respeta la reserva.
// Contra el uso masivo: caché de 6 horas por radicado y límite de consultas nuevas por IP y en total.
const CACHE_MS = 6 * 60 * 60_000;
const POR_IP_HORA = 15;
const TOTAL_HORA = 300;
const ESPERA_CPNU_MS = 15_000;

const cache = new Map<string, { hasta: number; cpnu: DatosBasicosCpnu }>();
const usos = new Map<string, number[]>();
let total: number[] = [];

const ultimaHora = (xs: number[]) => xs.filter((t) => t > Date.now() - 3_600_000);

export class LimiteConsultas extends Error {}

const NOMBRE_JURISDICCION = { ordinaria: 'Jurisdicción ordinaria', contencioso: 'Contencioso administrativo', laboral_siugj: 'Laboral' } as const;

export async function consultaPublica(texto: string, ip: string) {
  const info = parsear(texto);
  if (!info) return null;
  const j = jurisdiccion(info);

  // Datos básicos de la CPNU (caché o consulta nueva, con límite).
  let cpnu: DatosBasicosCpnu | null = null;
  let cpnuError: string | null = null;
  const guardado = cache.get(info.radicado);
  if (guardado && guardado.hasta > Date.now()) cpnu = guardado.cpnu;
  else {
    const mias = ultimaHora(usos.get(ip) ?? []);
    total = ultimaHora(total);
    if (mias.length >= POR_IP_HORA || total.length >= TOTAL_HORA) throw new LimiteConsultas('Hiciste muchas consultas seguidas. Intenta de nuevo en un rato.');
    usos.set(ip, [...mias, Date.now()]);
    total.push(Date.now());
    try {
      cpnu = await Promise.race([
        datosBasicos(info.radicado),
        new Promise<never>((_, no) => setTimeout(() => no(new Error('tiempo')), ESPERA_CPNU_MS)),
      ]);
      cache.set(info.radicado, { hasta: Date.now() + CACHE_MS, cpnu });
    } catch {
      cpnuError = 'La CPNU no respondió en este momento. Los enlaces de abajo siguen sirviendo.';
    }
  }
  const reservado = Boolean(cpnu?.reservado);

  // Correo y ciudad del despacho: solo si ya están en el directorio guardado (no se consulta a Croma).
  const dir = db.prepare("SELECT correo_despacho AS correo, ciudad FROM procesos WHERE codigo_despacho = ? AND correo_despacho IS NOT NULL AND correo_despacho != '' LIMIT 1")
    .get(info.codigoDespacho) as { correo: string; ciudad: string | null } | undefined;

  const hoy = hoyBogota();
  const enlaces: { fuente: string; titulo: string; detalle: string; url: string; copiarRadicado?: boolean }[] = [
    {
      fuente: 'CPNU', titulo: 'Consulta de Procesos Nacional Unificada',
      detalle: 'Actuaciones del proceso. Pega el radicado en la búsqueda por número de radicación.',
      url: 'https://consultaprocesos.ramajudicial.gov.co/Procesos/NumeroRadicacion', copiarRadicado: true,
    },
  ];
  if (j === 'contencioso') enlaces.push({
    fuente: 'SAMAI', titulo: 'Proceso en SAMAI (Consejo de Estado)',
    detalle: 'Actuaciones, providencias y estados. Si el proceso subió de instancia, búscalo también por radicado en SAMAI.',
    url: `https://samai.consejodeestado.gov.co/Vistas/Casos/list_procesos.aspx?guid=${info.radicado}${info.radicado.slice(0, 7)}`,
  });
  if (!reservado && j !== 'contencioso') enlaces.push({
    fuente: 'Publicaciones Procesales', titulo: 'Estados y autos del despacho',
    detalle: `Lo que publicó el despacho ${info.codigoDespacho} en los últimos 15 días.`,
    url: urlBusqueda(info.codigoDespacho, sumarDias(hoy, -15), hoy, 1),
  });

  return {
    radicado: info.radicado,
    jurisdiccion: NOMBRE_JURISDICCION[j],
    codigoDespacho: info.codigoDespacho,
    anio: info.anio,
    instancia: info.instancia,
    reservado,
    cpnu: reservado ? { encontrado: true } : cpnu && { ...cpnu, reservado: undefined },
    cpnuError,
    despacho: dir && !reservado ? { correo: dir.correo, ciudad: dir.ciudad } : null,
    enlaces,
    aviso: 'Información pública tomada de las fuentes oficiales. Es informativa: no reemplaza la notificación judicial ni calcula términos.',
  };
}
