import Fastify from 'fastify';
import cors from '@fastify/cors';
import { config } from './config.js';
import { db, ahora } from './db/index.js';
import { rutas } from './api/rutas.js';
import { rutasBandeja } from './api/bandeja.js';
import { iniciarProgramador } from './jobs/programador.js';

const app = Fastify({ logger: { level: 'info' } });
await app.register(cors, { origin: config.frontendOrigin, methods: ['GET', 'POST', 'PATCH', 'DELETE'] });
// Un POST sin datos es válido aunque el front envíe el encabezado JSON.
app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, cuerpo, listo) => {
  try { listo(null, cuerpo ? JSON.parse(String(cuerpo)) : undefined); }
  catch { listo(Object.assign(new Error('JSON no válido'), { statusCode: 400 }), undefined); }
});
await app.register(rutas);
await app.register(rutasBandeja);

// Si el servidor se cayó a mitad de una corrida, esa corrida no debe bloquear las siguientes.
db.prepare("UPDATE corridas SET estado = 'fallida', fin = ? WHERE estado = 'corriendo'").run(ahora());
iniciarProgramador();
await app.listen({ port: config.port, host: config.host });
console.log(`API en http://localhost:${config.port} · datos: ${config.modoDatos}`);
