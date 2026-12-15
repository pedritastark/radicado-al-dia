# LitiGO: guía para el backend

Reto "Mis procesos al día", GovTech Hackathon 2026 (Rama Judicial y Consejo de Estado).

Este documento explica:

- cómo correr el frontend y el backend;
- el contrato de datos entre los dos (secciones 3 y 4);
- qué da cada fuente externa y qué falta.

> **Estado actual:** el frontend está conectado a la API de `backend/`. Si cambia el contrato, se actualizan `web/src/lib/data.ts` y este documento en el mismo PR.

---

## 1. Cómo correr el proyecto

El front necesita el backend encendido. Con `MODO_DATOS=fixtures` (el valor de `.env.example`) el backend usa datos de prueba y no sale a internet.

```bash
# Terminal 1
cd backend
npm install
cp .env.example .env
npm run dev        # http://localhost:3001

# Terminal 2
cd web
npm install
npm run dev        # http://localhost:3000
npx tsc --noEmit   # verificación de tipos
npx eslint src     # lint
```

**Stack:**

- Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind 4.
- shadcn/ui sobre **Base UI**, no Radix, e íconos de lucide-react.

> ⚠️ Next 16 trae cambios que rompen compatibilidad. Antes de escribir código de Next (route handlers, server actions, fetch), lee `web/node_modules/next/dist/docs/` y el archivo `web/AGENTS.md`.

**Rutas:**

| Ruta | Qué es |
|---|---|
| `/` | Login con el correo inscrito. Con datos de prueba: `abogada.demo@ejemplo.co` |
| `/bandeja` | La aplicación (una sola página con carpetas en el sidebar) |

**Archivos clave:**

```
web/src/
├─ lib/
│  ├─ api.ts         ← llamadas al backend y sesión
│  ├─ data.ts        ← tipos del contrato y utilidades de formato
│  ├─ ubicacion.ts   ← departamento, municipio, circuito y distrito a partir del radicado
│  ├─ etapas.ts      ← colores del flujo de solicitudes
│  └─ fuentes.ts     ← tipografía de la marca
├─ app/
│  ├─ page.tsx       ← login
│  └─ bandeja/       ← monta <Bandeja/>
└─ components/bandeja/
   ├─ bandeja.tsx    ← estructura general, header, sidebar, estado global (contexto)
   ├─ estado.tsx     ← tipo del contexto (BandejaCtx): datos y acciones
   ├─ resumen.tsx    ← dashboard
   ├─ novedades.tsx  ← bandeja de novedades tipo correo
   ├─ listas.tsx     ← Expedientes, Solicitudes, Agenda, Procesos
   ├─ detalle.tsx    ← detalle de proceso, solicitud, audiencia y novedad
   ├─ cobertura.tsx  ← cuadro de cobertura por fuente y corridas del robot
   └─ calendario.tsx, pill.tsx
```

---

## 2. Reglas del reto que el backend DEBE respetar

Estas reglas son obligatorias y el jurado las evalúa:

1. **Solo metadatos.** Se guardan radicado, despacho, enlace, fechas y estado. **Nunca** se copia ni se guarda el contenido de los expedientes ni de los PDF. Un documento se *localiza* y se *enlaza*.
2. **Cada novedad lleva su fuente oficial y su fecha oficial**, con una URL a la fuente.
3. **Reserva.** Los procesos de familia, de menores y similares se marcan con `reserva: true`. Para ellos no se envía la clase de proceso: solo despacho, radicado y estado del acceso. Se cumple la Ley 1581 de 2012.
4. **Cada usuario ve solo** sus procesos y los expedientes compartidos a **su** correo.
5. **No se conceden ni se evaden permisos.** El acceso lo otorga el despacho; nosotros solo organizamos enlaces y estados.
6. **No** se calculan términos, **no** se recomienda estrategia y **no** se presentan recursos. Los resúmenes de IA describen hechos y nunca valoran jurídicamente.
7. **Consultas a portales públicos programadas, no masivas.** Se aplican rate limiting y caché. La CPNU bloquea ráfagas: se usan 3 s entre peticiones y reintento ante 429/5xx.
8. **Sin licencias pagas.** Todo con software abierto.
9. **Trazabilidad:** una bitácora de quién vio qué.
10. **Correo.** La app solo envía el resumen diario que el abogado activa, a su propio correo y con metadatos. Nunca escribe a despachos ni a terceros: las respuestas y solicitudes siguen siendo borradores que el abogado envía.

---

## 3. Modelo de datos (el contrato)

Los tipos están en `web/src/lib/data.ts` y la API devuelve exactamente esas formas. Las traducciones del backend están en `backend/src/domain/bandeja.ts` y `backend/src/servicios/bandeja.ts`. Las fechas van en **ISO 8601 con zona** y el front formatea todo en `America/Bogota`.

### 3.1 Enumeraciones

```ts
type Fuente        = "CPNU" | "SAMAI" | "Publicaciones Procesales" | "Correo inscrito"
                   | "Consejo de Estado (simulado)";
type Jurisdiccion  = "Contencioso administrativo" | "Civil" | "Laboral" | "Familia" | "Penal" | "Otra";
type EstadoAcceso  = "vigente" | "sin_vencimiento" | "por_vencer" | "vencido" | "sin_acceso";
type TipoNovedad   = "Auto" | "Estado" | "Actuación" | "Providencia" | "Oficio"
                   | "Memorial" | "Expediente compartido" | "Citación";
const ETAPAS       = ["Radicada", "Recibida", "Incorporada", "En revisión", "Tramitada"]; // índice 0..4
```

- Lo que llega de la API simulada del reto se rotula `"Consejo de Estado (simulado)"`, para no presentarlo como dato real. El front la trata igual que a SAMAI (etapas de memoriales y acceso por la ventanilla).
- Un tipo de actuación que no encaja en `TipoNovedad` llega como `"Actuación"`. El texto original va en `titulo`.

### 3.2 `Proceso`

```ts
interface Proceso {
  id: string;                // el mismo radicado
  radicado: string;          // 23 dígitos, sin guiones ni espacios
  despacho: string;          // "Despacho por confirmar" si ninguna fuente lo ha dado
  correoDespacho: string;    // "" si el directorio de la Rama no lo trae
  ciudad: string;            // "" si no se conoce
  jurisdiccion: Jurisdiccion;
  clase: string;             // "" si no se conoce; "Proceso con reserva" si reserva = true
  reserva?: boolean;
  fuente: Fuente;            // SAMAI en lo contencioso administrativo; CPNU en lo demás
  canalAcceso?: "correo" | "samai" | "siugj";   // dónde se pide un nuevo acceso
  acceso: {
    estado: EstadoAcceso;
    vence?: string;          // ISO, final del día
    compartido?: string;     // ISO: fecha del correo del despacho que trajo el enlace
    enlace?: string;         // enlace del expediente que llegó en ese correo
    sistema?: "sgde" | "onedrive" | "samai";
    idAcceso?: string;       // id del enlace que se muestra
    registradoPorUsted?: boolean;  // true si lo registró el abogado a mano (sección 4): solo esos se pueden quitar
  };
  solicitudAcceso: string | null;  // cuándo confirmó el abogado que pidió un nuevo acceso
  estadoProcesal?: "tramite" | "despacho" | "ejecucion" | "alerta" | "terminado"; // opcional, ver abajo
  hito?: {                   // opcional: en qué va el proceso, ver abajo
    ultimaDecision?: { nombre: string; fecha: string; enlace?: string };  // fecha ISO
    alDespacho?: { desde: string; dias: number };                          // desde ISO; días calendario
  };
}
```

