import { AVISO_LEGAL } from '../domain/tipos.js';
import { hoyBogota } from '../domain/fechas.js';
import { accesos, agenda, cobertura, eventos, procesosSinAcceso, solicitudes, ultimaCorrida, ultimaTerminada } from './consultas.js';
import { procesosDe } from './procesos.js';

// La vista de "menos de 2 minutos": qué cambió, a qué tiene acceso y qué requiere atención.
// "Requiere atención" es una regla sobre tipos y fechas, no una valoración jurídica.
export function resumen(usuarioId: string) {
  const procesos = procesosDe(usuarioId);
  const nuevos = eventos(usuarioId, { soloNoVistos: true });
  const acc = accesos(usuarioId);
  const cob = cobertura(usuarioId);
  const porRevisar = procesosDe(usuarioId, false).filter((p) => !p.confirmado);

  const porProceso = new Map<string, number>();
  for (const e of nuevos) porProceso.set(e.radicado, (porProceso.get(e.radicado) ?? 0) + 1);

  const conteoCobertura = { ok: 0, fallo: 0, pend: 0, falta: 0, na: 0 } as Record<string, number>;
  for (const f of cob) conteoCobertura[f.estado]++;
  // Revisado = respondieron todas sus fuentes. Con una caída ya no se puede decir que está al día.
  const incompletos = new Set(cob.filter((f) => f.estado === 'fallo' || f.estado === 'pend').map((f) => f.radicado));
  const revisadosHoy = new Set(cob.filter((f) => f.estado === 'ok' && !incompletos.has(f.radicado)).map((f) => f.radicado));

  return {
    hoy: hoyBogota(),
    aviso: AVISO_LEGAL,
    ultimaCorrida: ultimaCorrida(usuarioId),
    avisosRevision: (ultimaTerminada(usuarioId)?.resumen.avisos ?? []) as string[],
    cifras: {
      procesos: procesos.length,
      novedadesSinVer: nuevos.length,
      procesosConNovedades: porProceso.size,
      destacadas: nuevos.filter((e) => e.destacado).length,
      notificadasAUsted: nuevos.filter((e) => e.notificadoAUsted).length,
      accesosPorVencer: acc.filter((a) => a.estado === 'por_vencer').length,
      accesosVencidos: acc.filter((a) => a.estado === 'vencido').length,
      accesosSinAsociar: acc.filter((a) => a.asociacion !== 'confirmada').length,
      audienciasProximos7Dias: agenda(usuarioId, 7).length,
      solicitudesAbiertas: solicitudes(usuarioId).filter((s) => s.etapa !== 'tramitada').length,
      procesosRevisadosHoy: revisadosHoy.size,
      procesosNoRevisadosHoy: procesos.filter((p) => !revisadosHoy.has(p.radicado)).map((p) => p.radicado),
      procesosPorConfirmar: porRevisar.length,
    },
    requiereAtencion: {
      novedades: nuevos.filter((e) => e.destacado).slice(0, 20),
      accesos: acc.filter((a) => a.estado === 'por_vencer' || a.estado === 'vencido'),
      audiencias: agenda(usuarioId, 7),
      procesosSinAcceso: procesosSinAcceso(usuarioId),
    },
    cobertura: conteoCobertura,
  };
}
