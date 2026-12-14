import type { Proceso } from '../../domain/tipos.js';
import type { Actuacion, ConectorNovedades, ResultadoConsulta } from '../tipos.js';
import { NoEncontrado } from '../tipos.js';
import { croma } from './cliente.js';

export const cromaSamai: ConectorNovedades = {
  fuente: 'samai',
  nombre: 'SAMAI vía Croma',
  aplica: (p) => p.jurisdiccion === 'contencioso',

  async consultar(procesos: Proceso[]): Promise<ResultadoConsulta[]> {
    const salida: ResultadoConsulta[] = [];
    for (const p of procesos) {
      try {
        // La corporación se deja vacía: Croma la deduce del radicado (00 donde se radicó, 01+ instancia superior).
        const d = await croma.llamar<any>('samai_actions', { registration_number: p.radicado, per_page: 50, cache: false });
        if (!d?.found) { salida.push({ radicado: p.radicado, estado: 'no_encontrado' }); continue; }
        const urlProceso = d.process?.official_url ?? null;
        const actuaciones: Actuacion[] = (d.actions ?? []).map((a: any) => ({
          // La secuencia se repite entre procesos: sin el radicado, una actuación taparía a la de otro proceso.
          idExterno: `${p.radicado}-${d.corporacion ?? ''}-${a.sequence}`,
          orden: Number(a.sequence ?? 0),
          fecha: String(a.action_date ?? '').slice(0, 10),
          tipo: String(a.action_type ?? '').trim(),
          anotacion: a.note ?? null,
          urlFuente: urlProceso,
          tieneDocumentos: Number(a.attachments ?? 0) > 0,
          consecutivo: a.sequence != null && Number.isFinite(Number(a.sequence)) ? Number(a.sequence) : null,
          instancia: String(d.corporacion ?? ''),
        }));
        salida.push({
          radicado: p.radicado,
          estado: 'ok',
          proceso: {
            despacho: d.details?.court ? `${d.details.court} · ${d.details.office ?? ''}`.trim() : null,
            clase: d.process?.clase ?? null,
            reservado: Boolean(d.process?.is_private),
            ultimaActuacion: d.last_action_date ?? null,
            urlFuente: urlProceso,
            urlExpediente: d.details?.documents_url ?? null,
          },
          actuaciones,
        });
      } catch (e) {
        if (e instanceof NoEncontrado) salida.push({ radicado: p.radicado, estado: 'no_encontrado' });
        else salida.push({ radicado: p.radicado, estado: 'error', detalle: String(e) });
      }
    }
    return salida;
  },
};