**`hito`** (opcional) dice en qué va el proceso con lo que la Rama ya registró, sin deducir etapas procesales. Sale de las actuaciones de la CPNU, SAMAI y la API del Consejo de Estado (no de Publicaciones ni del correo), clasificadas por su nombre con `categoriaActuacion` (`backend/src/domain/clasificar.ts`: decisión, fijación de estado, memorial, al despacho u otra; sin importar tildes, mayúsculas ni espacios repetidos). La regla está en `backend/src/domain/hitos.ts`:
- `ultimaDecision`: el auto, sentencia o fallo más reciente, de cualquier instancia, con su nombre oficial, fecha y enlace (el PDF si la fuente lo da; si no, la página de la fuente).
- `alDespacho`: la última actuación "Al despacho" / "Memorial al despacho" sin una decisión posterior en la misma instancia (en SAMAI, la corporación; en las demás fuentes no se sabe y cualquier decisión posterior lo cierra; una decisión del mismo día también lo cierra). `dias` son días calendario desde `desde` hasta hoy: un **conteo informativo, no un cálculo de términos**.
- No llega en procesos con reserva ni cuando no hay ninguna de las dos cosas.

**`estadoProcesal`** (opcional) alimenta la torta "Estado de tus procesos" del Resumen. Si no llega, el front lo deduce del **nombre** de la última actuación de cada proceso (`titulo` de sus novedades, sin contar "Expediente compartido"), con las reglas de `web/src/lib/estado-procesal.ts`: "Al despacho…" → `despacho`; mandamiento de pago, embargo, liquidación… → `ejecucion`; suspensión, requerimiento, art. 317… → `alerta`; archivo, devolución a entidad de origen, remisión a la Corte Constitucional… → `terminado`; cualquier otra → `tramite`. Un proceso sin actuaciones sale como "Sin actuaciones". Si el back lo calcula (con el historial completo, no solo lo que llega a la bandeja), ese valor manda. Nunca se deduce de la anotación.

**No se envían demandante ni demandado**: traen nombres de personas y el reto solo permite metadatos.

**`acceso.estado`** lo calcula el back con la fecha de vencimiento del correo. No se intenta abrir el enlace.

| Estado | Condición |
|---|---|
| `sin_acceso` | No ha llegado un enlace a ese correo para ese radicado |
| `sin_vencimiento` | Hay enlace, pero el correo no dice cuándo vence |
| `vencido` | Ya pasó la fecha |
| `por_vencer` | Vence en **3 días o menos** (`DIAS_AVISO_ACCESO` en `backend/.env`) |
| `vigente` | Todo lo demás |

`solicitudAcceso` vuelve a `null` cuando llega un enlace posterior al pedido.

**Reserva.** Con `reserva: true` no van clase, tipo de actuación, documentos, solicitudes, tipo de audiencia ni enlace de la sala. Familia va **siempre** con reserva, aunque la fuente no la marque. La regla es una sola (`esReservado` en `backend/src/domain/bandeja.ts`) y la usan todas las rutas.

**Mayúsculas.** `despacho` y `clase` llegan ya normalizados ("Juzgado 004 Civil del Circuito de Bogotá"), aunque la fuente los escriba en mayúsculas.

### 3.3 `Novedad`

```ts
interface Novedad {
  id: string;
  procesoId: string;
  tipo: TipoNovedad;
  titulo: string;            // tipo de actuación tal como lo registró la fuente: "Auto fija fecha audiencia"
  resumen: string;           // igual a titulo
  fecha: string;             // ISO: FECHA OFICIAL de la actuación. Sin hora real: llega como 00:00
  fuente: Fuente;
  url: string;               // enlace a la fuente oficial; "" si la fuente no lo da
  leida: boolean;
  archivada: boolean;        // el abogado la dio por revisada y la quitó de la lista
  tambienEn?: Fuente[];      // la misma actuación vista en otras fuentes
  enlaceCorreo?: string;     // enlace que traía el correo de notificación
  documento?: {
    nombre: string;          // siempre "Documento de la actuación"
    estado: "enlace";
    origen: Fuente;
    url: string;             // al PDF público si se conoce; si no, a la página de la fuente
    enlaces: string[];       // todos los PDF de la actuación; puede venir vacío
  };
  terminoRegistrado?: { inicio: string; fin: string; nota: string };
  // Solo en decisiones (autos y sentencias). Los dos son opcionales y se envían por separado.
  estadoNotificacion?: { fecha: string; numero?: string; enlace: string };   // fecha ISO del estado (00:00, sin hora real)
  providencia?: { fecha: string; enlace: string; fuente: "publicaciones" | "cpnu" }; // fecha ISO de la decisión
}
```

- **La anotación de la fuente no se guarda ni se envía.** Trae nombres, cédulas y correos. Tampoco hay `resumenIA`.
- **`fecha` no tiene hora.** No la muestres: sería una hora falsa.
- **`documento.nombre`** es genérico porque los nombres de archivo suelen traer nombres de personas.
- **`terminoRegistrado`** son las fechas que escribió el despacho en la CPNU. Si se muestran, van tal cual y con su nota; la app no calcula términos. Hoy la interfaz no las muestra.
- **La primera vez** que se revisa un proceso, lo anterior a los últimos 7 días llega con `leida: true`, para no marcar todo el historial como nuevo.
- **`enlaceCorreo`** es el enlace al proceso que venía en el correo de notificación (en SAMAI, el de la palabra "Proceso"). Solo si es de una página oficial de la Rama y no nombra otro proceso. No se envían los de video, ventanilla ni validador. Si falta, el correo no traía uno que sirviera.
- **`estadoNotificacion` y `providencia`** unen cada decisión con el estado que la notificó y con el PDF de la providencia (idea tomada de VIGILO, MIT). La decisión se une a la primera "Fijación estado" registrada después de ella en la CPNU (por orden de registro, no por fecha); la fecha del estado es el "inicia término" de esa fijación. Ese estado se busca entre las publicaciones del despacho que ya leyó la corrida (se descartan traslados): la fecha de publicación puede diferir de la del estado, así que se compara con la fecha del estado que trae el portal. El archivo del proceso se ubica por año y consecutivo en cualquier formato ("2025-00463", "202500463", "2025-463", "20240017500" o el radicado completo); si no aparece, o hay varios y no se sabe cuál es, se usa el documento de la actuación en la CPNU (`fuente: "cpnu"`). Si el estado no aparece, `estadoNotificacion.enlace` lleva a la búsqueda oficial de Publicaciones para ese despacho y fecha (antes del 14 de mayo de 2024, a la consulta de la CPNU) y no trae `numero`. No se hacen peticiones nuevas: si Publicaciones falló en la corrida, todo sale de la CPNU y lo ya encontrado antes no se pierde. Si la siguiente fijación es de más de 30 días después, no se une (no es la suya). Solo se guardan fecha, número y enlaces (`eventos.enlace_notificacion`); **el nombre del archivo nunca se guarda ni se muestra**: la interfaz dice "Notificado en el estado del 5 dic · Ver providencia (PDF)". Con reserva no se envían.
- **Deduplicación.** Dos registros se unen si son del mismo proceso, la misma fecha y las mismas palabras en el tipo de actuación. El correo que notifica una actuación se une a ella si ese día hay un solo correo y una sola actuación posibles. Ante la duda quedan separados, para no esconder una novedad.

