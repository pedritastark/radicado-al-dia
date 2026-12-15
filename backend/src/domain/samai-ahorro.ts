import { diasEntre } from './fechas.js';

// ¿Hay que pedirle a Croma las actuaciones de SAMAI de un proceso? Cada consulta cuesta 10 créditos.
// La CPNU (gratis) sirve de detector de cambios cuando tiene el proceso; si no lo tiene, se pregunta a Croma una vez al día.
// Ante la duda se consulta: es preferible gastar créditos a dejar una novedad por fuera.

export interface DatosSamai {
  hoy: string;                  // YYYY-MM-DD, Bogotá
  ultimaConsulta: string | null; // día (YYYY-MM-DD, Bogotá) de la última respuesta de Croma para el proceso
  correoNuevo: boolean;         // llegó un correo oficial del proceso después de esa consulta
  diasMaximo: number;           // revisión de control aunque la CPNU no muestre cambios
}

/** Lo que dice la CPNU del proceso. `null` en `ultima`: lo tiene, pero sin fecha de última actuación. */
export type SenalCpnu =
  | { estado: 'ok'; ultima: string | null; reservado: boolean }
  | { estado: 'no_esta' }
  | { estado: 'fallo' };

export interface Decision { consultar: boolean; motivo: string }

const fecha = (dia: string) => dia.split('-').reverse().join('/');

/** Lo que se decide sin preguntar a la CPNU. `null`: depende de lo que diga la CPNU. */
export function decidirSinCpnu(d: DatosSamai): Decision | null {
  if (!d.ultimaConsulta) return { consultar: true, motivo: 'Primera revisión en SAMAI' };
  if (d.correoNuevo) return { consultar: true, motivo: 'Llegó un correo oficial del proceso' };
  if (diasEntre(d.ultimaConsulta, d.hoy) >= d.diasMaximo) return { consultar: true, motivo: `Revisión de control: ${d.diasMaximo} días sin consultar SAMAI` };
  return null;
}

export function decidirConCpnu(d: DatosSamai & { ultimaConsulta: string }, cpnu: SenalCpnu): Decision {
  if (cpnu.estado === 'ok' && cpnu.reservado) return { consultar: false, motivo: 'Proceso con reserva según la CPNU' };
  if (cpnu.estado === 'ok' && cpnu.ultima) {
    // Igual o posterior a la última consulta: pudo haber más actuaciones ese mismo día, después de consultar.
    if (cpnu.ultima >= d.ultimaConsulta) return { consultar: true, motivo: `La CPNU registra una actuación del ${fecha(cpnu.ultima)}` };
    return { consultar: false, motivo: `Sin cambios según la CPNU (última actuación del ${fecha(cpnu.ultima)})` };
  }
  // La CPNU no tiene el proceso o no respondió: una consulta diaria a Croma.
  if (d.ultimaConsulta >= d.hoy) return { consultar: false, motivo: 'Ya se revisó hoy en SAMAI' };
  return { consultar: true, motivo: cpnu.estado === 'fallo' ? 'La CPNU no respondió: revisión diaria en SAMAI' : 'No está en la CPNU: revisión diaria en SAMAI' };
}
