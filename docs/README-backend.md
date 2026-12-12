# Radicado Al Día: guía para el backend

Reto "Mis procesos al día", GovTech Hackathon 2026 (Rama Judicial y Consejo de Estado).

Este documento explica:

- qué existe hoy en el frontend;
- qué datos espera cada pantalla;
- qué tiene que construir el backend para que todo encaje sin tocar la interfaz.

> **Estado actual:** el frontend está completo y corre **solo con datos simulados**. Todo sale de `web/src/lib/data.ts`. El trabajo del backend es **reemplazar ese archivo por una API** que devuelva exactamente las mismas formas de datos.

---

## 1. Cómo correr el frontend

```bash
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
| `/` | Login: correo inscrito → token del SGDE → pantalla "Preparando tu bandeja" |
| `/bandeja` | La aplicación (una sola página con carpetas en el sidebar) |

**Archivos clave:**

```
web/src/
├─ lib/
│  ├─ data.ts        ← TODOS los datos simulados y los tipos. Es lo que se reemplaza.
│  ├─ etapas.ts      ← colores del flujo de solicitudes
│  └─ fuentes.ts     ← tipografía de la marca
├─ app/
│  ├─ page.tsx       ← login
│  └─ bandeja/       ← monta <Bandeja/>
└─ components/bandeja/
   ├─ bandeja.tsx    ← estructura general, header, sidebar, estado global (contexto)
   ├─ estado.tsx     ← tipo del contexto (BandejaCtx): acciones que el back debe respaldar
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
3. **Reserva.** Los procesos de familia, de menores y similares se marcan con `reserva: true`. Para ellos **no se envían** partes ni clase de proceso: solo despacho, radicado y estado del acceso. Se cumple la Ley 1581 de 2012.
4. **Cada usuario ve solo** sus procesos y los expedientes compartidos a **su** correo.
5. **No se conceden ni se evaden permisos.** El acceso lo otorga el despacho; nosotros solo organizamos enlaces y estados.
6. **No** se calculan términos, **no** se recomienda estrategia y **no** se presentan recursos. Los resúmenes de IA describen hechos y nunca valoran jurídicamente.
7. **Consultas a portales públicos programadas, no masivas.** Se aplican rate limiting y caché. La CPNU bloquea ráfagas: se usan 3 s entre peticiones y reintento ante 429/5xx.
8. **Sin licencias pagas.** Todo con software abierto.
9. **Trazabilidad:** una bitácora de quién vio qué.

---

## 3. Modelo de datos (el contrato)

Los tipos están en `web/src/lib/data.ts`. **El JSON de la API debe tener estas mismas formas.** Las fechas van siempre en **ISO 8601 con zona** (`2026-12-11T16:20:00-05:00`). El front formatea todo en `America/Bogota`.

### 3.1 Enumeraciones

```ts
type Fuente        = "CPNU" | "SAMAI" | "Publicaciones Procesales" | "Correo inscrito";
type Jurisdiccion  = "Contencioso administrativo" | "Civil" | "Laboral" | "Familia";
type EstadoAcceso  = "vigente" | "por_vencer" | "vencido" | "sin_acceso";
type TipoNovedad   = "Auto" | "Estado" | "Actuación" | "Providencia" | "Oficio"
                   | "Memorial" | "Expediente compartido" | "Citación";
const ETAPAS       = ["Radicada", "Recibida", "Incorporada", "En revisión", "Tramitada"]; // índice 0..4
```

> Si una fuente devuelve un tipo de actuación que no está en `TipoNovedad`, **mapéalo** al más cercano. Si no encaja en ninguno, usa `"Actuación"`. El front colorea y filtra por estos valores exactos.

### 3.2 `Proceso`

