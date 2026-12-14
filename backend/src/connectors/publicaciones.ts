import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { db, ahora } from '../db/index.js';
import { diasEntre, hoyBogota, sumarDias } from '../domain/fechas.js';
import { armarPublicacion, leerDatosEstado, leerDocumentos, leerLista, menciona, sinIdentificar, type Publicacion, type PublicacionLista } from '../domain/publicaciones.js';
import type { Proceso } from '../domain/tipos.js';
import { esDecision } from '../domain/enlace-providencia.js';
import type { Actuacion, ConectorNovedades, ResultadoConsulta } from './tipos.js';
import { esperar } from './tipos.js';

// Publicaciones Procesales no tiene API: se lee la página pública, por despacho y fechas.
// Uso moderado: una petición a la vez, con pausa, y cada publicación se abre una sola vez (queda en la tabla publicaciones).
const { portal, pausaMs, diasAtras, maxPaginas, esperaMaximaMs, topeCorridaMs, despachosCaidos } = config.publicaciones;

// El portal no contestó (caído o saturado): distinto de un despacho con datos raros.
class SinServicio extends Error {}
// Momento en que se acaba el tiempo de la corrida actual: ninguna petición nueva sale después.
let limite = Infinity;
const NS = 'co_com_avanti_efectosProcesales_PublicacionesEfectosProcesalesPortletV2_INSTANCE_BIyXQFHVaYaq';

async function pagina(url: string): Promise<string> {
  let ultimo = '';
  for (let intento = 1; intento <= 2; intento++) {
    if (Date.now() >= limite) throw new SinServicio('Publicaciones Procesales: se acabó el tiempo de la revisión');
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(esperaMaximaMs) });
      const html = await r.text();
      await esperar(pausaMs);
      if (r.ok) return html;
      ultimo = `HTTP ${r.status}`;
      if (r.status !== 429 && r.status < 500) throw new Error(`Publicaciones Procesales: ${ultimo}`); // un bloqueo no se insiste
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Publicaciones Procesales:')) throw e;
      ultimo = e instanceof Error && e.name === 'TimeoutError' ? 'no respondió a tiempo' : 'sin conexión';
    }
    if (intento < 2) await esperar(5_000);
  }
  throw new SinServicio(`Publicaciones Procesales: ${ultimo}`);
}

export function urlBusqueda(despacho: string, desde: string, hasta: string, numero: number): string {
  const u = new URL(portal);
  for (const [k, v] of Object.entries({ p_p_id: NS, p_p_lifecycle: '0', p_p_state: 'normal', p_p_mode: 'view' })) u.searchParams.set(k, v);
  const filtros = {
    action: 'busqueda', fechaInicio: desde, fechaFin: hasta, idDepto: despacho.slice(0, 2), idMuni: despacho.slice(0, 5),
    idEntidad: despacho.slice(5, 7), idEspecialidad: despacho.slice(7, 9), idDespacho: despacho, cur: String(numero),
  };
  for (const [k, v] of Object.entries(filtros)) u.searchParams.set(`_${NS}_${k}`, v);
  return u.href;
}

async function detalle(p: PublicacionLista, despacho: string): Promise<Publicacion> {
  const guardada = db.prepare('SELECT datos FROM publicaciones WHERE id = ?').get(p.id) as { datos: string } | undefined;
  // Los despachos a veces agregan archivos después: las de los últimos 3 días se vuelven a abrir.
  if (guardada && diasEntre(p.fecha, hoyBogota()) > 3) return JSON.parse(guardada.datos);
  // La misma página trae los archivos y el número y la fecha del estado: ninguna petición más.
  const html = await pagina(p.url);
  const completa = armarPublicacion(p, leerDocumentos(html, portal), leerDatosEstado(html));
  db.prepare('INSERT OR REPLACE INTO publicaciones (id, despacho, fecha, datos, leida) VALUES (?,?,?,?,?)')
    .run(p.id, despacho, p.fecha, JSON.stringify(completa), ahora());
  return completa;
}

