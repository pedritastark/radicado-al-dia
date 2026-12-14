import { config } from '../config.js';
import { db, nuevoId, ahora, registrar } from '../db/index.js';
import { parsear } from '../domain/radicado.js';
import { diaBogota, hoyBogota, sumarDias } from '../domain/fechas.js';
import type { CategoriaEvento } from '../domain/tipos.js';
import { leerCarpeta, type CorreoCrudo } from './leer.js';
import { verificarRemitente } from './verificar.js';
import { clasificarCorreo, type TipoCorreo } from './clasificar.js';
import { extraer } from './extraer.js';
import { enlaceNotificacion, enlacePrincipal, enlaceSala } from './enlaces.js';
import { datosOriginales } from './reenvio.js';
import { asegurarProceso } from '../servicios/procesos.js';
import { guardarAudiencia, guardarEvento } from '../servicios/novedades.js';
import { iaDisponible, IaNoDisponible, modeloClaude, type ModeloJson } from '../connectors/claude.js';
import { esReservado } from '../domain/bandeja.js';
import { enlaceGmail, leerGmail, marcarLectura, PermisoRetirado } from './gmail.js';
import { leerCorreoConIa, type LecturaIa } from './ia.js';
import type { TipoMensaje } from './respuestas.js';

export interface ResumenCorreos {
  leidos: number;
  sinDestinatario: number; // no dicen a quién van dirigidos: no se asignan a nadie
  ilegibles: number; // dañados: se saltan y se avisa, sin detener la revisión
  oficiales: number;
  bloqueados: { idMensaje: string; dominio: string; asunto: string }[];
  porTipo: Partial<Record<TipoCorreo, number>>;
  enlacesTotales: number;
  enlacesAsociados: number;
  // Gmail conectado: null = no se leyó (no hay buzón, o no tiene revisión automática y esto es una corrida).
  gmail?: { estado: 'ok' | 'fallo' | 'sin_permiso'; leidos: number; aviso?: string } | null;
  leidosConIa?: number;
}

export interface OpcionesBuzon {
  // 'ahora': "Buscar ahora" o recién conectado (sirve el token en memoria). 'corrida': solo con revisión automática.
  gmail?: 'ahora' | 'corrida' | 'no';
  modelo?: ModeloJson | null; // las pruebas pasan uno simulado; por omisión, Claude si hay clave
}

// Un correo se lee con IA una sola vez; por corrida, como mucho estos (cada lectura tarda y cuesta).
const MAXIMO_IA_POR_CORRIDA = 10;

// Dos lecturas del mismo buzón a la vez (corrida y "Buscar ahora") repetirían los acuses: van en fila.
const enCurso = new Map<string, Promise<unknown>>();
export function procesarBuzon(usuarioId: string, opciones: OpcionesBuzon = {}): Promise<ResumenCorreos> {
  const antes = enCurso.get(usuarioId) ?? Promise.resolve();
  const esta = antes.catch(() => {}).then(() => procesarBuzonYa(usuarioId, opciones));
  enCurso.set(usuarioId, esta);
  esta.finally(() => { if (enCurso.get(usuarioId) === esta) enCurso.delete(usuarioId); }).catch(() => {});
  return esta;
}
export const leyendoBuzon = (usuarioId: string) => enCurso.has(usuarioId);