### 3.4 `Solicitud` (memoriales y solicitudes)

```ts
interface Solicitud {
  id: string;
  procesoId: string;
  asunto: string;                  // "Solicitud 3498935" o "Memorial": el asunto real no se guarda
  etapa: number;                   // 0..4 → ETAPAS
  historial: (string | null)[];    // historial[i] = fecha en que llegó a ETAPAS[i]
  canal: Fuente;                   // fuente que la registró
  inferida: boolean;               // la etapa se dedujo de otra actuación, no la informó la fuente
  decisionesPosteriores?: { nombre: string; fecha: string; enlace?: string }[]; // opcional, máx. 3
}
```

- **`historial` puede traer `null`** en cualquier posición menos la última, si la fuente no registró esa etapa. Usa `primeraFecha(s)` y `ultimaFecha(s)` de `data.ts`, nunca `historial[0]` ni `historial.at(-1)`.
- Las etapas solo se conocen en los procesos de SAMAI y del Consejo de Estado: `tieneEtapas(proceso)`.
- **`decisionesPosteriores`** (opcional): autos, sentencias y fallos (categoría `providencia` de `domain/clasificar.ts`) registrados **después** del memorial y **antes del siguiente** memorial, en la misma instancia; como máximo 3, de la más cercana a la más lejana. `nombre` es el tipo de actuación, `fecha` va en ISO como `historial` y `enlace` es el PDF oficial o la consulta de la fuente. Ausente = no hubo con qué ubicar el memorial; `[]` = se buscó y no hay. Es informativo: no afirma que la decisión resolvió el memorial. Idea tomada de VIGILO (MIT).
  - "Después" es por **orden de registro** (`eventos.consecutivo`: `consActuacion` en la CPNU, `sequence` en SAMAI; `eventos.instancia` dice dónde corre ese consecutivo), no por fecha: un memorial puede registrarse hasta 33 días tarde. Por eso una decisión puede mostrar una fecha anterior a la del memorial.
  - Así se ubican los memoriales de SAMAI (`solicitudes.id_origen` = su actuación). "Memoriales al despacho" no abre un memorial nuevo.
  - Los que no salen de una actuación (acuse por correo, Consejo de Estado simulado, registrados a mano) no tienen consecutivo: se usa su primera fecha y las decisiones con fecha igual o posterior, hasta la primera fecha del siguiente memorial de ese tipo del proceso. La misma decisión desde dos fuentes se muestra una vez.
  - Actuaciones guardadas antes de esta versión no tienen consecutivo: SAMAI lo completa en la siguiente revisión; mientras tanto se ordena por fecha.
- En SAMAI aparecen los memoriales de **todas las partes**. Solo se puede decir "lo radicaste tú" cuando `canal` es `"Correo inscrito"` (llegó el acuse).

### 3.5 `Audiencia`

```ts
interface Audiencia {
  id: string;
  procesoId: string;
  tipo: string;
  fecha: string;             // ISO con hora
  modalidad: "Virtual" | "Presencial" | "Sin confirmar";
  lugar: string;             // enlace de la sala o "Consulte la citación"
  fuente: Fuente;
}
```

Hoy el back envía `"Virtual"` si la citación trae enlace y `"Sin confirmar"` si no. No supone que sea presencial.

### 3.6 Cobertura y corridas (vista "Cobertura")

```ts
type Medio       = "cpnu" | "samai" | "pub" | "sgde" | "od" | "tyba" | "j21";
type EstadoMedio = "ok" | "fallo" | "pend" | "tuyo" | "falta" | "na";

interface ResultadoMedio { estado: EstadoMedio; filas?: string; nota?: string; }
type Cobertura = Record<string /* procesoId */, Record<Medio, ResultadoMedio>>;

interface Corrida {
  id: string;
  inicio: string;            // ISO
  modo: "Completa" | "Reintento" | "Tarde" | "Manual" | "Ingreso";
  estado: "corriendo" | "terminada" | "fallida";
  duracion: string;          // "6 min 41 s"; "" mientras corre
  revisados: number;         // procesos en que respondieron todas sus fuentes
  total: number;
  fallos: number;            // consultas que fallaron, no procesos
  quien: string;             // "Programada", o el nombre o correo del usuario
}
```

**Regla clave:** si una fuente no respondió, el estado es `fallo` con la nota "Hoy no se revisó", **nunca** "sin novedades".

La casilla `samai` también responde por la API del Consejo de Estado: si esa API falla, queda en `fallo` aunque SAMAI haya respondido, y la nota lo aclara.

`avisosRevision` trae lo que falló y no corresponde a un proceso de la lista: correos dañados, el buzón o la API del Consejo de Estado. Son textos listos para mostrar; vacío = todo se leyó.

Un proceso está **cubierto** si `cpnu`, `samai` o `pub` quedó en `ok`. `sgde`, `od`, `tyba` y `j21` van siempre en `na`: la app no entra al expediente ni a esas páginas.

Las instancias 01 a 06 del radicado aún no se consultan, así que la vista ya no las muestra.

### 3.7 Usuario y tiempos

| Campo | Qué es |
|---|---|
| `usuario` | `{ nombre, correo, tarjeta }`. `nombre` es `""` si no se conoce y `tarjeta` hoy siempre es `null` |
| `ultimaRevision` | Ingreso anterior del usuario, o `null` si es el primero |
| `ultimaSincronizacion` | Fin de la última corrida, o `null` si no hay ninguna |
| `avisosRevision` | Textos con lo que no se pudo leer en la última revisión (sección 3.6) |
| `proximaCorrida` | Próxima hora programada (lunes a viernes, 8:30, 10:45 y 1:45) |
| `actualizando` | Hay una revisión en curso |
| `aviso` | Texto legal: no reemplaza la notificación judicial |

### 3.8 `Metricas` ("Fuentes y despachos", vista de Revisión)

Sale de `GET /api/metricas` (`backend/src/servicios/metricas.ts`, cálculos en `backend/src/domain/metricas.ts`). Solo lectura, solo con los procesos del usuario y con lo que ya está en SQLite. **Es informativo**: no es una medición oficial de los despachos ni de las fuentes, ni un pronóstico, ni un cómputo de términos. Idea tomada de VIGILO (MIT), sin ClickHouse.

```ts
interface VentanaFuente { corridas: number; consultas: number; respondieron: number; porcentaje: number | null }
interface Metricas {
  aviso: string;                       // texto para mostrar: "Cifras informativas…"
  fuentes: {                           // CPNU, SAMAI y Publicaciones Procesales
    fuente: string; nombre: string;
    ultimos7: VentanaFuente;           // revisiones terminadas en los últimos 7 días (incluido hoy)
    ultimos30: VentanaFuente;
    segundosPorRevision: { mediana: number; promedio: number; muestras: number } | null; // null = no se ha guardado
  }[];
  actuacionesPorDia: { fecha: string; total: number }[];  // 14 días, del más antiguo a hoy; días sin actuaciones en 0
  despachos: { despacho: string; codigo: string | null; pares: number; medianaDias: number; minDias: number; maxDias: number; pocosDatos: boolean }[];
  despachosSinDatos: number;           // despachos del usuario sin ningún par decisión-estado
  muestraMinima: number;               // 5: con menos pares, pocosDatos = true
}
```