```ts
interface Proceso {
  id: string;
  radicado: string;          // 23 dígitos, sin guiones ni espacios
  despacho: string;          // nombre legible del juzgado o tribunal
  correoDespacho: string;    // a dónde se pide un nuevo acceso
  ciudad: string;
  jurisdiccion: Jurisdiccion;
  clase: string;             // p. ej. "Nulidad y restablecimiento del derecho"
  demandante: string;        // NO enviar si reserva = true
  demandado: string;         // NO enviar si reserva = true
  reserva?: boolean;
  fuente: Fuente;            // fuente principal del proceso
  acceso: {
    estado: EstadoAcceso;
    vence?: string;          // ISO: fecha de vencimiento del enlace del SGDE
    compartido?: string;     // ISO: fecha del correo del despacho que trajo el enlace
  };
}
```

**Cómo calcular `acceso.estado`.** Lo calcula el back, y el front solo lo muestra.

| Estado | Condición |
|---|---|
| `sin_acceso` | No hay enlace compartido al correo para ese radicado |
| `vencido` | `vence` < ahora, o el enlace respondió vencido o sin permiso al intentar abrirlo |
| `por_vencer` | Vence en **3 días o menos**. Para la alerta temprana, este es el criterio que usa el front |
| `vigente` | Todo lo demás |

**De dónde sale cada campo:**

| Campo | Fuente real |
|---|---|
| `radicado`, `despacho`, `ciudad`, `clase`, partes | CPNU `Procesos/Consulta/NumeroRadicacion` y `Proceso/Detalle/{idProceso}` (`esPrivado` → `reserva`). En lo contencioso, la API simulada del Consejo de Estado |
| `acceso.compartido`, `acceso.vence`, enlace | **El correo del despacho** que llega al buzón inscrito (enlace del SGDE + clave temporal + vencimiento). Ninguna API pública da el vencimiento: hay que sacarlo del correo |
| `correoDespacho` | Directorio de la Rama o el remitente del correo del despacho |

### 3.3 `Novedad`

```ts
interface Novedad {
  id: string;
  procesoId: string;
  tipo: TipoNovedad;
  titulo: string;            // texto corto de la actuación (se usa poco en la UI)
  resumen: string;           // REGISTRO OFICIAL: anotación textual de la fuente, sin interpretar
  fecha: string;             // ISO: FECHA OFICIAL de la actuación
  fuente: Fuente;
  url: string;               // enlace a la fuente oficial
  leida: boolean;            // estado de lectura del usuario
  tambienEn?: Fuente[];      // la misma actuación vista en otras fuentes (se deduplica)
  documento?: {
    nombre: string;          // p. ej. "Auto_admite_2025-00312.pdf"
    estado: "guardado" | "enlace" | "pendiente";
    origen: string;          // dónde está: "CPNU (documento adjunto)", "Expediente SGDE"...
  };
  resumenIA?: string;        // 1 frase, informativo, SIN valoración jurídica
}
```

**Qué muestra el front y por qué importa:**

- **En la lista** solo se muestran datos **seguros**: radicado, despacho, tipo, fuente y hora. No se muestra el `titulo`, porque podría estar mal interpretado.
- **En el detalle**, `resumen` aparece como "Qué dice la fuente", es decir, la **anotación textual**. `resumenIA` va aparte, marcado como automático. No los mezcles.

**Mapeo desde la CPNU** (`Proceso/Actuaciones/{idProceso}`):

| CPNU | Novedad |
|---|---|
| `idRegActuacion` | parte del `id`; sirve también para deduplicar y para comparar contra lo ya guardado |
| `actuacion` | `tipo`, mapeado a `TipoNovedad`, y `titulo` |
| `anotacion` | `resumen` (registro oficial) |
| `fechaActuacion` | `fecha` |
| `conDocumentos` + `Proceso/DocumentosActuacion/{idRegActuacion}` | `documento` (nombre y ubicación; **no** se guarda el contenido) |

**Deduplicación.** Si la misma actuación aparece en la CPNU y en Publicaciones o SAMAI (mismo proceso, misma fecha y mismo auto), se manda **un solo registro**: la fuente principal en `fuente` y las demás en `tambienEn`.

