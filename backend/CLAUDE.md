# Contexto del proyecto para el agente

Este archivo resume una sesión de trabajo previa. Léelo completo antes de tocar el código.

## El reto

GovTech Hackathon 2026 (12 y 13 de diciembre de 2026, Universidad del Rosario, Bogotá), track Justicia, reto
**"Mis procesos al día"** de la Rama Judicial (Consejo de Estado y Consejo Superior de la Judicatura).
Pregunta: cómo lograr que un abogado con decenas o cientos de procesos sepa, en pocos minutos y desde un solo lugar,
qué cambió, a qué expedientes tiene acceso, qué solicitudes siguen en trámite y qué requiere su atención.

Calificación: impacto 30 % (tiempo de revisión del set de prueba vs. manual; que ninguna novedad ni enlace quede por
fuera), solución técnica 25 % (consumir la API pública de la CPNU y la API mock del Consejo de Estado, guardar solo
metadatos, enlazar cada novedad a su fuente con fecha), innovación 20 % (que la novedad llegue sola; usar el correo
inscrito del abogado para reunir y controlar accesos), viabilidad 15 % (separar UX de la integración institucional,
sin licencias, respetar reserva, datos personales y condiciones de uso), pitch 10 % (video de 1 a 1,5 min).

Recorrido del demo: 1 ingresa con el correo → 2 ve procesos y expedientes compartidos → 3 novedades desde la última
revisión → 4 abre o recupera un expediente vencido → 5 consulta un memorial por etapa → 6 revisa una audiencia en la
agenda → 7 recibe un resumen.

## Reglas que el código NO puede romper

- Solo metadatos: radicado, despacho, enlace, fechas, estado. Nunca contenido de expedientes, cuerpos de correo,
  adjuntos ni claves temporales.
- No calcular términos, no recomendar estrategias, no dar consejo jurídico. Las fechas de término que trae la CPNU
  (`start_date`/`end_date`) se muestran tal cual, rotuladas "registrado por el despacho".
- Las anotaciones y los asuntos de correo no se guardan: traen nombres, cédulas y correos. Solo tipo, fecha y enlace.
- Cada usuario solo procesa los correos dirigidos a su dirección (campo `to`); sin destinatario no se asignan a nadie.
- Cada novedad enlaza a su fuente oficial con fecha.
- Procesos con reserva: "Reservado", sin detalle. La regla es `esReservado` (`src/domain/bandeja.ts`); las lecturas de `servicios/consultas.ts` ya la aplican.
- El ingreso con Google o Microsoft (`api/oauth.ts`) sí comprueba de quién es el correo: solo acepta el correo verificado
  por el proveedor y no guarda ni registra sus tokens. El ingreso solo con el correo no lo comprueba y queda para el demo
  y el jurado: por eso el API escucha solo en este equipo (`API_HOST=localhost`).
- Una consulta a Croma que ya salió no se repite si se corta la red: pudo haberse cobrado.
- Una fuente dañada no detiene a las demás: se registra la falla (`cobertura` o `avisos`) y se sigue.
- La app no concede accesos. Solo envía el resumen diario que el abogado activa, a su propio correo y con metadatos
  (`servicios/correo-diario.ts`). Nunca escribe a despachos ni a terceros: las respuestas y solicitudes siguen siendo
  borradores que el abogado envía.
- Si una fuente no respondió, se dice "hoy no se revisó", nunca "sin novedades" (cuadro de cobertura).

## Arquitectura (decidida)

- Front: `../web` (Next.js, lo hace otra persona del equipo). Backend: esta carpeta, Node + TypeScript + Fastify + SQLite.
- **Croma cubre SAMAI, SIRNA y el directorio de correos** (plataforma del hackatón). Herramientas usadas:
  `samai_actions`, `samai_processes` (busca por parte y **sí
  encuentra apoderados**), `rama_judicial_emails_by_court`, `rama_judicial_emails_search` (directorio oficial),
  `sirna_lawyer`, `rama_judicial_cases_by_document`.
- No disponibles en Croma para esta cuenta: monitores (beta privada) y sesiones de navegador (plan Hobby).
  Preguntar a los organizadores. Por eso el programador es propio (`src/jobs/programador.ts`).
- **La CPNU va por su API pública, no por Croma** (decisión del usuario, 12 dic 2026; reemplaza la anterior).
  Conector: `src/connectors/cpnu-directo.ts`. Base `https://consultaprocesos.ramajudicial.gov.co:448/api/v2`, sin clave. Una petición a la vez,
  pausa de 3 s y reintentos ante 429/5xx/404. Es inestable: a ratos responde 503, 404 a procesos que existen, o no contesta; si dos procesos seguidos quedan
  sin respuesta, no se insiste y se dice "hoy no se revisó". `CPNU_DIRECTA=false` vuelve a Croma: no usarlo sin pedirlo al usuario.
  Según el manual de Shelly puede exigir IP colombiana: probar desde donde se despliegue.
- Rutas REST de Croma tomadas de https://docs.usecroma.com: base `https://api.croma.run`, todo `POST`, respuesta dentro de
  `data`. Para novedades se envía `cache: false`. Cada consulta en vivo cuesta 10 créditos (el lote cobra por radicado);
  el directorio de correos, 1. La llave va en `.env` (`CROMA_API_KEY`).
- Croma no cubre SGDE, SIUGJ ni Publicaciones Procesales.