- **Fuentes.** Sale del resumen de cada corrida (`corridas.resumen.porFuente` y `segundos`). Una consulta es un proceso consultado en una corrida; *respondió* = `ok` o "no tiene el radicado"; no respondió = `fallo`. `segundosPorRevision` es lo que tardó la fuente con todos los procesos de esa corrida (se guarda desde que existe `segundos` en `sync.ts`; las corridas más viejas no lo tienen).
- **Actuaciones por día.** Por fecha oficial, de CPNU, SAMAI y la API del Consejo de Estado. Publicaciones y correo no se cuentan (repiten actuaciones). La misma actuación en dos fuentes cuenta una vez.
- **Despachos.** Días calendario entre un auto o sentencia y la primera "Fijación estado" o "Publicación estado" del mismo proceso y fuente con fecha igual o posterior; la fecha del estado es el "inicia término" que registró el despacho (si no lo hay, la fecha de la fijación). Se descartan pares de más de 30 días. Los procesos con reserva no entran en este cálculo. Sin pares, `despachos` llega vacío y la interfaz lo dice.
- **Pruebas** del cálculo (mediana, pares y ventana de días): `cd backend && npx tsx --test src/domain/metricas.test.ts`.

---

## 4. Endpoints

Todas las rutas, menos el ingreso, piden `Authorization: Bearer <sesion>` y responden `401` si la sesión no es válida o ya venció (dura 12 horas). Los errores llegan como `{ error: "texto para mostrar" }`.

| Acción en la UI | Método | Ruta | Cuerpo → respuesta |
|---|---|---|---|
| Ingresar | POST | `/api/auth/correo` | `{ correo }` → `{ ok, sesion, usuario }`. Inicia una revisión por detrás si la última tiene más de 30 minutos |
| Cerrar sesión | POST | `/api/auth/salir` | → `{ ok }`. La sesión deja de servir |
| Cargar todo | GET | `/api/bandeja` | `{ aviso, usuario, actualizando, ultimaRevision, ultimaSincronizacion, avisosRevision[], proximaCorrida, procesos[], novedades[], solicitudes[], audiencias[], cobertura, corridas[] }` |
| Tarjeta "Fuentes y despachos" (Revisión) | GET | `/api/metricas` | → `Metricas` (sección 3.8). Solo lectura; se pide al abrir Revisión y al terminar cada revisión |
| Marcar como leída o no leída, "Listo" y "Deshacer" | PATCH | `/api/novedades/:id` | `{ leida?, archivada? }` → `{ ok }` |
| "Marcar todo leído" | POST | `/api/novedades/leer-todas` | → `{ ok }` |
| "Solicitar nuevo acceso" / "Pedir renovación" | POST | `/api/procesos/:id/solicitud-acceso` | Sin cuerpo → **borrador** (abajo) |
| "Ya la envié" / "Ya la pedí" | POST | `/api/procesos/:id/solicitud-acceso` | `{ enviada: true }` → `{ enviada: ISO }` |
| "Agregar por radicado" | POST | `/api/procesos` | `{ radicado }` → `Proceso`. Se revisa por detrás |
| "Importar procesos" (archivo o lista pegada) | POST | `/api/procesos/lote` | `{ radicados: string[] }` (hasta 500) → `{ agregados: string[], yaEstaban: string[], sinCupo: string[], invalidos: number, aviso?: string }`. Ver abajo |
| "Agregar por radicado" con enlace | POST | `/api/procesos` | `{ radicado, enlace?, vence? }` → `Proceso`. Si el enlace no sirve, el proceso queda agregado y vuelve `avisoEnlace` |
| "Registrar enlace" (detalle del proceso o botón + → Enlace de expediente) | POST | `/api/accesos` | `{ radicado, enlace, vence?: "AAAA-MM-DD" \| null, recibido?: "AAAA-MM-DD" \| null }` → `{ ok, id, nuevo }`. Ver abajo |
| "Leer correo" (en el mismo formulario) | POST | `/api/accesos/leer` | `{ texto }` (hasta 100.000 caracteres) → `LecturaCorreo`. No guarda nada |
| "Quitar" un enlace registrado a mano | DELETE | `/api/accesos/:id` | → `{ ok }`. `404` si no es suyo o llegó por el buzón |
| "Ejecutar ahora" | POST | `/api/corridas` | `{ modo: "Manual" }` → `Corrida` en curso |
| Bitácora | POST | `/api/bitacora` | `{ recurso, id }` → `{ ok }`. Solo el tipo de recurso y su id |

**Importar procesos.** El botón "+" → Proceso acepta un archivo CSV/TSV (o Excel guardado como CSV) o una lista pegada en el campo del radicado. El archivo se lee **en el navegador** (`web/src/lib/importar.ts`): busca la columna "radicado" (o "número de radicación"); sin ella, toma cualquier celda con 23 dígitos, tolerando espacios, guiones, puntos y comillas. Muestra antes un resumen ("N radicados válidos · M repetidos · K inválidos (filas …)") y al servidor manda **solo la lista de radicados**: ni el archivo ni sus otras columnas (pueden traer nombres de partes). La plantilla (`plantilla-radicados-litigo.csv`, encabezado `radicado` y un ejemplo ficticio que no se importa) se genera en el navegador. Un `.xlsx` no se lee sin librería: se pide guardarlo como CSV. El servidor valida cada radicado igual que el alta de uno en uno (23 dígitos) y aplica el **tope del modo jurado** a cada uno, contando los recién agregados: lo que no cupo vuelve en `sinCupo` con `aviso`. Los nuevos se revisan por detrás en **una sola** corrida (`modo: "agregar"`). En la bitácora queda solo el conteo. Pruebas del lector: `backend/node_modules/.bin/tsx --test web/src/lib/importar.test.ts`.

**Enlaces registrados a mano** (idea de VIGILO, MIT; `backend/src/servicios/accesos-manuales.ts`). Para quien no conectó su buzón, o cuando el despacho respondió por otro medio. El proceso debe estar en la cuenta (`404` si no). El enlace debe ser `https://` (se limpian los "safelinks" de Outlook); `recibido` no puede ser futuro y `vence` no puede ser anterior a `recibido`. Si `recibido` es hoy, se guarda con la hora exacta: así el enlace nuevo cumple la solicitud de acceso de hoy (`solicitudAcceso` vuelve a `null`). El mismo enlace para el mismo proceso no se repite: solo se actualiza `vence`. Se guarda como cualquier acceso (`id_mensaje = "manual-…"`, `asociacion = "confirmada"`, sin remitente verificado) y en la bitácora solo queda el radicado. **Leer correo** recibe el correo pegado y devuelve `{ radicados[], enlace, otrosEnlaces[], vence, recibido, remitente: { correo, oficial } | null, claveRecibida, avisos[] }`: oculta la clave antes de leerlo, prefiere el enlace de SharePoint, OneDrive o SGDE y **avisa si el remitente no es de un dominio oficial de la Rama** (posible phishing). El texto se descarta al responder: no va a la base ni a la bitácora. Pruebas: `backend/src/api/accesos.test.ts`.

