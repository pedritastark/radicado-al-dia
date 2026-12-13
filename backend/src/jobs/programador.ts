import cron from 'node-cron';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { ejecutarCorrida } from '../servicios/sync.js';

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
}
