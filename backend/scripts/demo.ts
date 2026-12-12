// Prueba de punta a punta sin servidor: ingreso → corrida → resumen.
// Uso: npm run demo
import { ingresar } from '../src/api/auth.js';
import { ejecutarCorrida } from '../src/servicios/sync.js';
import { resumen } from '../src/servicios/resumen.js';
import { solicitudes, accesos, cobertura } from '../src/servicios/consultas.js';
import { borradorPedirAcceso } from '../src/servicios/borrador.js';

const { usuario } = await ingresar('abogada.demo@ejemplo.co', undefined, 'Abogada Demo');
const t0 = Date.now();
const corrida = await ejecutarCorrida(usuario.id, 'demo');
console.log(`Corrida en ${Date.now() - t0} ms`);
console.log('Correos:', corrida.correos);
console.log('Por fuente:', corrida.porFuente);

const r = resumen(usuario.id);
console.log('\nCifras:', r.cifras);
console.log('\nRequiere atención — novedades:');
for (const e of r.requiereAtencion.novedades) console.log(`  ${e.fecha}  ${e.radicado}  [${e.categoria}] ${e.titulo}`);
console.log('\nAccesos:');
for (const a of accesos(usuario.id)) console.log(`  ${a.radicado}  ${a.sistema}  vence ${a.vence ?? '—'}  → ${a.estado}  (${a.asociacion})`);
console.log('\nSolicitudes:');
for (const s of solicitudes(usuario.id)) console.log(`  ${s.radicado}  ${s.numero ?? '—'}  ${s.etapa}${s.inferida ? ' (inferida)' : ''}`);
console.log('\nAgenda:', r.requiereAtencion.audiencias.map((a) => `${a.fechaHora} ${a.tipo}`));
console.log('\nCobertura de hoy:');
for (const c of cobertura(usuario.id)) console.log(`  ${c.radicado}  ${c.fuente.padEnd(6)} ${c.estado.padEnd(5)} ${c.detalle ?? ''}`);
const vencido = accesos(usuario.id).find((a) => a.estado === 'vencido');
if (vencido) console.log('\nBorrador para el acceso vencido:\n', await borradorPedirAcceso(usuario.id, vencido.id, vencido.radicado!));
process.exit(0);