**`documento.estado`:**

| Estado | Significado |
|---|---|
| `guardado` | Se localizó el archivo en la CPNU o el SGDE; lo abrimos en la fuente |
| `enlace` | Tiene URL pública directa (Publicaciones Procesales) |
| `pendiente` | No apareció en ninguna fuente. El front muestra "leer el auto del <fecha>" |

### 3.4 `Solicitud` (memoriales y solicitudes)

```ts
interface Solicitud {
  id: string;
  procesoId: string;
  asunto: string;            // "Alegatos de conclusión"
  etapa: number;             // 0..4 → ETAPAS
  historial: string[];       // ISO de cada etapa alcanzada; historial[i] = fecha en que llegó a ETAPAS[i]
  canal: string;             // "Ventanilla virtual SAMAI" | "Correo del despacho"...
}
```

**Las etapas no salen de la CPNU.** Hay que tomarlas de la **API simulada del Consejo de Estado** (recurso "solicitudes"). Como respaldo, se pueden inferir de actuaciones de la CPNU del tipo "memorial recibido", "al despacho", etc.

El front deriva de `historial` dos cosas: la "fecha del último movimiento" y "sin movimiento hace N días".

### 3.5 `Audiencia`

```ts
interface Audiencia {
  id: string;
  procesoId: string;
  tipo: string;              // "Audiencia inicial (art. 180 CPACA)"
  fecha: string;             // ISO con hora
  modalidad: "Virtual" | "Presencial";
  lugar: string;             // enlace de la sala o dirección
  fuente: Fuente;            // normalmente "Correo inscrito" (citación) o SAMAI
}
```

Las audiencias salen de las citaciones que llegan al correo y del portal de audiencias de SAMAI. El front genera el `.ics` por su cuenta.

### 3.6 Cobertura y corridas del robot (vista "Cobertura")

```ts
type Medio       = "cpnu" | "samai" | "pub" | "sgde" | "od" | "tyba" | "j21";
type EstadoMedio = "ok" | "fallo" | "pend" | "tuyo" | "falta" | "na";

interface ResultadoMedio { estado: EstadoMedio; filas?: string; nota?: string; }
// COBERTURA: Record<procesoId, Record<Medio, ResultadoMedio>>

interface Corrida {
  id: string;
  inicio: string;            // ISO
  modo: "Completa" | "Reintento" | "Tarde" | "Manual";
  duracion: string;          // "6 min 41 s"
  revisados: number;
  total: number;
  fallos: number;
  quien: string;             // "Programada" o el nombre del usuario
}
```

Las filas de control siguen la lógica del manual de Shelly: `R+IDS`, `A`, `DOC`, `NO`, `ERR`, `D+P` y `S+F`.

**Regla clave:** si un medio no dejó su fila de control, el estado es **"hoy no se revisó"**, **nunca** "sin novedades".

Un proceso está **cubierto** si `cpnu`, `samai`, `pub` o `sgde` quedó en `ok`.

### 3.7 Usuario y tiempos

```ts
USUARIO = { nombre, correo, tarjeta }     // correo = el inscrito en el Registro Nacional de Abogados
ULTIMA_REVISION                           // última vez que el usuario revisó (define qué es "nuevo")
ULTIMA_SINCRONIZACION                     // última corrida del robot (va en el header)
```

> `AHORA` está **fijo** en `2026-12-12 08:05` para que la demo sea reproducible. Con datos reales se reemplaza por `new Date()`.

---

## 4. Endpoints propuestos

Esta es una propuesta para cubrir la interfaz tal como está hoy. Los nombres se pueden ajustar; **las formas de respuesta, no**.

### Autenticación (pantalla `/`)

| Método | Ruta | Cuerpo / respuesta |
|---|---|---|
| POST | `/api/auth/correo` | `{ correo }` → `{ ok }`. Verifica que el correo esté inscrito y dispara o espera el token |
| POST | `/api/auth/token` | `{ correo, token }` → `{ sesion, usuario: USUARIO }`. Hoy el front solo exige ≥ 6 caracteres |

