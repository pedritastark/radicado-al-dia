import { config } from '../../config.js';
import type { Proceso } from '../../domain/tipos.js';
import type { Actuacion, ConectorNovedades, ResultadoConsulta } from '../tipos.js';
import { croma } from './cliente.js';

// Consulta pública oficial: el enlace que se muestra junto a cada novedad.
const URL_CPNU = 'https://consultaprocesos.ramajudicial.gov.co/Procesos/NumeroRadicacion';

export const cromaCpnu: ConectorNovedades = {
  fuente: 'cpnu',
  nombre: 'CPNU vía Croma',
  // Todo lo que no es contencioso. Los laborales de SIUGJ también se intentan: si la CPNU no los tiene, se confirma la ruta.
  aplica: (p) => p.jurisdiccion !== 'contencioso',

  async consultar(procesos: Proceso[]): Promise<ResultadoConsulta[]> {
    const salida: ResultadoConsulta[] = [];
    for (let i = 0; i < procesos.length; i += config.croma.tamanoLote) {
      const lote = procesos.slice(i, i + config.croma.tamanoLote).map((p) => p.radicado);
      let respuesta;
      try { respuesta = await croma.lotePorRadicado(lote); }
      catch (e) { for (const r of lote) salida.push({ radicado: r, estado: 'error', detalle: String(e) }); continue; }

      for (const item of respuesta) {
        if (item.error) { salida.push({ radicado: item.radicado, estado: 'error', detalle: item.error }); continue; }
        const d = item.data;
        if (!d?.found) { salida.push({ radicado: item.radicado, estado: 'no_encontrado' }); continue; }
        // Croma puede devolver varios registros del mismo radicado (sistema viejo y nuevo): se usan todos.
        const caso = d.cases?.find((c: any) => c.id === d.primary_case?.id) ?? d.cases?.[0] ?? {};
        const actuaciones: Actuacion[] = (d.actions ?? []).map((a: any) => ({
          idExterno: String(a.id),
          orden: Number(a.sequence ?? 0),
          fecha: String(a.action_date ?? '').slice(0, 10),
          tipo: String(a.action_type ?? '').trim(),
          anotacion: a.note ?? null,
          urlFuente: URL_CPNU,
          tieneDocumentos: Boolean(a.has_documents),
          terminoRegistrado: a.start_date || a.end_date ? { inicio: a.start_date ?? null, fin: a.end_date ?? null } : null,
          // sequence coincide con consActuacion; Croma trae las del registro principal.
          consecutivo: a.sequence != null && Number.isFinite(Number(a.sequence)) ? Number(a.sequence) : null,
          instancia: caso.id != null ? String(caso.id) : null,
        }));
        salida.push({
          radicado: item.radicado,
          estado: 'ok',
          proceso: {
            despacho: caso.court?.trim() ?? null,
            codigoDespacho: caso.court_code ?? null,
            clase: caso.proceeding_class ?? null,
            reservado: Boolean(caso.is_private),
            ultimaActuacion: caso.last_action_date ?? null,
            urlFuente: URL_CPNU,
          },
          actuaciones,
        });
      }
    }
    return salida;
  },
};
