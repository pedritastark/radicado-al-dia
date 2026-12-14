import { db } from '../db/index.js';
import { claveActuacion, esReservado, FUENTES } from '../domain/bandeja.js';
import { diaBogota, hoyBogota } from '../domain/fechas.js';
import { diasDeVentana, diasHastaEstado, mediana, MUESTRA_MINIMA, promedio, type ActuacionPar } from '../domain/metricas.js';
import type { Fuente } from '../domain/tipos.js';
import { procesosDe } from './procesos.js';

// GET /api/metricas: "Fuentes y despachos" en la vista de Revisión. Solo lectura y solo de los procesos del usuario.
// Todo sale de lo que ya se guarda en SQLite: corridas (resumen por fuente y segundos) y eventos (tipo y fecha).
// Es informativo: no es una medición oficial de los despachos ni un pronóstico.

export const AVISO_METRICAS = 'Cifras informativas calculadas con lo que LitiGO ha visto de tus procesos. No son una medición oficial de los despachos ni de las fuentes.';

const PORTALES: Fuente[] = ['cpnu', 'samai', 'publicaciones'];
// Fuentes que registran actuaciones. Publicaciones repite los estados de la CPNU y el correo notifica: no se cuentan dos veces.
const REGISTRAN: Fuente[] = ['cpnu', 'samai', 'mock_ce'];
const DIAS_ACTUACIONES = 14;

export interface VentanaFuente {
  corridas: number; // revisiones (corridas) que consultaron la fuente
  consultas: number; // consultas por proceso
  respondieron: number; // la fuente contestó, tuviera o no el radicado
  porcentaje: number | null; // null = no hubo consultas
}

export interface MetricaFuente {
  fuente: Fuente;
  nombre: string;
  ultimos7: VentanaFuente;
  ultimos30: VentanaFuente;
  // Lo que tardó la fuente en cada revisión (todos sus procesos), en los últimos 30 días. null = no se ha guardado.
  segundosPorRevision: { mediana: number; promedio: number; muestras: number } | null;
}

export interface MetricaDespacho {
  despacho: string;
  codigo: string | null;
  pares: number; // decisiones con su fijación en estado
  medianaDias: number;
  minDias: number;
  maxDias: number;
  pocosDatos: boolean; // menos de MUESTRA_MINIMA pares
}

export interface Metricas {
  aviso: string;
  fuentes: MetricaFuente[];
  actuacionesPorDia: { fecha: string; total: number }[];
  despachos: MetricaDespacho[];
  despachosSinDatos: number; // despachos del usuario sin ningún par decisión-estado
  muestraMinima: number;
}

interface ResumenFuente { ok?: number; fallo?: number; na?: number }

function porFuente(usuarioId: string, hoy: string): MetricaFuente[] {
  const desde = (dias: number) => new Date(Date.parse(`${hoy}T05:00:00Z`) - (dias - 1) * 86_400_000).toISOString();
  const filas = (db.prepare("SELECT inicio, resumen FROM corridas WHERE usuario_id = ? AND estado = 'terminada' AND inicio >= ?")
    .all(usuarioId, desde(30)) as { inicio: string; resumen: string | null }[])
    .flatMap((c) => {
      try {
        const r = JSON.parse(c.resumen ?? '');
        return r && typeof r === 'object' ? [{ inicio: c.inicio, porFuente: (r.porFuente ?? {}) as Record<string, ResumenFuente>, segundos: (r.segundos ?? {}) as Record<string, number> }] : [];
      } catch {
        return [];
      }
    });

  const ventana = (fuente: Fuente, dias: number): VentanaFuente => {
    const limite = desde(dias);
    const v = { corridas: 0, consultas: 0, respondieron: 0 };
    for (const c of filas.filter((x) => x.inicio >= limite)) {
      const f = c.porFuente[fuente];
      const n = (f?.ok ?? 0) + (f?.na ?? 0) + (f?.fallo ?? 0);
      if (!n) continue;
      v.corridas++;
      v.consultas += n;
      v.respondieron += (f?.ok ?? 0) + (f?.na ?? 0);
    }
    return { ...v, porcentaje: v.consultas ? Math.round((v.respondieron / v.consultas) * 100) : null };
  };

  return PORTALES.map((fuente) => {
    const tiempos = filas.map((c) => c.segundos[fuente]).filter((s): s is number => typeof s === 'number' && s >= 0);
    return {
      fuente,
      nombre: FUENTES[fuente],
      ultimos7: ventana(fuente, 7),
      ultimos30: ventana(fuente, 30),
      segundosPorRevision: tiempos.length ? { mediana: Math.round(mediana(tiempos)!), promedio: Math.round(promedio(tiempos)!), muestras: tiempos.length } : null,
    };
  });
}