Después del token, el front muestra una pantalla de carga con cinco pasos:

1. Correo verificado.
2. Token del SGDE validado.
3. N enlaces encontrados.
4. Novedades consultadas.
5. N procesos organizados.

Si el back puede devolver esos conteos, mejor.

### Lectura (todo el tablero)

| Método | Ruta | Devuelve |
|---|---|---|
| GET | `/api/bandeja` | Todo en una sola llamada: `{ usuario, procesos[], novedades[], solicitudes[], audiencias[], cobertura, corridas[], ultimaRevision, ultimaSincronizacion, proximaCorrida }` |

> Recomendación: **un solo endpoint agregado** para el MVP. El front ya tiene todo en memoria y filtra y ordena del lado del cliente. Con 20 a 25 procesos no vale la pena paginar.

### Acciones (las que hoy se simulan en el contexto, `estado.tsx`)

| Acción en la UI | Método | Ruta | Cuerpo |
|---|---|---|---|
| Abrir una novedad / "Marcar como leída o no leída" | PATCH | `/api/novedades/:id` | `{ leida: boolean }` |
| "Marcar todo como leído" | POST | `/api/novedades/leer-todas` | — |
| ✓ "Listo, ya lo revisé" (la quita de la lista) | PATCH | `/api/novedades/:id` | `{ archivada: true }` (y `false` para **Deshacer**) |
| "Solicitar nuevo acceso" / "Pedir renovación" | POST | `/api/procesos/:id/solicitud-acceso` | → `{ enviada: ISO }`. Envía el correo prellenado al `correoDespacho` **desde el correo inscrito** |
| "Agregar por radicado" (23 dígitos) | POST | `/api/procesos` | `{ radicado }` → `Proceso` |
| "Ejecutar ahora" (Cobertura) | POST | `/api/corridas` | `{ modo: "Manual" }` → `Corrida`. Ideal: devolver el progreso por pasos (ver `PASOS_CORRIDA` en `cobertura.tsx`) |
| Bitácora de accesos | POST | `/api/bitacora` | `{ recurso, id }`. Trazabilidad que pide el reto |

Para que el front lo pueda mostrar, faltan dos campos en el tipo `Novedad`:

- **`archivada`**: hoy vive solo en el estado del cliente.
- **`solicitudAcceso`**: va en `Proceso`, como la fecha de la solicitud enviada.

---

## 5. Cómo conectar el front con la API

1. Crear `web/src/lib/api.ts` con `getBandeja()` y las acciones de la sección 4.
2. En `bandeja.tsx`, el componente `Bandeja` ya centraliza el estado:
   - `procesos`, `leidas`, `archivadas`, `solicitudesAcceso` y `corridas`.
   - Reemplazar los `useState` iniciales con lo que devuelva `getBandeja()`.
   - Hacer que cada acción del contexto (`marcar`, `marcarTodas`, `archivar`, `enviarSolicitudAcceso`, `agregarProceso`, `ejecutar`) llame al endpoint correspondiente y actualice el estado de forma optimista.
3. Las listas y los componentes importan `NOVEDADES`, `SOLICITUDES`, `AUDIENCIAS`, `COBERTURA` y `procesoPorId` directamente desde `data.ts`. Hay que **pasarlos por el contexto** o por un store, en lugar de importarlos de forma estática. Basta con buscar `from "@/lib/data"`.
4. Cambiar `AHORA` por la hora real del servidor.
5. Los helpers de formato (`formatoRadicado`, `fechaLarga`, `textoAcceso`, `diasHasta`…) **se quedan en el front**.

---

## 6. Fuentes externas: qué se puede y qué no

Basado en el reto y en el manual técnico del robot "Shelly", que sirve de referencia:

