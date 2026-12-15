import { config } from '../config.js';
import { db } from '../db/index.js';
import { AVISO_LEGAL, type Fuente } from '../domain/tipos.js';
import {
  ETAPAS, FUENTES, TITULO_RESERVA, accesoB, canalAccesoB, ciudadB, claveActuacion, duracion, esReservado, fechaIso, finDelDia, jurisdiccionB, mismaNotificacion,
  modoCorrida, proximaCorrida, tipoNovedadB,
  type EstadoMedioB, type FuenteB, type HitoB, type MedioB,
} from '../domain/bandeja.js';
import { combinarEnlaces, enlaceParaApi, type EnlaceProvidencia } from '../domain/enlace-providencia.js';
import { hitosProceso, type ActuacionHito } from '../domain/hitos.js';
import { accesos, agenda, cobertura, solicitudes, ultimaCorrida, ultimaTerminada } from './consultas.js';
import { procesosDe } from './procesos.js';
import { decisionesPosteriores } from './memoriales.js';
import { respuestaDeNovedad, respuestasPorEvento } from './gmail.js';

// Respuesta de GET /api/bandeja, con el formato de README.md. El id de un proceso es su radicado.
export function bandeja(usuarioId: string) {
  const u = db.prepare('SELECT correo, nombre FROM usuarios WHERE id = ?').get(usuarioId) as any;
  const ultima = ultimaTerminada(usuarioId);
  // De la bitácora y no de las sesiones: esas se borran al salir o al vencer.
  const anterior = db.prepare("SELECT fecha FROM bitacora WHERE usuario_id = ? AND accion = 'ingreso' ORDER BY id DESC LIMIT 1 OFFSET 1").get(usuarioId) as any;
  const actualizando = (ultimaCorrida(usuarioId) as any)?.estado === 'corriendo';
  const procesos = procesosB(usuarioId);
  const ids = new Set(procesos.map((p) => p.id));
  const reservados = new Set(procesos.filter((p) => p.reserva).map((p) => p.id));
  const ejemplos = new Set((db.prepare(`SELECT radicado FROM procesos WHERE usuario_id = ? AND origenes LIKE '%"ejemplo"%'`)
    .all(usuarioId) as { radicado: string }[]).map((f) => f.radicado));
  return {
    aviso: AVISO_LEGAL,
    usuario: { nombre: u.nombre ?? '', correo: u.correo, tarjeta: null },
    actualizando,
    ultimaRevision: anterior?.fecha ?? null,
    ultimaSincronizacion: ultima?.fin ?? null,
    avisosRevision: (ultima?.resumen.avisos ?? []) as string[],
    proximaCorrida: proximaCorrida(config.programacion.corridas),
    procesos,
    novedades: novedadesB(usuarioId, reservados),
    // Cada registro apunta a un proceso de la lista: los que faltan por confirmar no se envían.
    solicitudes: solicitudesB(usuarioId).filter((s) => ids.has(s.procesoId)),
    audiencias: audienciasB(usuarioId).filter((a) => ids.has(a.procesoId)),
    tareas: tareasB(usuarioId).filter((t) => ids.has(t.procesoId)),
    // Los procesos de ejemplo no se consultan en las fuentes: sin cobertura, la vista Revisión no los lista.
    cobertura: coberturaB(usuarioId, procesos.map((p) => p.id).filter((id) => !ejemplos.has(id)), actualizando),
    corridas: corridasB(usuarioId),
  };
}

