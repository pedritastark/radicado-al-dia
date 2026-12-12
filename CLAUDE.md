# CLAUDE.md — Radicado Al Día (reto "Mis procesos al día", GovTech Hackathon 2026)

Nombre del producto: **Radicado Al Día**.

Contexto del proyecto para agentes. Fuente oficial del reto: https://hack.usecroma.com/retos/mis-procesos-al-dia (versión Markdown: `curl -s https://hack.usecroma.com/retos/mis-procesos-al-dia/md`).

## Evento

- **Evento:** GovTech Hackathon 2026, 12 y 13 de diciembre de 2026, Universidad del Rosario, Sede Claustro, Bogotá
- **Track:** Justicia
- **Entidad:** Rama Judicial · Consejo de Estado y Consejo Superior de la Judicatura
- **Jurado:** Gabriel López de la Ossa (Ministerio de Justicia), Johanna Sandoval (Rama Judicial)

## Pregunta del reto

> ¿Cómo lograr que un abogado con decenas o cientos de procesos en distintos despachos y jurisdicciones sepa, en pocos minutos y desde un solo lugar, **qué cambió**, **a qué expedientes tiene acceso**, **qué solicitudes siguen en trámite** y **qué requiere su atención**?

Propuesta de valor: un solo lugar para que el abogado sepa qué pasó en sus procesos, a qué expedientes tiene acceso y qué requiere su atención, en cualquier despacho y jurisdicción del país.

### Cifras clave
- **4.800 de 6.234** despachos ya usan el SGDE
- **4,9 millones** de procesos en SAMAI, en más de 700 despachos
- **4 horas** toma revisar a diario las novedades de 100 procesos
- **2 abogados** dedica una oficina con 400 procesos solo a mantenerse al día

## Contexto institucional

- **Consejo Superior de la Judicatura (CSJ):** define la estrategia de transformación digital y administra las plataformas comunes: SGDE, CPNU y Publicaciones Procesales.
- **Consejo de Estado:** máximo tribunal de lo Contencioso Administrativo. Radicación, actuaciones, providencias, estados, notificaciones y expediente digital van en **SAMAI**.
- **Usuario objetivo:** el usuario externo de la justicia, es decir, abogados litigantes y firmas, entidades públicas, ciudadanos que actúan en causa propia, el Ministerio Público y demás intervinientes. También se benefician las secretarías de los despachos, que hoy atienden llamadas y correos repetidos.

## El dolor

- **Expedientes:** el despacho comparte el expediente desde el SGDE con un **enlace y una clave temporal** que llegan al correo inscrito en el Registro Nacional de Abogados. Los enlaces quedan dispersos en la bandeja, sin relación con el radicado ni el despacho. El abogado no sabe qué tiene compartido ni qué venció, y se entera al intentar abrirlo, a veces con un término corriendo. En lo contencioso administrativo debe pedir el acceso en SAMAI expediente por expediente.
- **Novedades:** las actuaciones se consultan en la CPNU, aunque los juzgados de varios municipios no las registran allí. Los estados y los autos se publican en Publicaciones Procesales, donde se buscan y descargan uno por uno. Lo contencioso administrativo se consulta en SAMAI. El SGDE no se actualiza en tiempo real.
- **Solicitudes y audiencias:** después de radicar un memorial no hay una vista de si fue recibido, incorporado o tramitado. Las audiencias llegan al correo y no hay una agenda que las reúna.
- Los términos corren desde la notificación, se haya enterado o no el abogado. El riesgo es mayor en los municipios cuyos juzgados no usan la CPNU.

## Calificación (cada criterio de 1 a 5)

| Criterio | Peso | Qué mira el jurado |
|---|---|---|
| Impacto público | 30 % | Cuánto baja el tiempo de revisión del set de prueba frente a la revisión manual, y que **ninguna novedad ni enlace quede por fuera**. |
| Solución técnica | 25 % | Consume la **API pública de la CPNU** y la **API simulada del Consejo de Estado**, guarda **solo metadatos** y enlaza cada novedad a su **fuente oficial con fecha**. Usa IA y datos con criterio. |
| Innovación | 20 % | La novedad **llega sola** (push, no consulta proceso por proceso). Usa el **correo inscrito** del abogado para reunir y controlar los accesos, algo que hoy ninguna herramienta hace. |
| Viabilidad | 15 % | Separa la experiencia de usuario de la integración institucional futura, no depende de licencias pagas y respeta la reserva, los datos personales y las condiciones de uso de los portales. |
| Pitch | 10 % | Recorre la demo completa con **tiempos medidos**. |

### Métricas de éxito
| Métrica | Hoy | Meta |
|---|---|---|
| Tiempo para identificar qué cambió y qué requiere atención en el set de prueba (20 a 25 procesos) | Se mide al inicio del evento. Referencia: 100 procesos ≈ 4 h al día | **< 2 minutos** desde una sola vista |
| Novedades y expedientes compartidos reunidos, asociados a su proceso y con estado de acceso conocido | 0 % | **100 %** visibles en **< 1 minuto**, con **alerta antes del vencimiento** |

