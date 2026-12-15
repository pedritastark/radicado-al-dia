import type { FastifyInstance } from 'fastify';
import { db, registrar } from '../db/index.js';
import { parsear } from '../domain/radicado.js';
import { consultaPublica, LimiteConsultas } from '../servicios/consulta-publica.js';
import { AVISO_LEGAL } from '../domain/tipos.js';
import { ingresar, requiereSesion } from './auth.js';
import { agregarLote, agregarProceso, MAX_LOTE } from './bandeja.js';
import { alEntrar, avisoTope, puedeAgregar } from '../servicios/jurado.js';
import { iniciarCorrida } from '../servicios/sync.js';
import { resumen } from '../servicios/resumen.js';
import { tablero } from '../servicios/tablero.js';
import { accesos, agenda, cobertura, eventos, procesosSinAcceso, solicitudes } from '../servicios/consultas.js';
import { asegurarProceso, filaAProceso, paraMostrar, procesosDe } from '../servicios/procesos.js';
import { borradorPedirAcceso } from '../servicios/borrador.js';
import { capacidades } from '../servicios/capacidades.js';
import { descubrirSamaiPorNombre } from '../connectors/croma/apoyo.js';
import { rutasAsistente } from './asistente.js';
import { rutasOauth } from './oauth.js';
import { rutasPreferencias } from './preferencias.js';
import { rutasPropuestas } from './propuestas.js';
import { rutasGmail } from './gmail.js';
import { rutasAccesos } from './accesos.js';
import { AccesoInvalido, registrarAccesoManual } from '../servicios/accesos-manuales.js';

