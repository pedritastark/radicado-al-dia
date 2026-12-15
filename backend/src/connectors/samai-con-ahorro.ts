import { config } from '../config.js';
import { db, ahora } from '../db/index.js';
import { diaBogota, hoyBogota } from '../domain/fechas.js';
import { decidirConCpnu, decidirSinCpnu, type DatosSamai, type Decision } from '../domain/samai-ahorro.js';
import type { Proceso } from '../domain/tipos.js';
import type { ConectorNovedades, ResultadoConsulta } from './tipos.js';
import { cromaSamai } from './croma/samai.js';
import { senalParaSamai } from './cpnu-directo.js';

// SAMAI vía Croma, pero solo cuando hace falta: la CPNU (gratis) avisa si el proceso cambió.
// Lo que no se consulta queda "ok" en la cobertura con el motivo a la vista, y lo ya guardado sigue igual.
export function samaiConAhorro(usuarioId: string): ConectorNovedades {
  return {
    fuente: 'samai',
    nombre: 'SAMAI vía Croma, con la CPNU como detector de cambios',
    aplica: cromaSamai.aplica,

    async consultar(procesos: Proceso[]): Promise<ResultadoConsulta[]> {
      const hoy = hoyBogota();
      const decisiones = new Map<string, Decision & { reservado?: boolean }>();
      for (const p of procesos) {
        const datos = datosDe(usuarioId, p.radicado, hoy);
        const previa = decidirSinCpnu(datos);
        if (previa || !datos.ultimaConsulta) { decisiones.set(p.radicado, previa!); continue; }
        const senal = await senalParaSamai(p.radicado);
        decisiones.set(p.radicado, { ...decidirConCpnu({ ...datos, ultimaConsulta: datos.ultimaConsulta }, senal), reservado: senal.estado === 'ok' && senal.reservado });
      }

      const aConsultar = procesos.filter((p) => decisiones.get(p.radicado)!.consultar);
      const deCroma = new Map((aConsultar.length ? await cromaSamai.consultar(aConsultar) : []).map((r) => [r.radicado, r]));
      const guardar = db.prepare(`INSERT INTO samai_consultas (usuario_id, radicado, ultima) VALUES (?,?,?)
        ON CONFLICT (usuario_id, radicado) DO UPDATE SET ultima = excluded.ultima`);
      for (const r of deCroma.values()) if (r.estado !== 'error') guardar.run(usuarioId, r.radicado, ahora());

      const omitidos = procesos.length - aConsultar.length;
      if (procesos.length) console.log(`SAMAI: ${aConsultar.length} consultados en Croma, ${omitidos} sin consulta (ahorro de ${omitidos * 10} créditos)`);

      return procesos.map((p): ResultadoConsulta => {
        const d = decisiones.get(p.radicado)!;
        const r = deCroma.get(p.radicado);
        if (r) return r;
        return { radicado: p.radicado, estado: 'ok', omitida: true, detalle: d.motivo, actuaciones: [], proceso: d.reservado ? { reservado: true } : {} };
      });
    },
  };
}

function datosDe(usuarioId: string, radicado: string, hoy: string): DatosSamai {
  const fila = db.prepare('SELECT ultima FROM samai_consultas WHERE usuario_id = ? AND radicado = ?').get(usuarioId, radicado) as { ultima: string } | undefined;
  const correoNuevo = Boolean(fila && db.prepare("SELECT 1 FROM eventos WHERE usuario_id = ? AND radicado = ? AND fuente = 'correo' AND creado > ? LIMIT 1")
    .get(usuarioId, radicado, fila.ultima));
  return { hoy, ultimaConsulta: fila ? diaBogota(fila.ultima) : null, correoNuevo, diasMaximo: config.samai.diasMaximoSinConsultar };
}