async function publicacionesDe(despacho: string): Promise<Publicacion[]> {
  if (config.modoDatos === 'fixtures') {
    const f = join(config.carpetaFixtures, 'publicaciones', `${despacho}.json`);
    return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).publicaciones.map((p: any) => armarPublicacion(p, p.docs)) : [];
  }
  const hoy = hoyBogota();
  const lista = new Map<string, PublicacionLista>();
  let paginas = 1;
  for (let n = 1; n <= paginas; n++) {
    const r = leerLista(await pagina(urlBusqueda(despacho, sumarDias(hoy, -diasAtras), hoy, n)));
    if (r.paginas > maxPaginas) throw new Error(`Publicaciones Procesales: demasiadas publicaciones (${r.paginas} páginas)`);
    paginas = r.paginas;
    for (const p of r.publicaciones) {
      // Si no dice el despacho se conserva: la búsqueda ya iba filtrada. Solo es una falla si dice otro.
      if (p.despacho && p.despacho !== despacho) throw new Error('Publicaciones Procesales: el portal devolvió otro despacho');
      lista.set(p.id, p);
    }
  }
  const salida: Publicacion[] = [];
  for (const p of lista.values()) salida.push(await detalle(p, despacho));
  return salida;
}

function novedadesDe(p: Proceso, publicaciones: Publicacion[]): Actuacion[] {
  const base = { orden: 0, anotacion: null, tieneDocumentos: true };
  return publicaciones.flatMap((pub): Actuacion[] => {
    const docs = pub.docs.filter((d) => menciona(d.refs, p.radicado));
    if (docs.length) return docs.map((d) => ({
      ...base, idExterno: `${d.url}#${p.radicado}`, fecha: pub.fecha, tipo: d.titulo, urlFuente: d.url, documentos: [d.url],
      // Una decisión publicada en un estado: ese estado la notificó y el archivo es su providencia.
      ...(pub.esEstado && esDecision(d.titulo) && {
        enlace: {
          estado: { fecha: pub.fechaEstado ?? pub.fecha, ...(pub.numero && { numero: pub.numero }), enlace: pub.url, publicado: true },
          providencia: { fecha: pub.fecha, enlace: d.url, fuente: 'publicaciones' as const },
        },
      }),
    }));
    if (menciona(pub.refs, p.radicado)) return [{ ...base, idExterno: `${pub.id}#${p.radicado}`, fecha: pub.fecha, tipo: pub.tipo || 'Publicación del despacho', urlFuente: pub.url }];
    if (sinIdentificar(pub)) return [{ ...base, idExterno: `${pub.id}#${p.radicado}`, fecha: pub.fecha, tipo: 'Estado del despacho sin número de proceso: revíselo', urlFuente: pub.url }];
    return [];
  });
}

export const publicacionesProcesales: ConectorNovedades = {
  fuente: 'publicaciones',
  nombre: 'Publicaciones Procesales',
  aplica: (p) => p.jurisdiccion !== 'contencioso' && !p.reservado,

  async consultar(procesos: Proceso[]): Promise<ResultadoConsulta[]> {
    const porDespacho = new Map<string, Proceso[]>();
    for (const p of procesos) {
      const d = p.codigoDespacho ?? p.radicado.slice(0, 12); // el despacho actual, si la CPNU dice que cambió
      porDespacho.set(d, [...(porDespacho.get(d) ?? []), p]);
    }
    const salida: ResultadoConsulta[] = [];
    limite = Date.now() + topeCorridaMs;
    let caidos = 0;
    for (const [despacho, suyos] of porDespacho) {
      // Portal caído o tiempo agotado: los despachos que faltan quedan "hoy no se revisó", sin más peticiones.
      if (caidos >= despachosCaidos || Date.now() >= limite) {
        const motivo = caidos >= despachosCaidos ? 'Publicaciones Procesales no respondió: hoy no se revisó' : 'No alcanzó el tiempo de la revisión: hoy no se revisó';
        for (const p of suyos) salida.push({ radicado: p.radicado, estado: 'error', detalle: motivo });
        continue;
      }
      try {
        const publicaciones = await publicacionesDe(despacho);
        for (const p of suyos) {
          const actuaciones = novedadesDe(p, publicaciones);
          const detalle = `Publicaciones del despacho en ${diasAtras} días: ${publicaciones.length}. Para revisar: ${actuaciones.length}.`;
          salida.push({ radicado: p.radicado, estado: 'ok', proceso: {}, actuaciones, detalle, publicaciones });
        }
        caidos = 0;
      } catch (e) {
        caidos = e instanceof SinServicio ? caidos + 1 : 0;
        for (const p of suyos) salida.push({ radicado: p.radicado, estado: 'error', detalle: e instanceof Error ? e.message : String(e) });
      }
    }
    limite = Infinity;
    return salida;
  },
};