| Fuente | Acceso | Qué nos da | Notas |
|---|---|---|---|
| **CPNU** API v2 (`consultaprocesos.ramajudicial.gov.co:448/api/v2/`) | Pública, sin clave | Proceso, detalle, actuaciones y documentos adjuntos | 3 s entre peticiones; ante 429/5xx esperar 20 s, con 3 intentos. Consultar también las **instancias 00 a 06** (los últimos 2 dígitos del radicado) |
| **API simulada del Consejo de Estado** | La entrega el reto | Procesos, **solicitudes (etapas)**, actuaciones, **audiencias** y eventos | **Pendiente: URL y documentación**. Preguntar al mentor |
| **Publicaciones Procesales** | Solo web, sin API | Estados, autos y traslados por despacho | Scraping programado por despacho, desde la última revisión buena. El PDF tiene URL pública (`documento.estado = "enlace"`) |
| **Correo inscrito** | Buzón del usuario | **Enlaces del SGDE + vencimiento** y **citaciones a audiencia** | Para el reto se usan **correos sintéticos** (.eml o JSON con enlace, radicado, despacho, fecha de envío y vencimiento). Si no los entregan, los generamos nosotros |
| **SGDE** (Alfresco) | Con la sesión del usuario | Ubicar la carpeta del expediente y comprobar el acceso | `people/-me-` = 200 → sesión válida. El estado del enlace se conoce **al intentar abrirlo**. **No guardar el contenido** |
| TYBA / Justicia XXI | Anti robot | — | Fuera del MVP |

---

## 7. Datos de prueba

- El set del reto trae **20 a 25 procesos sintéticos** del Consejo de Estado, en JSON o CSV.
- El simulado actual tiene **20 procesos**, **16 novedades** (9 sin leer), **7 solicitudes** y **5 audiencias**. Úsalo como fixture de referencia: si la API devuelve algo equivalente, la UI se ve igual.

**Casos que la demo necesita** (están en `data.ts`; consérvalos en el seed):

- Accesos **vencidos** (p9, p1) y **por vencer** en 1, 2 y 3 días (p6, p2, p13).
- Un proceso **con reserva** (p12, familia).
- Un juzgado que **no registra en la CPNU** y solo publica en Publicaciones (p11, Guaduas).
- Una actuación **deduplicada** entre la CPNU y Publicaciones (`tambienEn`).
- Un documento **pendiente**.
- Un proceso **sin cubrir hoy**, con todas sus fuentes en fallo (p17).
- Audiencias en los próximos 7 días (15, 16 y 18 de diciembre).

---

## 8. Recorrido obligatorio de la demo

Esto es lo que el back debe respaldar:

1. **Ingresar** con el correo → `POST /api/auth/*`.
2. **Ver procesos y expedientes compartidos** → `GET /api/bandeja` (`procesos[].acceso`).
3. **Identificar novedades** desde la última revisión → `novedades[]` + `leida`.
4. **Recuperar un expediente vencido** → `POST /api/procesos/:id/solicitud-acceso`.
5. **Consultar un memorial** y su etapa → `solicitudes[]`.
6. **Revisar la próxima audiencia** → `audiencias[]`.
7. **Recibir el resumen** de lo que requiere atención → lo arma el front con los mismos datos.

Meta del reto: **< 2 minutos** para saber qué cambió y qué requiere atención, y **100 %** de novedades y enlaces visibles, sin que falte ninguno.

---

## 9. Preguntas abiertas (para el mentor)

- URL y documentación de la **API simulada del Consejo de Estado**.
- ¿Entregan los **correos sintéticos** o los generamos nosotros? ¿En qué formato?
- ¿Se puede usar la **API de la CPNU en vivo** en la demo? ¿Con qué límite?
- ¿Cómo se simula el **estado de un enlace** (un campo o un endpoint para "intentar abrir")?
- ¿El login debe ser **OAuth real** (Gmail u Outlook) o basta simularlo?
- ¿Cómo marca el set los **procesos con reserva**?