**Audiencias propuestas por la IA (autos).** Solo con `ANTHROPIC_API_KEY` (`capacidades.ia`). Al final de cada revisión de fuentes, por detrás y sin romperla si falla, `servicios/citaciones.ts` (`leerAutosPendientes`) toma hasta 10 decisiones de los últimos 60 días cuyo tipo dice que fijan, señalan, aplazan o reprograman una audiencia (`domain/citaciones.ts`, `fijaAudiencia`), que tienen providencia oficial (`enlace_notificacion.providencia`; si no, `url_fuente` solo si es un PDF de Publicaciones Procesales o de la CPNU) y que no se han leído (`lecturas_ia`, origen `auto`; un fallo se reintenta al día siguiente). Los procesos con reserva no pasan por la IA. `connectors/providencia.ts` descarga el PDF **solo** de esos dos hosts (máx. 15 MB, 30 s, en memoria), saca el texto con `unpdf`, tapa nombres, documentos y contactos (`tapar`) y deja los últimos 40.000 caracteres (la parte resolutiva). El modelo devuelve JSON con esquema; `validar` exige que el fragmento de la fecha (y de la hora) esté escrito en el auto, lo vuelve a leer en código (números o letras: «cinco (5) de marzo de dos mil veintisiete») y descarta lo que no coincida, lo pasado y los enlaces que no estén en el texto. Del auto solo se guarda tipo, fecha, hora, modalidad, enlace y la URL de la providencia (`propuestas_audiencia`); en la bitácora, solo conteos. Nada entra solo a la agenda.

| Acción en la UI | Método | Ruta | Cuerpo → respuesta |
|---|---|---|---|
| Ver propuestas (Agenda y detalle del auto) | GET | `/api/propuestas` | → `{ aviso, propuestas: PropuestaAudiencia[] }`: solo las pendientes, futuras, de procesos propios sin reserva y que no estén ya en la agenda ese día |
| "Agregar a la agenda" | POST | `/api/propuestas/:id/aceptar` | `{ hora?: "HH:MM" }` (solo si la propuesta no trae hora) → `{ ok, audienciaId }`. Crea la audiencia igual que las anotadas a mano (`fuente: "manual"`, "Registrada por ti"). `404` si no es suya, `409` si ya se decidió, `400` sin hora |
| "Descartar" | POST | `/api/propuestas/:id/descartar` | → `{ ok }` |

```ts
interface PropuestaAudiencia {
  id: string;
  procesoId: string;
  novedadId: string | null;  // la novedad (el auto) de donde salió
  origen: "auto" | "correo";
  tipo: string;              // inicial | instruccion_juzgamiento | concentrada | conciliacion | pruebas | alegaciones_fallo | remate | inspeccion | otra
  titulo: string;            // "Audiencia inicial"
  fecha: string;             // AAAA-MM-DD
  hora: string | null;       // HH:MM; null = el auto no la dice o no se pudo comprobar
  modalidad: "presencial" | "virtual" | "mixta" | "sin_informar";
  enlace: string | null;     // solo si está escrito en el auto
  fuenteUrl: string | null;  // la providencia oficial, para verificar
  creado: string;
}
```

El front la muestra con el rótulo "Leído con IA: verifica la fecha en el auto antes de confiar en ella" (`web/src/components/bandeja/propuestas.tsx`). Pruebas: `cd backend && npx tsx --test src/domain/citaciones.test.ts src/connectors/providencia.test.ts src/servicios/citaciones.test.ts`.


**El borrador.** La app **nunca envía este correo al despacho** ni pide el acceso: lo hace el abogado. El único correo que sale de la app es el resumen diario, y solo al propio abogado (abajo).

```ts
type BorradorAcceso =
  | { canal: "correo"; para: string | null; asunto: string; cuerpo: string }   // para = null: no se encontró el correo
  | { canal: "ventanilla_samai" | "siugj"; instrucciones: string; url: string };
```

**La revisión de fuentes tarda minutos** (casi 2 minutos con 6 procesos) y corre por detrás. El front muestra lo guardado y vuelve a pedir `/api/bandeja` cada 3 segundos mientras `actualizando` sea `true`; si no, cada minuto.

**No hay código del SGDE.** Ese código lo valida el SGDE, no esta app. Tampoco se verifica que el correo esté en el Registro Nacional de Abogados ni que sea de quien ingresa: es un punto pendiente antes de usar datos de abogados reales. Mientras tanto, el API solo responde al computador donde corre (`API_HOST=localhost`). Con Google o Microsoft sí se comprueba el correo (sección 10).

### 4.1 Asistente del caso (IA)

| Acción en la UI | Método | Ruta | Cuerpo → respuesta |
|---|---|---|---|
| "Preguntar sobre este proceso" (ficha del proceso) | POST | `/api/procesos/:radicado/preguntar` | `{ pregunta, historial? }` → `{ parrafos: [{ texto, citas: [{ id, tipo, fecha, enlace }] }], fueraDeAlcance, sinDatos, descartados, aviso }` |

- Responde sobre **un** proceso solo con lo que LitiGO tiene registrado: datos del proceso (radicado, despacho, ciudad, fuente), actuaciones (id, tipo, fecha, fuente, categoría, enlace y, si las hay, las fechas de término **registradas por el despacho**), audiencias de la agenda, accesos (sin el enlace), memoriales con su etapa y la cobertura de hoy por fuente. Nada de anotaciones, nombres ni contenido de documentos. Código: `backend/src/domain/asistente.ts` (material, instrucciones, filtro), `backend/src/servicios/asistente.ts`, `backend/src/api/asistente.ts`. Idea tomada de VIGILO (MIT).
- `pregunta`: hasta 500 caracteres. `historial`: `[{ pregunta, respuesta }]`, se usan los últimos 6 turnos; viajan como contexto citado, no como turnos del modelo. La pregunta y el historial pasan por `sinNombres` antes de ir al modelo. **No se guardan** ni se imprimen: en la bitácora (`accion: 'asistente'`) quedan solo el radicado y conteos (`turnos`, `parrafos`, `descartados`, `fueraDeAlcance`, `sinDatos`).
- Cada párrafo cita ids de actuaciones, audiencias, memoriales o accesos del caso. Los párrafos sin una cita válida (o con ids inventados) se descartan y se cuentan en `descartados`; el texto de los que quedan pasa otra vez por `sinNombres`. `citas[].enlace` es la fuente oficial de la actuación, el enlace de la audiencia o `null`; `citas[].id` es el de la novedad o la audiencia en `/api/bandeja` cuando coincide.
- `fueraDeAlcance: true`: la pregunta pedía valoración jurídica, estrategia, probabilidades o cálculo de términos. `sinDatos: true`: lo pedido no está en lo registrado (también si no quedó ningún párrafo).
- Errores: `404` si el proceso no es del usuario, `403` `"Proceso con reserva: el asistente no lo consulta"` (regla `esReservado`), `400` si la pregunta está vacía o es larga, `503` si el modelo no está disponible (sin `ANTHROPIC_API_KEY`, o falló). El front solo muestra el botón si `GET /api/capacidades` trae `ia: true` y el proceso no es reservado.
- Pruebas (sin red, con `modeloSimulado` y base temporal): `cd backend && npx tsx --test src/domain/asistente.test.ts src/servicios/asistente.test.ts`.