export function metricas(usuarioId: string): Metricas {
  const hoy = hoyBogota();
  const procesos = procesosDe(usuarioId);
  const mios = new Map(procesos.map((p) => [p.radicado, p]));
  const marcas = REGISTRAN.map(() => '?').join(',');
  const eventos = (db.prepare(`SELECT radicado, fuente, titulo, fecha, termino_registrado FROM eventos WHERE usuario_id = ? AND fuente IN (${marcas})`)
    .all(usuarioId, ...REGISTRAN) as { radicado: string; fuente: string; titulo: string; fecha: string; termino_registrado: string | null }[])
    .filter((e) => mios.has(e.radicado));

  // Actuaciones por su fecha oficial. La misma actuación en dos fuentes cuenta una vez.
  const dias = diasDeVentana(hoy, DIAS_ACTUACIONES);
  const vistas = new Set<string>();
  const porDia = new Map(dias.map((d) => [d, 0]));
  for (const e of eventos) {
    const dia = diaBogota(e.fecha);
    const clave = `${e.radicado}|${dia}|${claveActuacion(e.titulo)}`;
    if (!porDia.has(dia) || vistas.has(clave)) continue;
    vistas.add(clave);
    porDia.set(dia, porDia.get(dia)! + 1);
  }

  // Días entre decisión y estado, por despacho. Los procesos con reserva no entran: su tipo de actuación no se usa.
  const pares = diasHastaEstado(eventos
    .filter((e) => !esReservado(mios.get(e.radicado)!))
    .map((e): ActuacionPar => {
      let inicio: string | null = null;
      try {
        inicio = e.termino_registrado ? (JSON.parse(e.termino_registrado).inicio ?? null) : null;
      } catch { /* sin término registrado */ }
      return { radicado: e.radicado, fuente: e.fuente, titulo: e.titulo, fecha: diaBogota(e.fecha), inicioTermino: inicio && diaBogota(inicio) };
    }));
  const porDespacho = new Map<string, { despacho: string; codigo: string | null; dias: number[] }>();
  for (const par of pares) {
    const p = mios.get(par.radicado)!;
    const k = p.codigoDespacho ?? p.despacho ?? p.radicado.slice(0, 12);
    const g = porDespacho.get(k) ?? { despacho: p.despacho ?? 'Despacho por confirmar', codigo: p.codigoDespacho, dias: [] };
    g.dias.push(par.dias);
    porDespacho.set(k, g);
  }
  const despachos = [...porDespacho.values()]
    .map((g) => ({
      despacho: g.despacho, codigo: g.codigo, pares: g.dias.length, medianaDias: mediana(g.dias)!,
      minDias: Math.min(...g.dias), maxDias: Math.max(...g.dias), pocosDatos: g.dias.length < MUESTRA_MINIMA,
    }))
    .sort((a, b) => b.pares - a.pares || a.despacho.localeCompare(b.despacho));
  const todos = new Set(procesos.map((p) => p.codigoDespacho ?? p.despacho ?? p.radicado.slice(0, 12)));

  return {
    aviso: AVISO_METRICAS,
    fuentes: porFuente(usuarioId, hoy),
    actuacionesPorDia: dias.map((fecha) => ({ fecha, total: porDia.get(fecha)! })),
    despachos,
    despachosSinDatos: [...todos].filter((k) => !porDespacho.has(k)).length,
    muestraMinima: MUESTRA_MINIMA,
  };
}