// Pipeline del buzón: filtrar → verificar → clasificar → extraer → (IA si las reglas no alcanzan) → guardar metadatos
// → descartar el cuerpo. Dos fuentes: la carpeta (demo) y el Gmail conectado (solo lectura).
async function procesarBuzonYa(usuarioId: string, opciones: OpcionesBuzon): Promise<ResumenCorreos> {
  // La carpeta puede tener correos de varios abogados: cada uno solo ve los dirigidos a su dirección.
  const { correo, nombre } = db.prepare('SELECT correo, nombre FROM usuarios WHERE id = ?').get(usuarioId) as { correo: string; nombre: string | null };
  const { correos: deCarpeta, ilegibles } = await leerCarpeta(config.correo.carpeta);
  const todos = deCarpeta.filter((c) => c.destinatarios.includes(correo));
  let gmail: ResumenCorreos['gmail'] = null;
  let propias = new Set([correo]);
  let ilegiblesGmail = 0;
  if (opciones.gmail !== 'no') {
    // Si Gmail falla, la carpeta y las demás fuentes se procesan igual: se avisa y se sigue.
    try {
      const l = await leerGmail(usuarioId, opciones.gmail ?? 'corrida');
      if (l) {
        // En Gmail vale el correo con que entró y el de la cuenta conectada.
        propias = new Set([correo, l.cuenta]);
        todos.push(...l.correos.filter((c) => c.destinatarios.some((d) => propias.has(d))));
        ilegiblesGmail = l.ilegibles;
        gmail = { estado: 'ok', leidos: l.correos.length };
        marcarLectura(usuarioId);
      }
    } catch (e) {
      const retirado = e instanceof PermisoRetirado;
      console.error('Gmail:', e instanceof Error ? e.message : 'error');
      gmail = {
        estado: retirado ? 'sin_permiso' : 'fallo', leidos: 0,
        aviso: retirado ? 'Gmail retiró el permiso de lectura: conecte de nuevo su buzón para seguir revisándolo.'
          : 'Gmail no respondió: pueden faltar expedientes, citaciones y notificaciones de su buzón. Conviene revisarlo directamente.',
      };
    }
  }
  const correos = todos;
  // Los acuses se rehacen en cada corrida, porque se vuelve a leer todo el buzón.
  db.prepare("DELETE FROM solicitudes WHERE usuario_id = ? AND fuente = 'correo'").run(usuarioId);
  const r: ResumenCorreos = { leidos: correos.length, sinDestinatario: deCarpeta.filter((c) => !c.destinatarios.length).length, ilegibles: ilegibles + ilegiblesGmail, oficiales: 0, bloqueados: [], porTipo: {}, enlacesTotales: 0, enlacesAsociados: 0, gmail, leidosConIa: 0 };
  const modelo = opciones.modelo !== undefined ? opciones.modelo : iaDisponible() ? modeloClaude : null;
  const ia = { modelo, quedan: MAXIMO_IA_POR_CORRIDA, nombres: nombre ? [nombre] : [] };

  for (const c of correos) {
    try { await procesarCorreo(usuarioId, c, r, propias, ia); } catch { r.ilegibles++; }
  }
  registrar(usuarioId, 'procesar_buzon', { leidos: r.leidos, oficiales: r.oficiales, bloqueados: r.bloqueados.length, ilegibles: r.ilegibles, gmail: gmail?.estado ?? null, conIa: r.leidosConIa });
  return r;
}

interface ContextoIa { modelo: ModeloJson | null; quedan: number; nombres: string[] }