**Resumen diario por correo (opcional).** Solo aparece si el servidor tiene `SMTP_URL` y `CORREO_REMITENTE` (`capacidades.correoDiario`) y no está en modo jurado. Se envía **solo a `usuarios.correo`** del abogado que lo activó, nunca a otra dirección.

| Método | Ruta | Cuerpo → respuesta |
|---|---|---|
| GET | `/api/preferencias` | → `{ resumenDiario: boolean, disponible: boolean }` (`disponible` = hay SMTP y no es modo jurado) |
| PATCH | `/api/preferencias` | `{ resumenDiario: boolean }` → lo mismo. 400 si no es booleano; 503 si se activa sin SMTP |
| POST | `/api/preferencias/resumen/prueba` | Envía uno ahora al propio correo, con `[Prueba]` en el asunto → `{ ok: true }`. 429 si hubo otro intento hace menos de 10 minutos; 503 sin SMTP; 502 si el servidor de correo falla. No cuenta como el resumen del día |
| GET | `/api/baja/:token` | **Sin sesión.** Desactiva el resumen y responde una página HTML mínima (404 si el token no es de nadie). El token es aleatorio (24 bytes) y por usuario (`preferencias.baja_token`) |

- **Cuándo:** 9:15 a. m. de lunes a viernes, hora de Bogotá (`config.correoDiario.hora`, en `jobs/programador.ts`), uno por usuario y día (`preferencias.ultimo_resumen`). Sin SMTP no se programa. Si a esa hora hay una revisión corriendo, espera a que termine (hasta 20 minutos). Sale después de la revisión programada de las 8:30, así que trae lo de ese día; si la revisión no corrió o no terminó, el correo lo dice ("La revisión de hoy todavía no ha corrido") y muestra lo de la última revisión terminada.
- **Qué lleva** (armado puro en `domain/resumen-correo.ts`, datos de `servicios/bandeja.ts`, `avisos.ts` y `consultas.ts`): novedades sin revisar y avisos urgentes (conteos); novedades sin revisar con fecha oficial desde el día hábil anterior o detectadas desde entonces (tipo, radicado, despacho, fecha oficial y enlace a la fuente); audiencias, enlaces de expediente por vencer y tareas con fecha de los próximos 7 días, con los rótulos de `domain/cadencia.ts` ("Audiencia mañana", "El enlace vence en 3 días", "Tarea vencida"); y el estado de la revisión: si una fuente no respondió dice "Hoy no se revisó CPNU (n procesos)", nunca "sin novedades". Asunto con conteos ("LitiGO · 3 novedades y 1 audiencia esta semana"). HTML con estilos en línea más texto plano, encabezado `List-Unsubscribe` y pie con el aviso informativo, el enlace a LitiGO (`OAUTH_URL_BASE/bandeja`) y el de baja (`OAUTH_URL_BASE/api/baja/<token>`, pasa por el proxy `/api` del front).
- **Qué no lleva:** nombres de partes, anotaciones, asuntos ni cuerpos de correo, ni el título o la nota de las tareas (los escribe el abogado y pueden traer nombres). Los procesos con reserva salen como "Proceso con reserva", sin radicado, despacho, fecha ni enlace. Tampoco el enlace del expediente ni el de la sala virtual: se abren en LitiGO.
- **Bitácora:** `resumen_correo` con conteos (`novedades`, `audiencias`, `enlaces`, `tareas`, `reservados`, y `prueba` si lo es), `resumen_correo_prueba`, `resumen_correo_preferencia`, `resumen_correo_baja` y `resumen_correo_fallo` con el código de error. Nunca el contenido ni la dirección.
- Si el envío a un usuario falla, los demás siguen y su día queda sin marcar. Pruebas: `npx tsx --test src/domain/resumen-correo.test.ts src/servicios/correo-diario.test.ts` (transporte `jsonTransport` de nodemailer y base temporal; no sale ningún correo).

---

## 5. Cómo está conectado el front

- `web/src/lib/api.ts` es el único archivo que llama a la API. La dirección sale de `NEXT_PUBLIC_API_URL` (por defecto `http://localhost:3001`). La sesión se guarda en `sessionStorage`: dura lo que dure la pestaña.
- `web/src/lib/data.ts` tiene los tipos y las utilidades de formato. Ya no tiene datos simulados.
- `Bandeja` (`bandeja.tsx`) carga los datos y los reparte por el contexto (`useBandeja()` en `estado.tsx`). Ningún componente importa datos directamente.
- Cada acción cambia la pantalla de inmediato y luego se guarda. Si el servidor la rechaza, la pantalla vuelve a lo guardado y avisa.
- El proceso de una novedad, solicitud o audiencia se busca con `procesoPorId(id)` del contexto. La API garantiza que existe.

---

## 6. Fuentes externas: qué se puede y qué no

Basado en el reto y en el manual técnico del robot "Shelly", que sirve de referencia:

| Fuente | Acceso | Qué nos da | Notas |
|---|---|---|---|
| **CPNU** API v2 (`consultaprocesos.ramajudicial.gov.co:448/api/v2/`) | Pública, sin clave | Proceso, detalle, actuaciones y documentos adjuntos | Una petición a la vez, con 3 s de pausa. Es inestable: a ratos responde 503, 404 a procesos que existen, o no contesta; se reintenta y, si sigue sin responder, se marca "Hoy no se revisó". **Pendiente:** consultar las instancias 01 a 06 (los últimos 2 dígitos del radicado) |
| **SAMAI** | Por Croma, la plataforma de datos del hackatón (`CROMA_API_KEY`) | Proceso y actuaciones de lo contencioso administrativo; de ahí salen las etapas de los memoriales | Cada proceso consultado gasta créditos: no se repite la revisión si la última tiene menos de 30 minutos |
| **API simulada del Consejo de Estado** | La entrega el reto | Procesos, **solicitudes (etapas)**, actuaciones, **audiencias** y eventos | **Pendiente: URL y documentación**. Preguntar al mentor |
| **Publicaciones Procesales** | Solo web, sin API | Estados, autos y traslados por despacho | Consulta programada por despacho. El PDF tiene URL pública y va en `documento.enlaces` |
| **Correo inscrito** | Buzón del usuario | **Enlaces del SGDE + vencimiento** y **citaciones a audiencia** | Hoy se leen de una carpeta (`backend/data/fixtures/correos`, inventados). **Pendiente:** conectar un buzón real |
| **SGDE** (Alfresco) | La app no entra | Solo el enlace y el vencimiento que llegan al correo | El expediente lo abre el abogado con su propio código |
| TYBA / Justicia XXI | Anti robot | — | Fuera del MVP |

---

## 7. Datos de prueba

- El set del reto trae **20 a 25 procesos sintéticos** del Consejo de Estado, en JSON o CSV.
- Los datos de prueba del backend están en `backend/data/fixtures`: 5 procesos, 29 novedades (7 sin leer), 4 solicitudes y 2 audiencias.
- El simulado que traía el front (20 procesos) quedó en el historial de git: `git show 21b67e8:web/src/lib/data.ts`.