## Funcionalidades esperadas (solución abierta: web, app, asistente o integración)

1. Entrar con el correo al que los despachos comparten los expedientes y ver en un solo lugar los procesos propios, los compartidos y los que se agreguen por radicado.
2. Ver qué cambió desde la última revisión (actuaciones, estados, autos, memoriales, oficios), con **enlace a la fuente oficial y la fecha**.
3. Ver el estado de acceso de cada expediente (**vigente, por vencer, vencido o sin acceso**) y pedir uno nuevo al despacho sin rehacer la solicitud.
4. Seguir las solicitudes por etapas: **radicada → recibida → incorporada → en revisión → tramitada**.
5. Ver en **una sola agenda** las audiencias programadas.
6. Recibir avisos de novedades y de accesos por vencer, y **marcar lo ya revisado**.

### Recorrido obligatorio de la demo
1. **Ingresa** con el correo donde recibe los expedientes
2. **Ve sus procesos** y los expedientes compartidos
3. **Identifica novedades** desde la última revisión
4. **Abre o recupera un expediente**: pide de nuevo el acceso a uno vencido
5. **Consulta un memorial**: en qué etapa va
6. **Revisa una audiencia**: la próxima, en una sola agenda
7. **Recibe un resumen** de lo que requiere su atención

## Fuentes de información (hoy)

| Fuente | Qué contiene | Acceso |
|---|---|---|
| Correo del abogado (Gmail, Outlook…) | Enlaces de expedientes del SGDE y citaciones a audiencia | Buzón del usuario |
| SGDE | Expediente electrónico de todas las especialidades (obligatorio desde 2024) | El enlace se comparte por correo |
| CPNU | Actuaciones por número de radicación | **API pública sin autenticación**: proceso, actuaciones y documentos adjuntos |
| Publicaciones Procesales | Estados, autos y fijaciones en lista | Solo consulta web, sin API oficial |
| SAMAI | Todo lo contencioso administrativo; ventanilla virtual y portal de audiencias | Solo consulta web, sin API oficial para terceros. En el reto: **API simulada del Consejo de Estado** |
| SIUGJ | Gestor de procesos, solo en lo laboral (746 despachos de 34 distritos a octubre de 2026) | — |

- El **radicado** tiene **23 dígitos**.
- El estado de un enlace se comprueba **al intentar abrirlo** (vigente, vencido o sin permiso).
- El **correo del despacho** es el canal para pedir un nuevo acceso.
- Para el prototipo: una interfaz independiente, conectada a los servicios que exponga el Consejo de Estado.

## Datos disponibles

- **Set sintético del Consejo de Estado:** 20 a 25 procesos con usuarios ficticios y eventos simulados (radicación, memoriales, reparto, actuaciones, estados, providencias, oficios, notificaciones y audiencias), en JSON o CSV.
- **Correos sintéticos de expediente compartido:** *por preparar* (puede que tengamos que generarlos). En .eml o JSON con enlace, radicado, despacho, fecha de envío y vencimiento, más un CSV de radicados de prueba.
- **API simulada del Consejo de Estado:** procesos, solicitudes, actuaciones, audiencias y eventos.
- **Consultas públicas** por radicado en CPNU, SAMAI y Publicaciones Procesales, solo de procesos sin reserva.
- **No se entregan** expedientes reales ni datos personales de las partes.

## Restricciones obligatorias (reglas de diseño y de código)

- **Solo metadatos:** radicado, despacho, enlace, fechas y estado. **Nunca** copiar ni almacenar el contenido de los expedientes.
- Cada novedad **enlaza a su fuente oficial** con la **fecha oficial**.
- **Reserva:** no exponer procesos con reserva (familia, menores, etc.). Cumplir la **Ley 1581 de 2012**.
- Cada usuario **solo ve** los procesos en los que está vinculado y los expedientes compartidos a su correo.
- La solución **organiza enlaces y estados**. **No concede ni evade permisos**: el acceso lo otorga el despacho.
- Los avisos son **informativos**: no reemplazan la notificación judicial ni modifican los términos.
- **No** calcular términos, **no** recomendar estrategias jurídicas, **no** presentar recursos automáticamente. Cuidado con los textos de IA: resumir hechos sí, valorar jurídicamente no.
- Consultas automáticas a los portales públicos: **programadas, no masivas**. Respetar las condiciones de uso (rate limiting y caché).
- **Sin licencias** que la entidad deba comprar: usar software abierto.
- Diseño **accesible**, lenguaje claro, **mobile-first** y **trazabilidad de accesos** (bitácora de quién vio qué).

### Fuera de alcance
Cómputo de términos · valoración jurídica o estrategia · generación o presentación de recursos · notificaciones judiciales oficiales · modificar datos en SAMAI o el SGDE · uso de expedientes reales · acceso público a asuntos reservados.

