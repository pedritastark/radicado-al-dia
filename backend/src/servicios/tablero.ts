import { db } from '../db/index.js';
import type { EstadoCobertura, Fuente } from '../domain/tipos.js';
import { hoyBogota } from '../domain/fechas.js';
import { accesos, agenda, cobertura, eventos, solicitudes } from './consultas.js';
import { procesosDe } from './procesos.js';
import { resumen } from './resumen.js';

export type EstadoFuente = 'ok' | 'parcial' | 'fallo' | 'pendiente' | 'sin_procesos';

// Todo lo que necesita la pantalla, en una sola lectura de la base: no espera a ninguna fuente.
export function tablero(usuarioId: string) {
  const r = resumen(usuarioId);
  const cob = cobertura(usuarioId);
  const novedades = eventos(usuarioId, { soloNoVistos: true, limite: 1000 });
  const acc = accesos(usuarioId);
  const audiencias = agenda(usuarioId);
  const ultima = db.prepare("SELECT resumen, fin FROM corridas WHERE usuario_id = ? AND estado = 'terminada' AND modo != 'agregar' ORDER BY inicio DESC LIMIT 1").get(usuarioId) as any;
  const correo = ultima ? JSON.parse(ultima.resumen).correos ?? null : null;

  const actualizando = (r.ultimaCorrida as any)?.estado === 'corriendo';
  // Sin revisión terminada hoy no se dice "revisado hoy".
  const sinRevisar: EstadoFuente = actualizando ? 'pendiente' : 'fallo';
  const buzon: EstadoFuente = ultima && hoyBogota(new Date(ultima.fin)) === hoyBogota() ? 'ok' : sinRevisar;

  const portal = (id: Fuente, nombre: string, url: string) => {
    const todas = cob.filter((c) => c.fuente === id);
    const filas = todas.filter((c) => c.estado !== 'na');
    const cuenta = (e: EstadoCobertura) => filas.filter((f) => f.estado === e).length;
    const estado: EstadoFuente = !filas.length ? (todas.length || !r.cifras.procesos ? 'sin_procesos' : sinRevisar) : cuenta('ok') === filas.length ? 'ok'
      : cuenta('pend') && actualizando ? 'pendiente' : cuenta('ok') ? 'parcial' : 'fallo';
    return { id, nombre, url, estado, revisados: cuenta('ok'), total: filas.length, sinVer: novedades.filter((n) => n.fuente === id).length };
  };

  return {
    ...r,
    actualizando,
    ultimaActualizacion: ultima?.fin ?? null,
    fuentes: {
      sgde: {
        nombre: 'SGDE', estado: buzon,
        vigentes: acc.filter((a) => a.estado === 'vigente').length, porVencer: r.cifras.accesosPorVencer,
        vencidos: r.cifras.accesosVencidos, sinFecha: acc.filter((a) => a.estado === 'desconocido').length,
      },
      samai: portal('samai', 'SAMAI', 'https://samai.consejodeestado.gov.co/'),
      cpnu: portal('cpnu', 'CPNU', 'https://consultaprocesos.ramajudicial.gov.co/Procesos/NumeroRadicacion'),
      publicaciones: portal('publicaciones', 'Publicaciones Procesales', 'https://publicacionesprocesales.ramajudicial.gov.co/'),
      correo: {
        nombre: 'Correo', estado: buzon, sinVer: novedades.filter((n) => n.fuente === 'correo').length,
        oficiales: correo?.oficiales ?? 0, bloqueados: correo?.bloqueados ?? 0, porTipo: correo?.porTipo ?? {},
      },
    },
    novedades,
    accesos: acc,
    audiencias,
    solicitudes: solicitudes(usuarioId),
    procesos: procesosDe(usuarioId, false).map((p) => ({
      ...p,
      sinVer: novedades.filter((n) => n.radicado === p.radicado).length,
      acceso: acc.filter((a) => a.radicado === p.radicado).sort((a, b) => b.enviado.localeCompare(a.enviado))[0]?.estado ?? 'sin_acceso',
      proximaAudiencia: audiencias.find((a) => a.radicado === p.radicado)?.fechaHora ?? null,
      cobertura: cob.filter((c) => c.radicado === p.radicado && c.estado !== 'na'),
    })),
  };
}