| Caso que la demo necesita | ¿Está en los datos de prueba? |
|---|---|
| Acceso vencido | Sí |
| Acceso por vencer en 3 días (el 15 de diciembre) | Sí. Faltan casos a 1 y 2 días |
| Actuación deduplicada: entre la CPNU y Publicaciones, y entre SAMAI y el correo que la notifica (`tambienEn`) | Sí |
| Audiencias en los próximos 7 días (15 y 17 de diciembre) | Sí |
| Proceso con reserva | No. Se puede mostrar agregando un radicado de familia |
| Juzgado que no registra en la CPNU y solo publica en Publicaciones | No |
| Proceso sin cubrir hoy, con sus fuentes en fallo | No |

---

## 8. Recorrido obligatorio de la demo

Esto es lo que el back debe respaldar:

1. **Ingresar** con el correo → `POST /api/auth/correo`.
2. **Ver procesos y expedientes compartidos** → `GET /api/bandeja` (`procesos[].acceso`).
3. **Identificar novedades** desde la última revisión → `novedades[]` + `leida`.
4. **Recuperar un expediente vencido** → `POST /api/procesos/:id/solicitud-acceso`; cuando el despacho responde, el enlace nuevo llega por el buzón o se registra con `POST /api/accesos`.
5. **Consultar un memorial** y su etapa → `solicitudes[]`.
6. **Revisar la próxima audiencia** → `audiencias[]`.
7. **Recibir el resumen** de lo que requiere atención → lo arma el front con los mismos datos.

Meta del reto: **< 2 minutos** para saber qué cambió y qué requiere atención, y **100 %** de novedades y enlaces visibles, sin que falte ninguno.

---

## 9. Preguntas abiertas (para el mentor)

- URL y documentación de la **API simulada del Consejo de Estado**.
- ¿Entregan los **correos sintéticos** o los generamos nosotros? ¿En qué formato?
- ¿Se puede usar la **API de la CPNU en vivo** en la demo? ¿Con qué límite?
- ¿El login debe ser **OAuth real** (Gmail u Outlook) o basta simularlo?
- ¿Cómo marca el set los **procesos con reserva**?

---

## 10. Ingreso con Google y Microsoft

OAuth 2.0 / OpenID Connect con PKCE (S256), sin librerías: `fetch` y `node:crypto`. Proveedores y reglas en `backend/src/connectors/oauth.ts`; rutas en `backend/src/api/oauth.ts`. Aquí **sí se comprueba de quién es el correo**: lo verificó el proveedor. El ingreso solo con el correo sigue igual, para el demo y el jurado.

| Ruta (sin sesión) | Qué hace |
|---|---|
| GET `/api/oauth/:proveedor/iniciar?volver=/bandeja` | `proveedor` = `google` o `microsoft`. Guarda en memoria el `state`, el verificador PKCE y el `nonce` (un solo uso, vencen a los 10 minutos) y redirige al proveedor. `volver` solo se acepta si es una ruta relativa que empieza por `/`; si no, se ignora. Proveedor sin configurar → `404` |
| GET `/api/oauth/:proveedor/callback` | Valida el `state`, canjea el código con el verificador, lee el correo verificado, crea la sesión (`ingresar(correo, undefined, nombre)` y la misma lógica del modo jurado que el ingreso por correo, `alEntrar` en `servicios/jurado.ts`) y redirige a `<OAUTH_URL_BASE>/#sesion=<token>` (más `&volver=<ruta>` si se pidió). Si algo falla, a `<OAUTH_URL_BASE>/?error=<código>` |

- **Códigos de error:** `cancelado` (la persona canceló), `vencido` (state inexistente, usado o de más de 10 minutos), `correo_no_verificado`, `sin_correo`, `proveedor` (cualquier otra falla). Nunca llevan el detalle del proveedor.
- **Correo verificado.** Google: `email` del userinfo con `email_verified` en `true`. Microsoft: en cuentas personales, el correo de la cuenta; en cuentas de trabajo o estudio, `email` solo si Microsoft confirma el dominio (`xms_edov`), y si no, `preferred_username` con formato de correo (su dominio debe estar verificado en el tenant). El `email` que escribe un administrador no basta: así nadie entra a la cuenta de otro creando un tenant propio.
- El `id_token` se lee sin comprobar la firma porque llega directo del endpoint de token por TLS (OpenID Connect Core 3.1.3.7); sí se comprueban `aud`, `nonce`, `iss` y, en Microsoft, el tenant.
- **Tokens del proveedor:** viven solo en memoria durante el callback; no se guardan ni se registran. La ruta del callback no deja la URL (que trae el código) en el registro de pedidos. En la bitácora queda `ingreso_oauth` con `{ proveedor }`.
- **Front:** `web/src/components/login/ingreso-proveedores.tsx` muestra "Continuar con Google" y "Continuar con Microsoft" solo si `getCapacidades()` los trae en `true`, y traduce `?error=`. Al volver, `tomarSesionDelProveedor()` (`web/src/lib/api.ts`) guarda `#sesion=` en `sessionStorage` (`radicado-sesion`), borra el fragmento con `history.replaceState` y entra a `/bandeja` (o a `volver`).
- **Pruebas:** `cd backend && npx tsx --test src/connectors/oauth.test.ts src/api/oauth.test.ts` (PKCE, state de un solo uso y vencido, `volver`, reglas de correo, y el callback completo contra un proveedor falso con base SQLite temporal).

**Variables (`backend/.env`):**

| Variable | Qué es |
|---|---|
| `OAUTH_URL_BASE` | Dirección pública del front, sin `/` final (`http://localhost:3000` en local; la URL del túnel en el jurado). Los callbacks pasan por el proxy `/api` del front |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Cliente OAuth de Google. Vacías = no aparece el botón |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | Registro de la app en Microsoft Entra. Vacías = no aparece el botón |
| `MICROSOFT_TENANT` | `common` (personales y de organización, por defecto), `organizations`, `consumers` o el GUID de un tenant |

### Configurar Google y Microsoft

**URIs de redirección** (deben coincidir letra por letra con `OAUTH_URL_BASE`):
`<OAUTH_URL_BASE>/api/oauth/google/callback` y `<OAUTH_URL_BASE>/api/oauth/microsoft/callback`. En local: `http://localhost:3000/api/oauth/google/callback`. Con el túnel del jurado la URL cambia en cada arranque, así que hay que volver a registrarla y cambiar `OAUTH_URL_BASE`; para algo estable hace falta un túnel con nombre.

