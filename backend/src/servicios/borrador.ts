import { config } from '../config.js';
import { db, registrar } from '../db/index.js';
import { parsear } from '../domain/radicado.js';
import { hoyBogota } from '../domain/fechas.js';
import { nombreDespacho } from '../domain/texto.js';
import { correoDelDespacho } from '../connectors/croma/apoyo.js';

const formatoRadicado = (r: string) => r.replace(/^(\d{5})(\d{2})(\d{2})(\d{3})(\d{4})(\d{5})(\d{2})$/, '$1-$2-$3-$4-$5-$6-$7');
// Los correos traen hora y las fechas de vencimiento no.
const fechaTexto = (f: string) => new Date(f.length === 10 ? `${f}T12:00:00-05:00` : f).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' });

// Arma el texto para pedir un acceso nuevo. La app nunca envía: el abogado copia o abre su correo.
export async function borradorPedirAcceso(usuarioId: string, idAcceso: string | null, radicado: string) {
  const acceso = idAcceso ? (db.prepare('SELECT * FROM accesos WHERE id = ? AND usuario_id = ?').get(idAcceso, usuarioId) as any) : null;
  const usuario = db.prepare('SELECT correo, nombre FROM usuarios WHERE id = ?').get(usuarioId) as any;
  const info = parsear(radicado);
  registrar(usuarioId, 'borrador_acceso', { radicado });

  if (info && ['03', '23', '33'].includes(info.corporacion)) {
    return { canal: 'ventanilla_samai', instrucciones: 'En SAMAI se pide por la Ventanilla Virtual: Solicitudes y otros servicios en línea → Acceso virtual a expedientes.', url: 'https://ventanillavirtual.consejodeestado.gov.co/' };
  }
  if (info && info.especialidad === '05' && info.anio >= 2024) {
    return { canal: 'siugj', instrucciones: 'En SIUGJ se pide dentro del sistema: Trámites → Solicitud de acceso al proceso judicial, con el radicado.', url: 'https://siugj.ramajudicial.gov.co/principalPortal/index.php' };
  }

  let para: string | null = null;
  const proceso = db.prepare('SELECT despacho FROM procesos WHERE usuario_id = ? AND radicado = ?').get(usuarioId, radicado) as any;
  let despacho: string | null = acceso?.despacho ?? proceso?.despacho ?? null;
  if (config.modoDatos === 'vivo') {
    try { const d = await correoDelDespacho(radicado); para = d?.correo ?? null; despacho = despacho ?? d?.despacho ?? null; } catch { /* sin correo */ }
  }
  const numero = formatoRadicado(radicado);
  const asunto = `Solicitud de ${acceso ? 'nuevo acceso' : 'acceso'} al expediente · Rad. ${numero}`;
  const cuerpo = [
    despacho ? `Señores ${nombreDespacho(despacho)}:` : 'Señores:',
    '',
    `Respetuosamente solicito se me comparta ${acceso ? 'nuevamente ' : ''}el acceso al expediente electrónico del proceso con radicado ${numero}.`,
    ...(acceso ? [`El acceso enviado el ${fechaTexto(acceso.enviado)}${acceso.vence ? ` ${acceso.vence < hoyBogota() ? 'venció' : 'vence'} el ${fechaTexto(acceso.vence)}` : ' ya no está disponible'}.`] : []),
    '',
    `Correo inscrito en el Registro Nacional de Abogados: ${usuario.correo}.`,
    '',
    'Cordialmente,',
    usuario.nombre ?? '',
  ].join('\n');
  return { canal: 'correo', para, asunto, cuerpo };
}