## Fuentes y qué sale de cada una

| Fuente | Acceso | Qué se toma |
|---|---|---|
| CPNU | API pública v2, sin clave | Proceso, actuaciones con id estable, reserva, fechas de término registradas |
| SAMAI | Croma | Actuaciones completas, apoderados, enlaces oficiales; memoriales por etapa derivados de tipos de actuación |
| SAMAI: cuándo se paga | `connectors/samai-con-ahorro.ts`, regla en `domain/samai-ahorro.ts` | La página pública de SAMAI tiene un código "No soy un robot": **no se automatiza**. Croma se consulta (10 créditos) solo si es la primera vez, llegó un correo oficial del proceso, pasaron `SAMAI_DIAS_MAXIMO` días (7), o la CPNU (gratis) muestra una actuación del día de la última consulta o posterior. Si la CPNU no tiene el proceso (pasa con contenciosos), una vez al día. Lo omitido queda "ok" en la cobertura con el motivo, y no rehace los memoriales. `SAMAI_AHORRO=false` lo apaga. Verificado en vivo el 15 dic 2026: Croma coincide con la CPNU actuación por actuación |
| Buzón del abogado | Carpeta de .eml/.json (demo); Gmail API o Microsoft Graph (producción) | Accesos SGDE, notificaciones SAMAI/SIUGJ/TYBA, citaciones, acuses |
| Correo de notificación de SAMAI | `samai@notificacionesrj.gov.co`; formato confirmado con un correo real (12 dic 2026) | El enlace "Proceso" (`list_procesos.aspx?guid=` radicado + corporación) va a `enlaceCorreo`; el número de notificación evita repetir directo y reenviado. El pie habla de "memoriales": no es un acuse. Ver `correo/enlaces.ts` y `correo/reenvio.ts` |
| SGDE | Solo por el correo de "compartir" | Radicado, despacho, fechas, vencimiento, enlace; la clave se enmascara y no se guarda |
| SIUGJ (laboral) | Sin API; no aparece en la CPNU desde 5 dic 2023 | Notificaciones de `notificaciones1siugj@deaj.ramajudicial.gov.co` |
| Publicaciones Procesales | Sin API, pero la página se consulta por GET con el despacho (12 primeros dígitos) y fechas (`src/connectors/publicaciones.ts`, probado con 7 juzgados) | Estado, fecha y enlace a cada PDF; el nombre del archivo suele traer el proceso (no se guarda). Si no lo trae, se avisa "Estado del despacho sin número de proceso" |
| API mock Consejo de Estado | La dan los organizadores (formato aún desconocido) | Procesos, solicitudes, audiencias; adaptar en `src/connectors/mock-ce.ts` |

Ruteo por radicado (23 dígitos): dígitos 6-7 = 03/23/33 → SAMAI; dígitos 8-9 = 05 y año ≥ 2024 → probable SIUGJ;
lo demás → CPNU. Dominios oficiales de correo: cendoj.ramajudicial.gov.co, deaj.ramajudicial.gov.co,
consejodeestado.gov.co, notificacionesrj.gov.co. Lo demás se bloquea sin abrir (hay campañas de phishing con
falsas citaciones judiciales).

## Estado actual

- Compila (`npm run typecheck`) y corre de punta a punta con datos de prueba (`npm run demo`).
- Con `MODO_DATOS=vivo` se probó con 5 procesos: CPNU, SAMAI y Publicaciones respondieron; la revisión tarda 1 a 3 minutos,
  por eso corre por detrás y `/api/ingreso` no la espera.
- El front lo hace otra persona del equipo (Next.js, puerto 3000) y usa `GET /api/bandeja`: traducción en
  `src/domain/bandeja.ts` y `src/servicios/bandeja.ts`, rutas en `src/api/bandeja.ts`, formato en `README.md`. Conectado y
  probado en el navegador con datos de prueba y con una base de datos reales; el front llama a la API solo desde `../web/src/lib/api.ts`.
- Fixtures en `data/fixtures`: procesos públicos con nombres de partes retirados y correos/API mock inventados.

## Pendientes

1. Recibir de los organizadores: URL y documentación de la API mock, set sintético, correos sintéticos, CSV de radicados.
2. Ajustar `adaptar()` en `mock-ce.ts` y los patrones de `correo/clasificar.ts` y `correo/extraer.ts` al formato real.
3. Pasar a `MODO_DATOS=vivo` con un buzón real: los correos de prueba son inventados y no deben mezclarse con datos reales.
4. Medir la línea base manual del set de prueba (criterio de impacto).
5. Mejorar la agrupación de memoriales en `domain/memoriales.ts`: hoy un memorial recibido por correo y por ventanilla
   puede quedar como dos solicitudes.
6. Instancias 01 a 06 (`variantesInstancia`): no se consultan aún; hacerlo semanalmente o ante una remisión.

## Páginas de referencia (artifacts de claude.ai)

- SGDE: https://claude.ai/artifact/AoKwjqGuemdXVu4nfcmpEY
- SAMAI: https://claude.ai/artifact/NGsRwQYtTgwmZMU1dHG4p6
- CPNU y Publicaciones Procesales: https://claude.ai/artifact/NERjZeSaMJEcSM4B9VDDoM
- SIUGJ laboral: https://claude.ai/artifact/1znhHEnou6zi14XckDbShr
- Buzón del abogado: https://claude.ai/artifact/3R14r5j25hK5CYScd51chS
