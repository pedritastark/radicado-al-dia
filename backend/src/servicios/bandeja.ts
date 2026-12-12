import { config } from '../config.js';
import { db } from '../db/index.js';
import { AVISO_LEGAL, type Fuente } from '../domain/tipos.js';
import {
  ETAPAS, FUENTES, accesoB, canalAccesoB, ciudadB, claveActuacion, duracion, fechaIso, finDelDia, jurisdiccionB, modoCorrida, proximaCorrida, tipoNovedadB,
  type EstadoMedioB, type FuenteB, type MedioB,
} from '../domain/bandeja.js';
import { accesos, agenda, cobertura, solicitudes, ultimaCorrida } from './consultas.js';
import { procesosDe } from './procesos.js';

// Respuesta de GET /api/bandeja, con el formato de README.md. El id de un proceso es su radicado.
export function bandeja(usuarioId: string) {
  const u = db.prepare('SELECT correo, nombre FROM usuarios WHERE id = ?').get(usuarioId) as any;
  const ultima = db.prepare("SELECT fin FROM corridas WHERE usuario_id = ? AND estado = 'terminada' AND modo != 'agregar' ORDER BY inicio DESC LIMIT 1").get(usuarioId) as any;
  const anterior = db.prepare('SELECT creado FROM sesiones WHERE usuario_id = ? ORDER BY creado DESC LIMIT 1 OFFSET 1').get(usuarioId) as any;
  const actualizando = (ultimaCorrida(usuarioId) as any)?.estado === 'corriendo';
  const procesos = procesosB(usuarioId);
  const ids = new Set(procesos.map((p) => p.id));
  const reservados = new Set(procesos.filter((p) => p.reserva).map((p) => p.id));
  return {
    aviso: AVISO_LEGAL,
    usuario: { nombre: u.nombre ?? '', correo: u.correo, tarjeta: null },
    actualizando,
    ultimaRevision: anterior?.creado ?? null,
    ultimaSincronizacion: ultima?.fin ?? null,
    proximaCorrida: proximaCorrida(config.programacion.corridas),
    procesos,
    novedades: novedadesB(usuarioId, reservados),
    // Cada registro apunta a un proceso de la lista: los que faltan por confirmar no se envían.
    solicitudes: solicitudesB(usuarioId, reservados).filter((s) => ids.has(s.procesoId)),
    audiencias: audienciasB(usuarioId, reservados).filter((a) => ids.has(a.procesoId)),
    cobertura: coberturaB(usuarioId, procesos.map((p) => p.id), actualizando),
    corridas: corridasB(usuarioId),
  };
}

export function procesosB(usuarioId: string) {
  const extra = new Map((db.prepare('SELECT radicado, ciudad, correo_despacho, acceso_pedido FROM procesos WHERE usuario_id = ?').all(usuarioId) as any[]).map((f) => [f.radicado, f]));
  const acc = accesos(usuarioId);
  return procesosDe(usuarioId).map((p) => {
    const x = extra.get(p.radicado);
    const jurisdiccion = jurisdiccionB(p.radicado, p.despacho);
    // Familia se trata siempre como reservada, aunque la fuente no la marque: puede haber menores.
    const reserva = p.reservado || jurisdiccion === 'Familia';
    const a = acc.filter((y) => y.radicado === p.radicado).sort((m, n) => n.enviado.localeCompare(m.enviado))[0];
    return {
      id: p.radicado,
      radicado: p.radicado,
      despacho: p.despacho ?? 'Despacho por confirmar',
      correoDespacho: x?.correo_despacho ?? '',
      ciudad: ciudadB(p.radicado, x?.ciudad ?? null),
      jurisdiccion,
      clase: reserva ? 'Proceso con reserva' : p.clase ?? '',
      reserva,
      fuente: FUENTES[p.jurisdiccion === 'contencioso' ? 'samai' : 'cpnu'],
      canalAcceso: canalAccesoB(p.radicado),
      acceso: {
        estado: a ? accesoB(a.estado) : 'sin_acceso' as const,
        ...(a?.vence && { vence: finDelDia(a.vence) }),
        ...(a && { compartido: fechaIso(a.enviado) }),
        ...(a?.enlace && { enlace: a.enlace }),
      },
      // Si después del pedido llegó un enlace nuevo, el pedido ya se cumplió.
      solicitudAcceso: (x?.acceso_pedido && !(a && Date.parse(a.enviado) > Date.parse(x.acceso_pedido)) ? x.acceso_pedido : null) as string | null,
    };
  });
}