export function procesosB(usuarioId: string) {
  const extra = new Map((db.prepare('SELECT radicado, ciudad, correo_despacho, acceso_pedido, destacado FROM procesos WHERE usuario_id = ?').all(usuarioId) as any[]).map((f) => [f.radicado, f]));
  const acc = accesos(usuarioId);
  const hitos = hitosB(usuarioId);
  return procesosDe(usuarioId).map((p) => {
    const x = extra.get(p.radicado);
    const jurisdiccion = jurisdiccionB(p.radicado, p.despacho);
    const reserva = esReservado(p);
    const a = acc.filter((y) => y.radicado === p.radicado).sort((m, n) => n.enviado.localeCompare(m.enviado))[0];
    return {
      id: p.radicado,
      radicado: p.radicado,
      despacho: p.despacho ?? 'Despacho por confirmar',
      correoDespacho: x?.correo_despacho ?? '',
      ciudad: ciudadB(p.radicado, x?.ciudad ?? null),
      jurisdiccion,
      clase: reserva ? TITULO_RESERVA : p.clase ?? '',
      reserva,
      fuente: FUENTES[p.jurisdiccion === 'contencioso' ? 'samai' : 'cpnu'],
      canalAcceso: canalAccesoB(p.radicado),
      acceso: {
        estado: a ? accesoB(a.estado) : 'sin_acceso' as const,
        ...(a?.vence && { vence: finDelDia(a.vence) }),
        ...(a && { compartido: fechaIso(a.enviado) }),
        ...(a?.enlace && { enlace: a.enlace }),
        ...(a && { idAcceso: a.id, registradoPorUsted: a.manual }),
        // Dónde está el expediente: SGDE, OneDrive del juzgado o SAMAI. Sin enlace, se deduce de la jurisdicción.
        sistema: (a?.sistema === 'onedrive' || a?.sistema === 'samai' ? a.sistema : p.jurisdiccion === 'contencioso' ? 'samai' : 'sgde') as 'sgde' | 'onedrive' | 'samai',
      },
      destacado: x?.destacado === 1,
      // Si después del pedido llegó un enlace nuevo, el pedido ya se cumplió.
      solicitudAcceso: (x?.acceso_pedido && !(a && Date.parse(a.enviado) > Date.parse(x.acceso_pedido)) ? x.acceso_pedido : null) as string | null,
      // En qué va: última decisión y "al despacho". Con reserva no se envía.
      ...(!reserva && hitos.get(p.radicado) && { hito: hitos.get(p.radicado)! }),
    };
  });
}

// Solo las actuaciones registradas por las fuentes oficiales: los estados de Publicaciones y los correos no son el registro del proceso.
// En SAMAI la corporación (id "radicado-corporación-secuencia") dice la instancia; en las demás no se sabe.
function hitosB(usuarioId: string) {
  const filas = db.prepare(`SELECT radicado, fuente, id_externo, titulo, fecha, url_fuente, documentos FROM eventos
    WHERE usuario_id = ? AND fuente IN ('cpnu', 'samai', 'mock_ce')`).all(usuarioId) as any[];
  const porRadicado = new Map<string, ActuacionHito[]>();
  for (const f of filas) {
    const enlace = (f.documentos ? (JSON.parse(f.documentos) as string[])[0] : undefined) ?? f.url_fuente ?? undefined;
    const instancia = f.fuente === 'samai' ? String(f.id_externo).split('-')[1] || undefined : undefined;
    const lista = porRadicado.get(f.radicado) ?? [];
    lista.push({ nombre: f.titulo, fecha: String(f.fecha).slice(0, 10), ...(enlace && { enlace }), ...(instancia && { instancia }) });
    porRadicado.set(f.radicado, lista);
  }
  const salida = new Map<string, HitoB>();
  for (const [radicado, acts] of porRadicado) {
    const { ultimaDecision: d, alDespacho: a } = hitosProceso(acts);
    if (!d && !a) continue;
    salida.set(radicado, {
      ...(d && { ultimaDecision: { ...d, fecha: fechaIso(d.fecha) } }),
      ...(a && { alDespacho: { desde: fechaIso(a.desde), dias: a.dias } }),
    });
  }
  return salida;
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
  return unirNotificaciones(todos).sort((a, b) => b[0].fecha.localeCompare(a[0].fecha));
}

// El correo de notificación se une a la actuación que notifica: mismo proceso y mismo día.
// Solo si hay un único correo y una única actuación posibles; ante la duda quedan separados.
function unirNotificaciones(todos: any[][]): any[][] {
  const esCorreo = (g: any[]) => g[0].fuente === 'correo' && g[0].categoria === 'estado_notificacion';
  const parejas = todos.filter(esCorreo).map((c) => ({
    c, posibles: todos.filter((g) => g[0].fuente !== 'correo' && g[0].radicado === c[0].radicado && g[0].fecha === c[0].fecha && mismaNotificacion(c[0].titulo, g[0].titulo)),
  }));
  const unidos = new Set<any[]>();
  for (const { c, posibles } of parejas) {
    if (posibles.length !== 1 || parejas.filter((x) => x.posibles.includes(posibles[0])).length !== 1) continue;
    posibles[0].push(...c);
    unidos.add(c);
  }
  return todos.filter((g) => !unidos.has(g));
}