**Google** (https://console.cloud.google.com):
1. Crear un proyecto → "APIs y servicios" → "Pantalla de consentimiento de OAuth": tipo **Externo**, nombre de la app y correo de soporte. Alcances: `openid`, `email` y `profile` (no son sensibles: no piden verificación de Google).
2. Mientras la app esté en modo **Prueba** (testing), solo entran los **usuarios de prueba** que se agreguen en esa pantalla (hasta 100). Para abrirla a cualquiera, "Publicar la app".
3. "Credenciales" → "Crear credenciales" → **ID de cliente de OAuth** → tipo **Aplicación web**. En "URIs de redireccionamiento autorizados" va la URI de arriba. El ID y el secreto van a `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

**Microsoft** (https://entra.microsoft.com → "Identidad" → "Aplicaciones" → "Registros de aplicaciones" → "Nuevo registro"):
1. Tipos de cuenta: **"Cuentas en cualquier directorio organizativo y cuentas personales de Microsoft"** (con `MICROSOFT_TENANT=common`). Así entran tanto Outlook/Hotmail como cuentas de una firma o entidad.
2. URI de redirección: plataforma **Web**, con la URI de arriba.
3. "Certificados y secretos" → "Nuevo secreto de cliente": el **valor** (no el id del secreto) va a `MICROSOFT_CLIENT_SECRET`; el "Id. de aplicación (cliente)" va a `MICROSOFT_CLIENT_ID`. El secreto vence: anotar la fecha.
4. Permisos: bastan los de OpenID (`openid`, `email`, `profile`), que no piden consentimiento del administrador. Opcional: en "Configuración de token" agregar la notificación opcional `xms_edov` al token de id para aceptar el `email` de cuentas de organización con dominio confirmado; sin ella se usa el nombre de inicio de sesión.

## Gmail conectado (solo lectura) y respuestas de trámite

Idea tomada de VIGILO (MIT). Código: `backend/src/correo/gmail.ts` (consentimiento, canje, renovación, revocación, búsqueda y decodificación), `correo/ia.ts` (lectura con IA y validación literal), `correo/respuestas.ts` (plantillas, puras), `servicios/gmail.ts` y `api/gmail.ts`. Aparte del ingreso con Google: consentimiento, PKCE y `state` propios.

- **Permiso:** `openid email https://www.googleapis.com/auth/gmail.readonly`. Nunca se pide permiso de envío.
- **Token de acceso:** solo en memoria (vence en una hora; si el servidor se reinicia, se vuelve a conectar).
- **Revisión automática** (casilla): pide `access_type=offline` + `prompt=consent` solo si hay `TOKENS_LLAVE`. La llave de renovación se guarda cifrada con AES-256-GCM en `buzones.renovacion_cifrada`; con ella cada corrida saca un token nuevo. Si Google la rechaza (`invalid_grant`), se borra y la corrida avisa "Gmail retiró el permiso".
- **Qué se lee:** `newer_than:30d` de los dominios de `config.correo.dominiosOficiales` y lo que la abogada se reenvió desde su cuenta mencionándolos (`from:me`). Hasta 100 mensajes, `format=full`; texto plano o HTML sin etiquetas, en memoria. Los adjuntos no se descargan. Un correo que dice ser de la Rama sin SPF/DKIM/DMARC aprobado por Gmail (`Authentication-Results`) se bloquea.
- **Tubería:** los correos de Gmail entran a `procesarBuzon` junto con los de la carpeta, con la misma regla de destinatario (`to`/`cc`/`delivered-to` = correo con que ingresó o correo conectado). Se lee al conectar y con "Buscar ahora"; en cada corrida solo con revisión automática. Actualiza `buzones.ultima_lectura`. Si Gmail falla, va a `avisos` de la corrida y lo demás sigue.
- **IA** (solo con `ANTHROPIC_API_KEY`, esfuerzo `low`, máximo 10 por corrida, sin IA en reservados): correos oficiales con radicado que `clasificar.ts` deja como `otro_oficial`. El texto va por `tapar()`. El modelo devuelve solo listas cerradas: `tipo` (citacion_audiencia, expediente_compartido, notificacion_providencia, requerimiento, acuse, otro), `pideAlgo` y propuestas de audiencia. Fecha, hora y enlace deben estar escritos en el correo y se vuelven a leer en código; si no coinciden, se descartan (la hora queda vacía). Las válidas van a `propuestas_audiencia` (origen `correo`, `fuente_url` = `https://mail.google.com/mail/u/0/#all/<id>`): no entran solas a la agenda. Cada correo se lee una vez (`lecturas_ia`). La novedad dice el tipo con el rótulo "Leído con IA: verifica en la fuente".
- **Metadatos guardados:** tabla `mensajes_correo` (tipo, fecha, radicado, fecha de audiencia, si trae sala y la dirección oficial que lo envió). Nunca asunto ni cuerpo.

### Endpoints

| Método | Ruta | Sesión | Qué hace |
|---|---|---|---|
| POST | `/api/gmail/pase` | sí | `{ pase }`: aleatorio, de un solo uso, vence en 1 min. 503 si Google no está configurado |
| GET | `/api/gmail/conectar?pase=…&automatico=1` | pase | 302 a Google. El navegador no manda `Authorization` en una navegación: por eso el pase, y la sesión nunca va en una URL |
| GET | `/api/oauth/gmail/callback` | state | Canjea, guarda y lee el buzón por detrás; vuelve a `{OAUTH_URL_BASE}/bandeja?gmail=conectado\|cancelado\|sin_permiso\|vencido\|error` |
| GET | `/api/gmail/estado` | sí | `{ disponible, automaticoDisponible, conectado, correo, automatico, ultimaLectura, leyendo }` |
| POST | `/api/gmail/buscar` | sí | "Buscar ahora" por detrás: `{ iniciada: true }`; 409 si no está conectado |
| POST | `/api/gmail/desconectar` | sí | Revoca en Google (`oauth2.googleapis.com/revoke`) y borra el buzón: `{ ok, revocado }` |
| GET | `/api/gmail/borradores?mensaje=<id>` | sí | `{ enGmail, borradores[] }` de un correo; 404 si no admite respuesta |

Las rutas de conectar y del callback no se escriben en el log (llevan el pase o el código en la URL).

### Respuestas de trámite (`Novedad.respuestaCorreo`)

Las novedades que llegaron por correo traen `respuestaCorreo: { enGmail: string | null, borradores: BorradorRespuesta[] }` con `BorradorRespuesta = { accion, titulo, para, asunto, cuerpo, faltan, gmail, mailto }`. Acciones: `confirmar_recibo`, `confirmar_asistencia`, `pedir_enlace_audiencia` (si el correo no trae sala), `pedir_enlace_expediente` (no en lo contencioso: va por la ventanilla de SAMAI) y `enviar_datos_contacto`. Requerimientos y acuses no tienen plantilla. El texto lo arma la plantilla con lo que consta (radicado, despacho, fechas) y lo desconocido entre [corchetes]; el modelo no escribe ni elige destinatario. `para` es el remitente oficial (salvo buzones que solo envían, como SAMAI) o el correo del despacho del proceso; si ninguno es de un dominio oficial, no hay borradores. `gmail` abre la redacción de Gmail (`https://mail.google.com/mail/?view=cm&to=…&su=…&body=…`) y `mailto` cualquier programa de correo. **La app no envía nada.**

### Configuración

`GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (cliente OAuth web de Google Cloud con la API de Gmail habilitada y el alcance `gmail.readonly` en la pantalla de consentimiento), redirect URI autorizada `{OAUTH_URL_BASE}/api/oauth/gmail/callback`, y para la revisión automática `TOKENS_LLAVE` (`openssl rand -base64 32`). Cambiar `TOKENS_LLAVE` obliga a volver a conectar. Pruebas: `npx tsx --test src/correo/gmail.test.ts src/correo/ia.test.ts src/correo/respuestas.test.ts` (servidor de Gmail falso y `modeloSimulado`).