// Primero la fuente que registra la actuación; las demás van en "tambienEn".
const ORDEN: Fuente[] = ['cpnu', 'samai', 'mock_ce', 'publicaciones', 'correo', 'siugj'];

// La misma actuación en varias fuentes: mismo proceso, misma fecha y mismo tipo. Dos registros de una misma fuente nunca se unen.
function grupos(usuarioId: string): any[][] {
  const filas = db.prepare(`SELECT e.* FROM eventos e JOIN procesos p ON p.usuario_id = e.usuario_id AND p.radicado = e.radicado AND p.confirmado = 1
    WHERE e.usuario_id = ? ORDER BY e.fecha DESC, e.creado DESC, e.id`).all(usuarioId) as any[];
  filas.sort((a, b) => ORDEN.indexOf(a.fuente) - ORDEN.indexOf(b.fuente));
  const porClave = new Map<string, any[][]>();
  const todos: any[][] = [];
  for (const f of filas) {
    const clave = `${f.radicado}|${f.fecha}|${claveActuacion(f.titulo)}`;
    const candidatos = porClave.get(clave) ?? [];
    const g = candidatos.find((x) => !x.some((y) => y.fuente === f.fuente));
    if (g) g.push(f);
    else { const nuevo = [f]; todos.push(nuevo); porClave.set(clave, [...candidatos, nuevo]); }
  }
  return todos.sort((a, b) => b[0].fecha.localeCompare(a[0].fecha));
}

function novedadesB(usuarioId: string, reservados: Set<string>) {
  return grupos(usuarioId).map((g) => {
    const e = g[0];
    const base = {
      id: e.id as string, procesoId: e.radicado as string, fecha: fechaIso(e.fecha), fuente: FUENTES[e.fuente as Fuente],
      url: (e.url_fuente ?? g.find((x) => x.url_fuente)?.url_fuente ?? '') as string,
      // Si ya la revisó en una fuente, que aparezca en otra no la vuelve nueva.
      leida: g.some((x) => x.visto), archivada: g.some((x) => x.archivado),
    };
    if (reservados.has(e.radicado)) {
      return { ...base, tipo: 'Actuación' as const, titulo: 'Proceso con reserva', resumen: 'Proceso con reserva: consulte directamente en el despacho.' };
    }
    const enlaces = g.flatMap((x) => (x.documentos ? JSON.parse(x.documentos) as string[] : []));
    const termino = e.termino_registrado ? JSON.parse(e.termino_registrado) : null;
    const otras = [...new Set(g.slice(1).map((x) => FUENTES[x.fuente as Fuente]))].filter((f) => f !== base.fuente) as FuenteB[];
    return {
      ...base,
      tipo: tipoNovedadB(e.titulo, e.categoria),
      titulo: e.titulo as string,
      resumen: e.titulo as string, // el tipo tal como lo registró la fuente; la anotación no se guarda
      ...(termino && { terminoRegistrado: { inicio: termino.inicio, fin: termino.fin, nota: 'Registrado por el despacho' } }),
      ...(otras.length && { tambienEn: otras }),
      ...((enlaces.length || g.some((x) => x.tiene_documentos)) && {
        documento: { nombre: 'Documento de la actuación', estado: 'enlace' as const, origen: FUENTES[(g.find((x) => x.documentos) ?? e).fuente as Fuente], url: enlaces[0] ?? base.url, enlaces },
      }),
    };
  });
}

// Marca la novedad y sus repeticiones en otras fuentes. Devuelve false si no es de este usuario.
export function marcarNovedad(usuarioId: string, id: string, cambio: { leida?: boolean; archivada?: boolean }): boolean {
  const g = grupos(usuarioId).find((x) => x.some((e) => e.id === id));
  if (!g) return false;
  for (const e of g) {
    if (cambio.leida !== undefined) db.prepare('UPDATE eventos SET visto = ? WHERE id = ? AND usuario_id = ?').run(cambio.leida ? 1 : 0, e.id, usuarioId);
    if (cambio.archivada !== undefined) db.prepare('UPDATE eventos SET archivado = ? WHERE id = ? AND usuario_id = ?').run(cambio.archivada ? 1 : 0, e.id, usuarioId);
  }
  return true;
}

