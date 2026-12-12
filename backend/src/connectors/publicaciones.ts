import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { db, ahora } from '../db/index.js';
import { diasEntre, hoyBogota, sumarDias } from '../domain/fechas.js';
import { armarPublicacion, leerDocumentos, leerLista, menciona, sinIdentificar, type Publicacion, type PublicacionLista } from '../domain/publicaciones.js';
import type { Proceso } from '../domain/tipos.js';
import type { Actuacion, ConectorNovedades, ResultadoConsulta } from './tipos.js';
import { esperar } from './tipos.js';

// Publicaciones Procesales no tiene API: se lee la página pública, por despacho y fechas.
// Uso moderado: una petición a la vez, con pausa, y cada publicación se abre una sola vez (queda en la tabla publicaciones).
const { portal, pausaMs, diasAtras, maxPaginas, esperaMaximaMs } = config.publicaciones;
const NS = 'co_com_avanti_efectosProcesales_PublicacionesEfectosProcesalesPortletV2_INSTANCE_BIyXQFHVaYaq';

async function pagina(url: string): Promise<string> {
  let ultimo = '';
  for (let intento = 1; intento <= 2; intento++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(esperaMaximaMs) });
      const html = await r.text();
      await esperar(pausaMs);
      if (r.ok) return html;
      ultimo = `HTTP ${r.status}`;
      if (r.status !== 429 && r.status < 500) break; // un bloqueo no se insiste
    } catch (e) { ultimo = String(e); }
    if (intento < 2) await esperar(10_000);
  }
  throw new Error(`Publicaciones Procesales: ${ultimo}`);
}

function urlBusqueda(despacho: string, desde: string, hasta: string, numero: number): string {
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
  const completa = armarPublicacion(p, leerDocumentos(await pagina(p.url), portal));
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
    if (docs.length) return docs.map((d) => ({ ...base, idExterno: `${d.url}#${p.radicado}`, fecha: pub.fecha, tipo: d.titulo, urlFuente: d.url, documentos: [d.url] }));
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
    for (const [despacho, suyos] of porDespacho) {
      try {
        const publicaciones = await publicacionesDe(despacho);
        for (const p of suyos) {
          const actuaciones = novedadesDe(p, publicaciones);
          const detalle = `Publicaciones del despacho en ${diasAtras} días: ${publicaciones.length}. Para revisar: ${actuaciones.length}.`;
          salida.push({ radicado: p.radicado, estado: 'ok', proceso: {}, actuaciones, detalle });
        }
      } catch (e) {
        for (const p of suyos) salida.push({ radicado: p.radicado, estado: 'error', detalle: e instanceof Error ? e.message : String(e) });
      }
    }
    return salida;
  },
};
