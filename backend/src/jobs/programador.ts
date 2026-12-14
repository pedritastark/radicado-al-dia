import cron from 'node-cron';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { ejecutarCorrida } from '../servicios/sync.js';
import { correoDiarioDisponible, enviarResumenes } from '../servicios/correo-diario.js';

// Corrida completa a las 8:30 y reintentos a las 10:45 y 1:45, de lunes a viernes, hora de Bogotá.
export function iniciarProgramador() {
  // En la demo del jurado no hay revisiones por horario: cada juez revisa con "Revisar ahora" o al agregar un proceso.
  if (config.jurado.activo) return;
  for (const expr of config.programacion.corridas) {
    cron.schedule(expr, async () => {
      const usuarios = db.prepare('SELECT id FROM usuarios').all() as { id: string }[];
      for (const u of usuarios) {
        try { await ejecutarCorrida(u.id, 'programada'); }
        catch (e) { console.error(`Corrida de ${u.id} falló:`, e); }
      }
    }, { timezone: config.programacion.zona });
  }

  // Resumen diario por correo (9:15 a. m., lunes a viernes, después de la revisión de las 8:30), solo a quien lo activó. Sin SMTP no se programa.
  // Si a esa hora hay una revisión corriendo, se espera a que termine; si la de la mañana aún no corrió, el correo
  // lo dice y muestra lo de la última revisión terminada.
  if (correoDiarioDisponible()) {
    cron.schedule(config.correoDiario.hora, async () => {
      try {
        const r = await enviarResumenes();
        console.log(`Resumen por correo: ${r.enviados} enviados, ${r.fallidos} fallidos${r.omitido ? ` (${r.omitido})` : ''}`);
      } catch (e) { console.error('Resumen por correo falló:', (e as any)?.code ?? 'error'); }
    }, { timezone: config.programacion.zona });
  }
}
