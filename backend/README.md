# Radicado Al Día · backend

Servicio que consulta las fuentes y entrega los datos a `../web`. Node + TypeScript + Fastify + SQLite. CPNU por su API pública; SAMAI y directorio de correos por Croma.

## Correr

```bash
npm install
cp .env.example .env        # MODO_DATOS=fixtures funciona sin red
npm run demo                # prueba de punta a punta en consola
npm run dev                 # API en http://localhost:3001
```

## Estructura

```
src/
  config.ts                 configuración y reglas (dominios oficiales, horarios, pausas)
  db/                       esquema SQLite (solo metadatos) y conexión
  domain/                   reglas puras: radicado y ruteo, clasificación, accesos, memoriales, fechas, tipos
  connectors/
    tipos.ts                interfaz común ConectorNovedades
    croma/                  cliente, rutas, SAMAI y apoyo (SIRNA, directorio de correos, descubrir por nombre); CPNU de respaldo, apagada
    publicaciones.ts        Publicaciones Procesales: lee la página pública, con pausas (no tiene API)
    cpnu-directo.ts         API pública v2 de la CPNU (es la que se usa en modo vivo)
    mock-ce.ts              API mock del Consejo de Estado (adaptar al formato real)
  correo/                   buzón: leer → verificar remitente → clasificar → extraer → guardar metadatos
  servicios/                corrida diaria con cobertura, novedades, consultas, resumen, borrador para pedir acceso
  api/                      ingreso, sesión y rutas REST
  jobs/programador.ts       8:30, 10:45 y 1:45, lunes a viernes, hora de Bogotá
data/fixtures/              datos de prueba (procesos públicos sin nombres; correos y API mock inventados)
scripts/demo.ts
```

## API para el front

Sigue el contrato de `../web/src/lib/data.ts` y la guía `../docs/README-backend.md`.

El id de un proceso es su radicado. Sesión: `Authorization: Bearer <sesion>`; vence a las 12 horas.

El API solo responde a este computador (`API_HOST=localhost`). No abrirlo a la red mientras el ingreso no compruebe que el correo es de quien entra.

| Método | Ruta | Cuerpo → respuesta |
|---|---|---|
| POST | `/api/auth/correo` | `{correo}` → `{ok, sesion, usuario}`. Sin código: el del SGDE solo lo valida el SGDE |
| POST | `/api/auth/salir` | Cierra la sesión |
| GET | `/api/bandeja` | Todo: `usuario, procesos, novedades, solicitudes, audiencias, cobertura, corridas, ultimaRevision, ultimaSincronizacion, avisosRevision, proximaCorrida, actualizando, aviso` |
| PATCH | `/api/novedades/:id` | `{leida}` y/o `{archivada}`, true o false |
| POST | `/api/novedades/leer-todas` | — |
| POST | `/api/procesos` | `{radicado}` → `Proceso`; se revisa por detrás |
| POST | `/api/procesos/:id/solicitud-acceso` | Sin cuerpo → borrador: `{canal: "correo", para, asunto, cuerpo}` o `{canal, instrucciones, url}` en SAMAI y SIUGJ. Con `{enviada: true}` → `{enviada: fecha}`, cuando el abogado confirma que lo envió |
| POST | `/api/corridas` | → `Corrida` en curso. Consultar `/api/bandeja` cada 3 s mientras `actualizando` sea true |
| POST | `/api/bitacora` | `{recurso, id}` |

Notas del formato (los valores posibles están en `src/domain/bandeja.ts`):

- No se envían `demandante`, `demandado` ni `resumenIA`. `resumen` es el tipo de actuación tal como lo registró la fuente.
- `fecha` de una novedad no tiene hora real (llega como 00:00): no mostrarla.
- `historial[i]` puede ser null si la fuente no registró esa etapa.
- `documento.estado` siempre es "enlace", con `url` y `enlaces[]`. En CPNU reciente y Publicaciones va al PDF; en lo demás, a la página oficial.
- `cobertura`: `sgde`, `od`, `tyba` y `j21` van en "na", con su nota.
- Con `reserva: true` no van clase (dice "Proceso con reserva"), tipo, documentos ni solicitudes. Familia va siempre con reserva. Aplica a todas las rutas, también a las de la API anterior.
- `avisosRevision`: correos dañados, buzón o API del Consejo de Estado que no se pudieron leer en la última revisión.

## Otras rutas (API anterior)

Todas menos `/api/salud` e `/api/ingreso` piden `Authorization: Bearer <token>`.

| Método | Ruta | Paso del demo |
|---|---|---|
| POST | `/api/ingreso` `{correo, cedula?, nombre?}` | 1. Ingresa; la revisión de fuentes sigue por detrás |
| GET | `/api/tablero` | Todo lo que usa la pantalla: estado de las 5 fuentes, novedades, accesos, audiencias, memoriales y procesos. `actualizando` dice si hay una revisión en curso |
| GET | `/api/resumen` | 7. Resumen y "requiere atención" |
| GET | `/api/procesos` · `/api/procesos/:radicado` | 2. Procesos y detalle |
| POST | `/api/procesos` `{radicado}` | Agregar a mano |
| POST | `/api/procesos/descubrir` `{nombre}` | Buscar en SAMAI por nombre (quedan por confirmar) |
| POST | `/api/procesos/:radicado/confirmar` · DELETE `/api/procesos/:radicado` | Confirmar o quitar |
| GET | `/api/novedades?todas=1` | 3. Novedades |
| POST | `/api/novedades/:id/visto` · `/api/novedades/visto-todo` | Marcar revisado |
| GET | `/api/accesos` | 4. Accesos y procesos sin acceso |
| POST | `/api/accesos/borrador` `{radicado, idAcceso?}` | 4. Pedir acceso nuevo (borrador, no envía) |
| GET | `/api/solicitudes` | 5. Memoriales por etapa |
| GET | `/api/agenda?dias=60` | 6. Audiencias |
| GET | `/api/cobertura` | Cuadro proceso × fuente del día |
| POST | `/api/sincronizar` | Botón "Actualizar": responde de una vez y revisa por detrás |

Los tipos de las respuestas están en `src/domain/tipos.ts`.
