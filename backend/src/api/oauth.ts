import type { FastifyInstance, FastifyReply } from 'fastify';
import { config } from '../config.js';
import { registrar } from '../db/index.js';
import { ingresar } from './auth.js';
import { alEntrar as alEntrarReal } from '../servicios/jurado.js';
import {
  aleatorio, canjearCodigo, definirProveedores, ErrorOauth, leerIdentidad, Pendientes, urlAutorizacion, volverPermitido,
  type CodigoError, type IdProveedor, type Proveedor,
} from '../connectors/oauth.js';

// Ingreso con Google o Microsoft, sin sesión previa. Aquí sí se comprueba de quién es el correo: el proveedor lo verificó.
// Del proveedor solo se toma el correo (y el nombre de la cuenta nueva): sus tokens no se guardan ni se registran.
export interface OpcionesOauth {
  proveedores?: Map<IdProveedor, Proveedor>;
  /** Dirección pública del front: los callbacks pasan por su proxy /api. */
  urlBase?: string;
  pendientes?: Pendientes;
  alEntrar?: (usuarioId: string) => void;
  fetch?: typeof fetch;
}

export async function rutasOauth(app: FastifyInstance, opciones: OpcionesOauth = {}) {
  const proveedores = opciones.proveedores ?? definirProveedores();
  const urlBase = (opciones.urlBase ?? config.oauth.urlBase).replace(/\/$/, '');
  const pendientes = opciones.pendientes ?? new Pendientes();
  const alEntrar = opciones.alEntrar ?? alEntrarReal;
  const f = opciones.fetch ?? fetch;
  const callback = (p: Proveedor) => `${urlBase}/api/oauth/${p.id}/callback`;
  const ir = (rep: FastifyReply, url: string) => rep.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer').redirect(url, 302);
  const buscar = (id: string) => proveedores.get(id as IdProveedor) ?? null;

  app.get<{ Params: { proveedor: string }; Querystring: { volver?: unknown } }>('/api/oauth/:proveedor/iniciar', async (req, rep) => {
    const p = buscar(req.params.proveedor);
    if (!p) return rep.code(404).send({ error: 'Ese ingreso no está disponible' });
    const verificador = aleatorio();
    const nonce = aleatorio();
    const state = pendientes.guardar({ proveedor: p.id, verificador, nonce, volver: volverPermitido(req.query.volver) });
    return ir(rep, urlAutorizacion(p, { state, verificador, nonce, redirectUri: callback(p) }));
  });

  // logLevel warn: el registro de cada pedido lleva la URL, y la del callback trae el código del proveedor.
  app.get<{ Params: { proveedor: string }; Querystring: Record<string, unknown> }>('/api/oauth/:proveedor/callback', { logLevel: 'warn' }, async (req, rep) => {
    const p = buscar(req.params.proveedor);
    if (!p) return rep.code(404).send({ error: 'Ese ingreso no está disponible' });
    const fallar = (codigo: CodigoError) => {
      req.log.warn(`Ingreso con ${p.id} rechazado: ${codigo}`);
      return ir(rep, `${urlBase}/?error=${codigo}`);
    };
    const { state, code, error } = req.query;
    // El state se gasta aunque el proveedor responda con error: cada uno sirve una sola vez.
    const pendiente = typeof state === 'string' ? pendientes.tomar(state, p.id) : null;
    if (!pendiente) return fallar('vencido');
    if (error !== undefined) return fallar(error === 'access_denied' ? 'cancelado' : 'proveedor');
    if (typeof code !== 'string' || !code || code.length > 4096) return fallar('proveedor');

    try {
      const tokens = await canjearCodigo(p, code, pendiente.verificador, callback(p), f);
      const id = await leerIdentidad(p, tokens, pendiente.nonce, f);
      const sesion = await ingresar(id.correo, undefined, id.nombre || undefined);
      alEntrar(sesion.usuario.id);
      registrar(sesion.usuario.id, 'ingreso_oauth', { proveedor: p.id });
      // La sesión va en el fragmento: no llega a ningún servidor ni queda en registros de acceso.
      const volver = pendiente.volver ? `&volver=${encodeURIComponent(pendiente.volver)}` : '';
      return ir(rep, `${urlBase}/#sesion=${sesion.token}${volver}`);
    } catch (e) {
      // Ni el mensaje del proveedor ni los tokens salen de aquí: solo un código corto.
      if (!(e instanceof ErrorOauth)) req.log.error(`Ingreso con ${p.id}: fallo inesperado (${e instanceof Error ? e.name : 'error'})`);
      return fallar(e instanceof ErrorOauth ? e.codigo : 'proveedor');
    }
  });
}