export async function rutas(app: FastifyInstance) {
  app.get('/api/salud', async () => ({ ok: true }));
  // Resumen diario por correo y su baja (archivo propio).
  app.register(rutasPreferencias);
  await app.register(rutasGmail); // Gmail de solo lectura: api/gmail.ts
  app.register(rutasAccesos); // Enlaces de expediente registrados a mano: api/accesos.ts

  // Qué funciones opcionales están configuradas en este servidor: el front oculta las que no.
  app.get('/api/capacidades', async () => capacidades());

  // Ingreso con Google o Microsoft (sin sesión): ver api/oauth.ts.
  app.register(rutasOauth);

  // Consulta pública por radicado, sin sesión: enlaces a las fuentes oficiales y lo básico de la CPNU.
  app.get<{ Params: { radicado: string } }>('/api/publico/radicado/:radicado', async (req, rep) => {
    // Detrás del túnel la IP real llega en cf-connecting-ip; detrás del front, en x-forwarded-for.
    const ip = String(req.headers['cf-connecting-ip'] ?? String(req.headers['x-forwarded-for'] ?? '').split(',')[0] ?? '').trim() || req.ip;
    try {
      const r = await consultaPublica(req.params.radicado, ip);
      return r ?? rep.code(400).send({ error: 'El radicado debe tener 23 dígitos.' });
    } catch (e) {
      if (e instanceof LimiteConsultas) return rep.code(429).send({ error: e.message });
      throw e;
    }
  });

  // 1. Ingreso: crea la sesión y lanza la corrida por detrás. El avance se ve en /api/tablero (campo "actualizando").
  app.post<{ Body: { correo: string; cedula?: string; nombre?: string } }>('/api/ingreso', async (req, rep) => {
    if (!req.body?.correo) return rep.code(400).send({ error: 'Falta el correo' });
    const sesion = await ingresar(req.body.correo, req.body.cedula, req.body.nombre);
    alEntrar(sesion.usuario.id);
    return sesion;
  });

  app.register(async (priv) => {
    priv.addHook('preHandler', requiereSesion);
    // Asistente del caso (IA): api/asistente.ts.
    priv.register(rutasAsistente);

    // Pantalla principal: las cinco fuentes en una sola respuesta.
    priv.get('/api/tablero', async (req) => tablero(req.usuarioId));

    // 7. Resumen.
    priv.get('/api/resumen', async (req) => resumen(req.usuarioId));

    // 2. Procesos y expedientes compartidos.
    priv.get('/api/procesos', async (req) => {
      const sinAcceso = new Set(procesosSinAcceso(req.usuarioId));
      return procesosDe(req.usuarioId, false).map((p) => ({ ...paraMostrar(p), sinAcceso: sinAcceso.has(p.radicado) }));
    });
    priv.get<{ Params: { radicado: string } }>('/api/procesos/:radicado', async (req, rep) => {
      const f = db.prepare('SELECT * FROM procesos WHERE usuario_id = ? AND radicado = ?').get(req.usuarioId, req.params.radicado);
      if (!f) return rep.code(404).send({ error: 'No está en sus procesos' });
      const p = paraMostrar(filaAProceso(f));
      registrar(req.usuarioId, 'ver_proceso', { radicado: p.radicado });
      if (p.reservado) return { proceso: p, aviso: 'Proceso con reserva: consulte directamente en el despacho.' };
      return {
        proceso: p, aviso: AVISO_LEGAL,
        eventos: eventos(req.usuarioId, { radicado: p.radicado }),
        accesos: accesos(req.usuarioId, p.radicado),
        solicitudes: solicitudes(req.usuarioId, p.radicado),
        audiencias: agenda(req.usuarioId, 365, p.radicado),
        cobertura: cobertura(req.usuarioId).filter((c) => c.radicado === p.radicado),
      };
    });
    // Agregar por radicado. Si el abogado ya tiene el enlace del expediente (SGDE u OneDrive del despacho),
    // se guarda como acceso: solo el enlace y la fecha de vencimiento, nunca la clave ni el contenido.
    priv.post<{ Body: { radicado: string; enlace?: string; vence?: string | null } }>('/api/procesos', async (req, rep) => {
      const enlace = (req.body?.enlace ?? '').trim();
      const vence = req.body?.vence ?? null;
      if (enlace && !/^https:\/\/\S+$/.test(enlace)) return rep.code(400).send({ error: 'El enlace debe empezar por https://' });
      if (vence !== null && !/^\d{4}-\d{2}-\d{2}$/.test(vence)) return rep.code(400).send({ error: 'Fecha de vencimiento no válida' });
      const info = parsear(String(req.body?.radicado ?? ''));
      const yaEsta = info && db.prepare('SELECT 1 FROM procesos WHERE usuario_id = ? AND radicado = ?').get(req.usuarioId, info.radicado);
      if (info && !yaEsta && !puedeAgregar(req.usuarioId)) return rep.code(429).send({ error: avisoTope });
      const p = agregarProceso(req.usuarioId, String(req.body?.radicado ?? ''));
      if (!p) return rep.code(400).send({ error: 'El radicado debe tener 23 dígitos' });
      if (enlace) {
        // El proceso ya quedó agregado: si el enlace no sirve, se dice, pero el proceso no se pierde.
        try { registrarAccesoManual(req.usuarioId, { radicado: p.radicado, enlace, vence }); }
        catch (e) { if (!(e instanceof AccesoInvalido)) throw e; return { ...p, avisoEnlace: e.message }; }
      }
      return p;
    });
    // Importar desde un archivo (CSV o texto pegado). El archivo se lee en el navegador: aquí solo llegan los radicados.
    // Misma validación (23 dígitos) y mismo tope del modo jurado que el alta de uno en uno.
    priv.post<{ Body: { radicados?: unknown } }>('/api/procesos/lote', async (req, rep) => {
      const radicados = req.body?.radicados;
      if (!Array.isArray(radicados) || !radicados.length) return rep.code(400).send({ error: 'Faltan los radicados' });
      if (radicados.length > MAX_LOTE) return rep.code(400).send({ error: `Se pueden importar hasta ${MAX_LOTE} radicados a la vez. Parte el archivo en varios.` });
      return agregarLote(req.usuarioId, radicados);
    });
    // Procesos encontrados por nombre en SAMAI: quedan "por confirmar" hasta que el abogado los acepte.
    priv.post<{ Body: { nombre: string; corporaciones?: string[] } }>('/api/procesos/descubrir', async (req) => {
      const encontrados = await descubrirSamaiPorNombre(req.body.nombre, req.body.corporaciones);
      for (const e of encontrados) asegurarProceso(req.usuarioId, e.radicado, 'samai_nombre', false);
      return { encontrados: encontrados.length };
    });
    priv.post<{ Params: { radicado: string } }>('/api/procesos/:radicado/confirmar', async (req) => {
      db.prepare('UPDATE procesos SET confirmado = 1 WHERE usuario_id = ? AND radicado = ?').run(req.usuarioId, req.params.radicado);
      return { ok: true };
    });
    priv.delete<{ Params: { radicado: string } }>('/api/procesos/:radicado', async (req) => {
      db.prepare('DELETE FROM procesos WHERE usuario_id = ? AND radicado = ?').run(req.usuarioId, req.params.radicado);
      return { ok: true };
    });

    // 3. Novedades desde la última revisión.
    priv.get<{ Querystring: { todas?: string } }>('/api/novedades', async (req) =>
      ({ aviso: AVISO_LEGAL, novedades: eventos(req.usuarioId, { soloNoVistos: req.query.todas !== '1' }) }));
    priv.post<{ Params: { id: string } }>('/api/novedades/:id/visto', async (req) => {
      db.prepare('UPDATE eventos SET visto = 1 WHERE id = ? AND usuario_id = ?').run(req.params.id, req.usuarioId);
      return { ok: true };
    });
    priv.post('/api/novedades/visto-todo', async (req) => {
      db.prepare('UPDATE eventos SET visto = 1 WHERE usuario_id = ?').run(req.usuarioId);
      return { ok: true };
    });

    // 4. Accesos a expedientes y pedir uno nuevo.
    priv.get('/api/accesos', async (req) => ({ accesos: accesos(req.usuarioId), procesosSinAcceso: procesosSinAcceso(req.usuarioId) }));
    priv.post<{ Body: { radicado: string; idAcceso?: string } }>('/api/accesos/borrador', async (req) =>
      borradorPedirAcceso(req.usuarioId, req.body.idAcceso ?? null, req.body.radicado));

    // 5. Solicitudes y memoriales por etapa.
    priv.get('/api/solicitudes', async (req) => solicitudes(req.usuarioId));

    // 6. Agenda de audiencias.
    priv.get<{ Querystring: { dias?: string } }>('/api/agenda', async (req) => agenda(req.usuarioId, Number(req.query.dias ?? 60)));

    // Cuadro de cobertura del día y corrida manual (botón "Actualizar").
    priv.get('/api/cobertura', async (req) => cobertura(req.usuarioId));
    priv.post('/api/sincronizar', async (req) => { iniciarCorrida(req.usuarioId, 'manual'); return { iniciada: true }; });

    // Audiencias que la IA propone a partir de los autos (api/propuestas.ts).
    rutasPropuestas(priv);
  });
}