## Marco normativo
- Ley 1564 de 2012 (CGP), art. 103: Plan de Justicia Digital
- Ley 270 de 1996, art. 95, modificado por la Ley 2430 de 2024: el CSJ debe tener un **sistema único de consulta** de todos los procesos (mandato legal)
- Ley 2213 de 2022: el poder indica el correo del apoderado, que debe coincidir con el del **Registro Nacional de Abogados**. Esto sustenta usar el correo como llave.
- Ley 1437 de 2011, modificada por la Ley 2080 de 2021 (CPACA)
- Ley 1581 de 2012 (datos personales) · Ley 1712 de 2014 (transparencia)
- Acuerdos PCSJA20-11631 (Plan Estratégico de Transformación Digital 2021-2025), PCSJA23-12094 (SIUGJ por fases) y PCSJA23-12068

## Entregables
- **Video** con el pitch y la demo, idealmente de **1 a 1,5 minutos**. Debe recorrer los 7 pasos con tiempos medidos y responder la pregunta del reto.
- **Publicación** en LinkedIn o X.
- Opcional: repositorio en GitHub y documentos de apoyo.

## Competencia (investigación del 12 de diciembre de 2026; las funciones son las que declaran los propios proveedores)

- **Colombia:** Monolegal (vigila Siglo XXI y TYBA, con IA), NeoJuridico (revisión diaria de la Rama Judicial y resumen con IA), LitigioVirtual.
- **LatAm:** Lemontech CaseTracking (Chile, Perú, México), Escavador y Jusbrasil (Brasil, con API y alertas antes de la notificación oficial), Jurídico AI (Brasil, por número OAB o CNJ; excluye los procesos con reserva).
- **EE. UU.:** Docket Alarm (vLex), LexisNexis CourtLink, Clio Docket.

**Lo que ninguna hace (nuestro diferenciador):**
1. Leer el **correo inscrito** para reunir los enlaces de expedientes del SGDE, asociarlos al radicado y **avisar antes de que venzan**.
2. **Pedir de nuevo un acceso vencido** con un clic (correo prellenado al despacho).
3. Seguir los **memoriales por etapa**.
4. Unificar **CPNU, SAMAI y Publicaciones** en una vista (las colombianas se centran en Siglo XXI y TYBA).
5. Pensada para **adopción institucional** sin licencias, no como un SaaS pago.

Frase para el pitch: *"Monolegal y NeoJuridico te dicen qué cambió; nosotros además te decimos a qué puedes entrar y qué se te va a vencer."*

## Preguntas pendientes para el mentor (prioridad alta)
- URL y documentación de la API simulada del Consejo de Estado; fecha de entrega y formato.
- ¿Llegan los correos sintéticos (.eml o JSON) o los generamos nosotros?
- ¿Se puede usar la API de la CPNU en vivo durante la demo? ¿Hay límite de consultas? ¿Hay radicados reales sin reserva para mostrar?
- ¿Cómo se simula el estado de un enlace (campo en el dato o endpoint para "intentar abrir")?
- ¿El ingreso con correo debe ser OAuth real (Gmail u Outlook) o basta simularlo?
- ¿Cómo marca el set de prueba los procesos con reserva?
- ¿Cómo miden el tiempo de revisión manual de referencia? ¿Hay una lista esperada de novedades y enlaces para verificar que no falte ninguno?

## Prototipo frontend (`web/`)
- Next.js 16 (App Router) + React 19 + Tailwind 4 + shadcn/ui (sobre Base UI, iconos lucide). Solo frontend con datos simulados.
- Correr: `cd web && npm run dev` (abre en http://localhost:3000).
- Rutas: `/` login en dos mitades (a la izquierda, foto de la justicia (`web/public/login-justicia.jpg`, Unsplash) con velo azul y el diagrama de las seis fuentes conectadas, `web/src/components/login/fuentes-conectadas.tsx`; a la derecha, el logo y el formulario) y `/bandeja` (bandeja tipo correo).
- Datos simulados en `web/src/lib/data.ts` (20 procesos, novedades, memoriales, audiencias; "ahora" fijo en 2026-12-12 8:05 a. m.).
- Componentes en `web/src/components/bandeja/`: `bandeja.tsx` (estructura, estado, cronómetro de revisión), `listas.tsx`, `detalle.tsx` (detalle, solicitud de nuevo acceso, etapas del memorial, .ics de audiencias), `resumen.tsx`.
- Estética: sobria y corporativa, azul marino como único acento; los estados se marcan con un punto de color y texto, sin tarjetas.
- Vista **Cobertura** (`cobertura.tsx`), inspirada en el manual del robot "Shelly": cuadro de proceso por fuente (CPNU, SAMAI, Publicaciones, SGDE, OneDrive, TYBA, Justicia XXI) con los estados ok, fallo, pend, tuyo, falta y na; aviso de la corrida en tres partes; corridas recientes; horario (8:30, 10:45, 1:45); botón "Ejecutar ahora" (simulado); panel lateral con las filas de control y las instancias 00 a 06.
- Cada novedad muestra las fuentes unidas en un solo registro, el documento (localizado, con enlace público o pendiente) y un resumen automático de una frase.
- Diferencias deliberadas con Shelly, por las reglas del reto: no se calculan términos, riesgo ni "qué hacer"; no se guarda el contenido de los documentos (solo se localizan y se enlazan a la fuente); no hay borradores para CaseTracking.