function novedadesB(usuarioId: string, reservados: Set<string>) {
  const respuestas = respuestasPorEvento(usuarioId); // correos con respuesta de trámite (borradores que el abogado envía)
  return grupos(usuarioId).map((g) => {
    const e = g[0];
    // Si ya la revisó en una fuente, que aparezca en otra no la vuelve nueva. El correo sí: es un aviso dirigido al abogado.
    const oficiales = g.filter((x) => x.fuente !== 'correo');
    const marcada = (campo: 'visto' | 'archivado') =>
      (!oficiales.length || oficiales.some((x) => x[campo])) && g.every((x) => x.fuente !== 'correo' || x[campo]);
    const base = {
      id: e.id as string, procesoId: e.radicado as string, fecha: fechaIso(e.fecha), fuente: FUENTES[e.fuente as Fuente],
      url: (e.url_fuente ?? g.find((x) => x.url_fuente)?.url_fuente ?? '') as string,
      leida: marcada('visto'), archivada: marcada('archivado'),
      // El despacho la dirigió al abogado: correo de notificación o anotación de SAMAI con su nombre.
      paraTi: g.some((x) => x.notificado_a_usted === 1),
    };
    if (reservados.has(e.radicado)) {
      // El enlace de un correo puede ser el de la sala de audiencia; el del expediente va en "acceso".
      return { ...base, ...(e.fuente === 'correo' && { url: '' }), tipo: 'Actuación' as const, titulo: TITULO_RESERVA, resumen: 'Proceso con reserva: consulte directamente en el despacho.' };
    }
    const enlaces = g.flatMap((x) => (x.documentos ? JSON.parse(x.documentos) as string[] : []));
    const termino = e.termino_registrado ? JSON.parse(e.termino_registrado) : null;
    // Se envía aparte: si el aviso se unió a la actuación oficial, "url" es la de esa fuente.
    const enlaceCorreo = g.find((x) => x.fuente === 'correo' && x.categoria === 'estado_notificacion' && x.url_fuente)?.url_fuente as string | undefined;
    const otras = [...new Set(g.slice(1).map((x) => FUENTES[x.fuente as Fuente]))].filter((f) => f !== base.fuente) as FuenteB[];
    // Decisión: el estado que la notificó y el PDF de la providencia, de la fuente que mejor los dé (CPNU o Publicaciones).
    const enlace = g.filter((x) => x.enlace_notificacion)
      .reduce<EnlaceProvidencia | null>((m, x) => combinarEnlaces(m, JSON.parse(x.enlace_notificacion)), null);
    return {
      ...base,
      tipo: tipoNovedadB(e.titulo, e.categoria),
      titulo: e.titulo as string,
      resumen: e.titulo as string, // el tipo tal como lo registró la fuente; la anotación no se guarda
      ...(termino && { terminoRegistrado: { inicio: termino.inicio, fin: termino.fin, nota: 'Registrado por el despacho' } }),
      ...(enlaceCorreo && { enlaceCorreo }),
      ...(otras.length && { tambienEn: otras }),
      ...(enlace && enlaceParaApi(enlace)),
      ...respuestaDeNovedad(respuestas, g),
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
function solicitudesB(usuarioId: string) {
  const porClave = new Map<string, { radicado: string; numero: string | null; fechas: (string | null)[]; fuentes: Fuente[]; inferida: boolean; idOrigen?: string | null }>();
  for (const s of solicitudes(usuarioId)) {
    const primera = Object.values(s.fechas).sort()[0] ?? '';
    let clave = s.numero ? `${s.radicado}-${s.numero}` : `${s.radicado}-${s.fuente}-${primera}`;
    if (!s.numero) while (porClave.has(clave)) clave += 'x'; // sin número no se unen
    const x = porClave.get(clave) ?? { radicado: s.radicado, numero: s.numero, fechas: ETAPAS.map(() => null), fuentes: [], inferida: false };
    ETAPAS.forEach((e, i) => { const f = s.fechas[e]; if (f && (!x.fechas[i] || f < x.fechas[i]!)) x.fechas[i] = f; });
    x.fuentes.push(s.fuente);
    x.inferida ||= s.inferida;
    x.idOrigen ||= s.idOrigen;
    porClave.set(clave, x);
  }
  const decisiones = decisionesPosteriores(usuarioId, [...porClave.values()].map((x) => ({ radicado: x.radicado, idOrigen: x.idOrigen ?? null, desde: x.fechas.find(Boolean)?.slice(0, 10) ?? null })));
  return [...porClave].map(([clave, x], i) => {
    const etapa = x.fechas.reduce((m, f, i) => (f ? i : m), 0);
    const principal = x.fuentes.find((f) => f !== 'correo') ?? x.fuentes[0];
    return {
      id: `sol-${clave}`, procesoId: x.radicado, asunto: x.numero ? (/^\d/.test(x.numero) ? `Solicitud ${x.numero}` : x.numero) : 'Memorial', etapa,
      historial: x.fechas.slice(0, etapa + 1).map((f) => (f ? fechaIso(f) : null)), // null = la fuente no registró esa etapa
      canal: FUENTES[principal], inferida: x.inferida,
      ...(decisiones[i] && { decisionesPosteriores: decisiones[i] }), // opcional: ausente si no hay con qué ubicar el memorial
    };
  });
}

export const ESTADOS_TAREA = ['pendiente', 'en_curso', 'cumplida', 'descartada'] as const;
export type EstadoTarea = (typeof ESTADOS_TAREA)[number];
/** Estado operativo en que una tarea deja el proceso, según lo declara el abogado. */
export const TIPOS_TAREA = ['notificado', 'impulso', 'despacho', 'secretaria', 'cerrado'] as const;

function tareasB(usuarioId: string) {
  return (db.prepare('SELECT * FROM tareas WHERE usuario_id = ? ORDER BY creada DESC').all(usuarioId) as any[]).map((t) => ({
    id: t.id as string, procesoId: t.radicado as string, titulo: t.titulo as string, tipo: (t.tipo ?? null) as (typeof TIPOS_TAREA)[number] | null, nota: (t.nota ?? null) as string | null,
    vence: (t.vence ?? null) as string | null, estado: t.estado as EstadoTarea, creada: t.creada as string, actualizada: t.actualizada as string,
    historial: JSON.parse(t.historial) as { estado: EstadoTarea | 'editada'; fecha: string }[],
  }));
}

function audienciasB(usuarioId: string) {
  const vistas = new Set<string>();
  return agenda(usuarioId, 365).filter((a) => {
    const clave = `${a.radicado}|${Date.parse(a.fechaHora)}`;
    return vistas.has(clave) ? false : vistas.add(clave);
  }).map((a) => ({
    id: a.id, procesoId: a.radicado, tipo: a.tipo ?? 'Audiencia', fecha: a.fechaHora,
    modalidad: a.enlace ? 'Virtual' as const : a.lugar ? 'Presencial' as const : 'Sin confirmar' as const,
    lugar: a.enlace ?? a.lugar ?? 'Consulte la citación', fuente: FUENTES[a.fuente],
  }));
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
  // La API del Consejo de Estado comparte casilla con SAMAI: si falló, la casilla no puede quedar como revisada.
  const samai = (radicado: string) => {
    const s = medio(radicado, 'samai');
    if (s.estado === 'pend' || !filas.some((x) => x.radicado === radicado && x.fuente === 'mock_ce' && x.estado === 'fallo')) return s;
    return { ...s, estado: 'fallo' as const, nota: `La API del Consejo de Estado hoy no se revisó${s.estado === 'ok' ? '. SAMAI sí respondió' : s.estado === 'fallo' ? ', ni SAMAI' : ''}` };
  };
  return Object.fromEntries(ids.map((r) => [r, { cpnu: medio(r, 'cpnu'), samai: samai(r), pub: medio(r, 'publicaciones'), ...SIN_CONSULTA }]));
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