async function procesarCorreo(usuarioId: string, c: CorreoCrudo, r: ResumenCorreos, propias: Set<string>, ia: ContextoIa) {
  const original = datosOriginales(c);
  // Lo que la abogada se reenvió desde su propia cuenta vale por quien mandó el original.
  const reenvioPropio = propias.has(c.remitente) && original.remitente !== c.remitente;
  const v = await verificarRemitente(reenvioPropio ? original.remitente : c.remitente);
  if (!v.oficial || c.sinAutenticar) {
    // No se abre: ni adjuntos ni enlaces. Solo se registra que se bloqueó.
    r.bloqueados.push({ idMensaje: c.idMensaje, dominio: v.dominio, asunto: c.asunto.slice(0, 80) });
    return;
  }
  r.oficiales++;
  const tipo = clasificarCorreo({ ...c, ...original });
  r.porTipo[tipo] = (r.porTipo[tipo] ?? 0) + 1;
  const x = extraer(c);
  const enlace = enlacePrincipal(c.enlaces);
  const radicado = x.radicados[0] ?? null;
  if (radicado) asegurarProceso(usuarioId, radicado, 'correo');

  if (tipo === 'expediente_sgde' || tipo === 'expediente_onedrive' || tipo === 'acceso_samai') {
    r.enlacesTotales++;
    const info = radicado ? parsear(radicado) : null;
    const asociacion = !radicado ? 'sin_radicado'
      : v.codigoDespacho && info && v.codigoDespacho !== info.codigoDespacho ? 'revisar' : 'confirmada';
    if (asociacion === 'confirmada') r.enlacesAsociados++;
    db.prepare(`INSERT OR IGNORE INTO accesos (id, usuario_id, radicado, sistema, despacho, codigo_despacho, remitente_dominio,
      remitente_verificado, enviado, vence, enlace, clave_recibida, asociacion, id_mensaje)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      nuevoId(), usuarioId, radicado,
      tipo === 'expediente_onedrive' ? 'onedrive' : tipo === 'acceso_samai' ? 'samai' : 'sgde',
      v.despacho, v.codigoDespacho ?? info?.codigoDespacho ?? null, v.dominio, v.enDirectorio ? 1 : 0,
      c.fecha, x.vence, enlace, x.claveRecibida ? 1 : 0, asociacion, c.idMensaje,
    );
    if (radicado) {
      novedadDeCorreo(usuarioId, radicado, c, 'Expediente compartido', 'otro', enlace);
      anotarMensaje(usuarioId, c, { radicado, idEvento: c.idMensaje, remitente: original.remitente, tipo: 'expediente_compartido' });
    }
  } else if (tipo === 'citacion_audiencia' && radicado) {
    const sala = enlaceSala(c.enlaces);
    // Sin fecha y hora claras no va a la agenda, pero el aviso no se pierde.
    if (x.fechaHora) guardarAudiencia(usuarioId, { radicado, fechaHora: x.fechaHora, tipo: tipoAudiencia(c.asunto), enlace: sala, fuente: 'correo', idExterno: c.idMensaje });
    novedadDeCorreo(usuarioId, radicado, c, 'Citación a audiencia', 'audiencia', sala ?? enlaceNotificacion(c.enlaces, radicado));
    anotarMensaje(usuarioId, c, { radicado, idEvento: c.idMensaje, remitente: original.remitente, tipo: 'citacion_audiencia', audiencia: x.fechaHora, conSala: Boolean(sala) });
  } else if (tipo === 'acuse_memorial' && radicado) {
    db.prepare(`INSERT INTO solicitudes (id, usuario_id, radicado, numero, etapa, fechas, fuente, actualizado)
      VALUES (?,?,?,?,?,?,?,?)`).run(nuevoId(), usuarioId, radicado, x.numeroSolicitud, 'recibida',
      JSON.stringify({ recibida: diaBogota(c.fecha) }), 'correo', ahora());
    anotarMensaje(usuarioId, c, { radicado, idEvento: null, remitente: original.remitente, tipo: 'acuse' });
  } else if (radicado && tipo.startsWith('notificacion')) {
    const idExterno = x.numeroNotificacion ? `${radicado}#${x.numeroNotificacion}` : c.idMensaje;
    anotarMensaje(usuarioId, c, { radicado, idEvento: idExterno, remitente: original.remitente, tipo: 'notificacion_providencia' });
    guardarEvento(usuarioId, {
      radicado, fuente: 'correo', idExterno,
      tipo: tituloNotificacion(tipo, original.asunto, x.actoNotificado),
      fecha: diaBogota(original.fecha), urlFuente: enlaceNotificacion(c.enlaces, radicado), forzarCategoria: 'estado_notificacion',
      notificadoAUsted: true,
    });
  } else if (radicado && tipo === 'otro_oficial') {
    await leerConIa(usuarioId, c, radicado, original.remitente, ia, r);
  }
  // El cuerpo (c.texto) se descarta aquí: no se guarda en ninguna tabla.
}

// Lo mínimo para ofrecer respuestas de trámite: tipo, fechas, radicado y la dirección oficial que lo envió.
function anotarMensaje(usuarioId: string, c: CorreoCrudo, m: { radicado: string; idEvento: string | null; remitente: string; tipo: TipoMensaje; pideAlgo?: boolean; leidoIa?: boolean; audiencia?: string | null; conSala?: boolean }) {
  const dominio = m.remitente.split('@')[1] ?? '';
  const oficial = config.correo.dominiosOficiales.some((d) => dominio === d || dominio.endsWith('.' + d));
  db.prepare(`INSERT INTO mensajes_correo (usuario_id, id_mensaje, origen, radicado, id_evento, remitente, tipo, pide_algo, leido_ia, fecha, audiencia, con_sala)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT (usuario_id, id_mensaje) DO UPDATE SET radicado = excluded.radicado, id_evento = excluded.id_evento, remitente = excluded.remitente,
      tipo = excluded.tipo, pide_algo = excluded.pide_algo, leido_ia = excluded.leido_ia, fecha = excluded.fecha, audiencia = excluded.audiencia, con_sala = excluded.con_sala`)
    .run(usuarioId, c.idMensaje, c.origen ?? 'carpeta', m.radicado, m.idEvento, oficial ? m.remitente : null, m.tipo, m.pideAlgo ? 1 : 0, m.leidoIa ? 1 : 0,
      c.fecha, m.audiencia ?? null, m.conSala ? 1 : 0);
}

const TITULOS_IA: Record<TipoMensaje, { titulo: string; categoria: CategoriaEvento } | null> = {
  citacion_audiencia: { titulo: 'Citación a audiencia', categoria: 'audiencia' },
  expediente_compartido: { titulo: 'Expediente compartido', categoria: 'otro' },
  notificacion_providencia: { titulo: 'Notificación por correo', categoria: 'estado_notificacion' },
  requerimiento: { titulo: 'Requerimiento del despacho por correo', categoria: 'otro' },
  acuse: { titulo: 'Acuse de recibo del despacho', categoria: 'otro' },
  otro: null,
};
export const ROTULO_IA = 'Leído con IA: verifica en la fuente';

// Correo oficial que las reglas no reconocen: el modelo dice de qué trata y propone audiencias (nunca entran solas
// a la agenda). Una sola lectura por correo (lecturas_ia). Sin IA en procesos con reserva.
async function leerConIa(usuarioId: string, c: CorreoCrudo, radicado: string, remitente: string, ia: ContextoIa, r: ResumenCorreos) {
  const base = { radicado, idEvento: null, remitente, tipo: 'otro' as TipoMensaje };
  const p = db.prepare('SELECT despacho, reservado FROM procesos WHERE usuario_id = ? AND radicado = ?').get(usuarioId, radicado) as { despacho: string | null; reservado: number } | undefined;
  const reservado = !p || esReservado({ radicado, despacho: p.despacho, reservado: Boolean(p.reservado) });
  const yaLeido = db.prepare("SELECT 1 FROM lecturas_ia WHERE usuario_id = ? AND origen = 'correo' AND origen_id = ?").get(usuarioId, c.idMensaje);
  if (yaLeido) return; // lo que dejó la primera lectura ya está guardado
  if (reservado || !ia.modelo || ia.quedan <= 0) { anotarMensaje(usuarioId, c, base); return; }
  ia.quedan--;
  const dia = diaBogota(c.fecha);
  let l: LecturaIa;
  try {
    l = await leerCorreoConIa(ia.modelo, c, dia, ia.nombres);
  } catch (e) {
    // Sin respuesta del modelo no se anota la lectura: se intenta en la próxima corrida. No se insiste en esta.
    if (!(e instanceof IaNoDisponible)) throw e;
    ia.quedan = 0;
    anotarMensaje(usuarioId, c, base);
    return;
  }
  r.leidosConIa = (r.leidosConIa ?? 0) + 1;
  const fuenteUrl = c.origen === 'gmail' ? enlaceGmail(c.idMensaje) : null;
  const propuesta = db.prepare(`INSERT OR IGNORE INTO propuestas_audiencia (id, usuario_id, radicado, origen, origen_id, tipo, fecha_hora, modalidad, enlace, fuente_url, creado)
    VALUES (?,?,?,'correo',?,?,?,?,?,?,?)`);
  for (const a of l.propuestas) propuesta.run(nuevoId(), usuarioId, radicado, c.idMensaje, a.tipo, a.fechaHora, a.modalidad, a.enlace, fuenteUrl, ahora());
  db.prepare("INSERT OR IGNORE INTO lecturas_ia (usuario_id, origen, origen_id, resultado, creado) VALUES (?, 'correo', ?, ?, ?)")
    .run(usuarioId, c.idMensaje, l.propuestas.length ? 'ok' : 'sin_citaciones', ahora());
  // La novedad dice el tipo (lista cerrada) con el rótulo de IA; nunca el asunto ni el texto.
  const t = TITULOS_IA[l.tipo] ?? (l.pideAlgo ? { titulo: 'Correo del despacho que pide una respuesta', categoria: 'otro' as CategoriaEvento } : null);
  const audiencia = l.propuestas[0];
  if (t) {
    const titulo = `${t.titulo}${l.pideAlgo && l.tipo !== 'otro' ? ' (pide una respuesta)' : ''} · ${ROTULO_IA}`;
    // Una notificación lleva a la página oficial que trae el correo (enlaceCorreo); lo demás, al correo en Gmail.
    const oficial = enlaceNotificacion(c.enlaces, radicado);
    novedadDeCorreo(usuarioId, radicado, c, titulo, t.categoria, t.categoria === 'estado_notificacion' ? oficial : fuenteUrl ?? oficial);
  }
  anotarMensaje(usuarioId, c, {
    ...base, idEvento: t ? c.idMensaje : null, tipo: l.tipo, pideAlgo: l.pideAlgo, leidoIa: true,
    audiencia: audiencia?.fechaHora ?? null, conSala: Boolean(audiencia?.enlace),
  });
}

// Lo que llegó hace más de 7 días entra como visto, igual que el historial de las demás fuentes.
function novedadDeCorreo(usuarioId: string, radicado: string, c: CorreoCrudo, tipo: string, forzarCategoria: CategoriaEvento, enlace: string | null) {
  const fecha = diaBogota(c.fecha);
  guardarEvento(usuarioId, {
    radicado, fuente: 'correo', idExterno: c.idMensaje, tipo, fecha, urlFuente: enlace, forzarCategoria,
    notificadoAUsted: true, visto: fecha < sumarDias(hoyBogota(), -7),
  });
}

// Los asuntos pueden traer nombres de las partes: se guarda solo el tipo reconocido, nunca el asunto.
const AUDIENCIAS: [RegExp, string][] = [
  [/inicial/i, 'Audiencia inicial'],
  [/instrucci[oó]n y juzgamiento/i, 'Audiencia de instrucción y juzgamiento'],
  [/pruebas/i, 'Audiencia de pruebas'],
  [/conciliaci[oó]n/i, 'Audiencia de conciliación'],
  [/alegaciones/i, 'Audiencia de alegaciones'],
  [/medidas? cautelar/i, 'Audiencia de medida cautelar'],
  [/remate/i, 'Audiencia de remate'],
];
const tipoAudiencia = (asunto: string) => AUDIENCIAS.find(([re]) => re.test(asunto))?.[1] ?? 'Audiencia';
// SIUGJ está fuera del alcance del reto: su notificación se muestra como un correo del despacho, sin nombrar el sistema.
const SISTEMAS: Partial<Record<TipoCorreo, string>> = { notificacion_samai: 'SAMAI', notificacion_tyba: 'Justicia XXI', notificacion_despacho: 'despacho' };
const ACTO = /\b(auto|sentencia|providencia|fallo|estado|traslado)\b/i;
function tituloNotificacion(tipo: TipoCorreo, asunto: string, actoNotificado: string) {
  const sistema = SISTEMAS[tipo];
  const que = (asunto.match(ACTO) ?? actoNotificado.match(ACTO))?.[0].toLowerCase();
  return `Notificación${que ? ` de ${que}` : ''} por correo${sistema ? ` (${sistema})` : ''}`;
}