// El mismo memorial puede venir del correo y del Consejo de Estado: con el mismo número es uno solo.
function solicitudesB(usuarioId: string, reservados: Set<string>) {
  const porClave = new Map<string, { radicado: string; numero: string | null; fechas: (string | null)[]; fuentes: Fuente[]; inferida: boolean }>();
  for (const s of solicitudes(usuarioId)) {
    if (reservados.has(s.radicado)) continue;
    const primera = Object.values(s.fechas).sort()[0] ?? '';
    let clave = s.numero ? `${s.radicado}-${s.numero}` : `${s.radicado}-${s.fuente}-${primera}`;
    if (!s.numero) while (porClave.has(clave)) clave += 'x'; // sin número no se unen
    const x = porClave.get(clave) ?? { radicado: s.radicado, numero: s.numero, fechas: ETAPAS.map(() => null), fuentes: [], inferida: false };
    ETAPAS.forEach((e, i) => { const f = s.fechas[e]; if (f && (!x.fechas[i] || f < x.fechas[i]!)) x.fechas[i] = f; });
    x.fuentes.push(s.fuente);
    x.inferida ||= s.inferida;
    porClave.set(clave, x);
  }
  return [...porClave].map(([clave, x]) => {
    const etapa = x.fechas.reduce((m, f, i) => (f ? i : m), 0);
    const principal = x.fuentes.find((f) => f !== 'correo') ?? x.fuentes[0];
    return {
      id: `sol-${clave}`, procesoId: x.radicado, asunto: x.numero ? `Solicitud ${x.numero}` : 'Memorial', etapa,
      historial: x.fechas.slice(0, etapa + 1).map((f) => (f ? fechaIso(f) : null)), // null = la fuente no registró esa etapa
      canal: FUENTES[principal], inferida: x.inferida,
    };
  });
}

function audienciasB(usuarioId: string, reservados: Set<string>) {
  const vistas = new Set<string>();
  return agenda(usuarioId, 365).filter((a) => {
    const clave = `${a.radicado}|${Date.parse(a.fechaHora)}`;
    return vistas.has(clave) ? false : vistas.add(clave);
  }).map((a) => {
    const reserva = reservados.has(a.radicado);
    return {
      id: a.id, procesoId: a.radicado, tipo: reserva ? 'Audiencia' : a.tipo ?? 'Audiencia', fecha: a.fechaHora,
      modalidad: a.enlace ? 'Virtual' as const : 'Sin confirmar' as const,
      lugar: reserva ? 'Proceso con reserva: consulte la citación' : a.enlace ?? 'Consulte la citación', fuente: FUENTES[a.fuente],
    };
  });
}

const SIN_CONSULTA: Partial<Record<MedioB, { estado: EstadoMedioB; nota: string }>> = {
  sgde: { estado: 'na', nota: 'La app no entra al expediente: solo organiza el enlace que llega al correo' },
  od: { estado: 'na', nota: 'No se consulta' }, tyba: { estado: 'na', nota: 'No se consulta' }, j21: { estado: 'na', nota: 'No se consulta' },
};

function coberturaB(usuarioId: string, ids: string[], actualizando: boolean) {
  const filas = cobertura(usuarioId);
  const medio = (radicado: string, fuente: Fuente): { estado: EstadoMedioB; filas?: string; nota?: string } => {
    const f = filas.find((x) => x.radicado === radicado && x.fuente === fuente);
    // Sin fila de control no se dice "sin novedades": no se revisó.
    if (!f || (f.estado === 'pend' && !actualizando)) return actualizando ? { estado: 'pend', nota: 'Revisando' } : { estado: 'fallo', nota: 'Hoy no se revisó' };
    if (f.estado === 'ok') return { estado: 'ok', ...(f.detalle && { filas: f.detalle }) };
    return { estado: f.estado, ...(f.estado === 'fallo' ? { nota: 'Hoy no se revisó' } : f.detalle ? { nota: f.detalle } : {}) };
  };
  return Object.fromEntries(ids.map((r) => [r, { cpnu: medio(r, 'cpnu'), samai: medio(r, 'samai'), pub: medio(r, 'publicaciones'), ...SIN_CONSULTA }]));
}

export function corridasB(usuarioId: string) {
  const { nombre, correo } = db.prepare('SELECT nombre, correo FROM usuarios WHERE id = ?').get(usuarioId) as any;
  const filas = db.prepare("SELECT * FROM corridas WHERE usuario_id = ? AND modo != 'agregar' ORDER BY inicio DESC LIMIT 10").all(usuarioId) as any[];
  return filas.map((c) => {
    const r = c.estado === 'terminada' && c.resumen ? JSON.parse(c.resumen) : {};
    return {
      id: c.id as string, inicio: c.inicio as string, modo: modoCorrida(c.modo, c.inicio), estado: c.estado as string,
      duracion: c.fin ? duracion(c.inicio, c.fin) : '', revisados: r.revisados ?? 0, total: r.procesos ?? 0, fallos: r.fallos ?? 0,
      quien: c.modo === 'programada' ? 'Programada' : nombre ?? correo,
    };
  });
}
