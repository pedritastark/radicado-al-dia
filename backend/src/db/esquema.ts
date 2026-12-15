// Esquema de la base. Solo metadatos: nunca contenido de expedientes, cuerpos de correo ni claves.
export const ESQUEMA = /* sql */ `
CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY,
  correo TEXT UNIQUE NOT NULL,
  cedula TEXT,
  nombre TEXT,
  sirna_estado TEXT,              -- VIGENTE, no_verificado, etc.
  creado TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sesiones (
  token TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  creado TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS procesos (
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  radicado TEXT NOT NULL,
  jurisdiccion TEXT NOT NULL,     -- ordinaria | contencioso | laboral_siugj
  despacho TEXT,
  codigo_despacho TEXT,
  clase TEXT,
  reservado INTEGER NOT NULL DEFAULT 0,
  origenes TEXT NOT NULL DEFAULT '[]',   -- JSON: correo | mock_ce | samai_nombre | manual
  confirmado INTEGER NOT NULL DEFAULT 1, -- 0 si salió de una búsqueda por nombre y falta que el abogado lo confirme
  ultima_actuacion TEXT,
  url_fuente TEXT,
  url_expediente TEXT,
  ciudad TEXT,                    -- del juzgado, según el directorio oficial
  correo_despacho TEXT,           -- null = sin consultar; '' = el directorio no lo tiene
  acceso_pedido TEXT,             -- cuándo marcó el abogado que pidió un acceso nuevo
  destacado INTEGER NOT NULL DEFAULT 0, -- el abogado lo marcó con estrella
  actualizado TEXT,
  PRIMARY KEY (usuario_id, radicado)
);

CREATE TABLE IF NOT EXISTS eventos (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  radicado TEXT NOT NULL,
  fuente TEXT NOT NULL,           -- cpnu | samai | correo | mock_ce
  id_externo TEXT NOT NULL,
  categoria TEXT NOT NULL,        -- providencia | estado_notificacion | memorial | audiencia | reparto | cierre | secretaria | otro
  titulo TEXT NOT NULL,           -- tipo de actuación; la anotación no se guarda: trae nombres, cédulas y correos
  fecha TEXT NOT NULL,
  url_fuente TEXT,
  destacado INTEGER NOT NULL DEFAULT 0,
  notificado_a_usted INTEGER NOT NULL DEFAULT 0,
  termino_registrado TEXT,        -- JSON {inicio, fin} tal como lo registró el despacho; la app no lo calcula
  visto INTEGER NOT NULL DEFAULT 0,
  archivado INTEGER NOT NULL DEFAULT 0,
  tiene_documentos INTEGER NOT NULL DEFAULT 0,
  documentos TEXT,                -- JSON con enlaces oficiales a los PDF; nunca el nombre ni el archivo
  consecutivo INTEGER,            -- orden de registro en la fuente (consActuacion en la CPNU, sequence en SAMAI); null = la fuente no lo da
  instancia TEXT,                 -- dónde corre ese consecutivo: idProceso en la CPNU, corporación en SAMAI
  -- JSON { estado?: { fecha, numero?, enlace }, providencia?: { fecha, enlace, fuente } }: el estado que notificó la
  -- decisión y el PDF de la providencia. Solo fechas, número y enlaces oficiales; nunca el nombre del archivo.
  enlace_notificacion TEXT,
  creado TEXT NOT NULL,
  UNIQUE (usuario_id, fuente, id_externo)
);

CREATE TABLE IF NOT EXISTS accesos (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  radicado TEXT,
  sistema TEXT NOT NULL,          -- sgde | onedrive | samai | siugj
  despacho TEXT,
  codigo_despacho TEXT,
  remitente_dominio TEXT,
  remitente_verificado INTEGER NOT NULL DEFAULT 0,
  enviado TEXT NOT NULL,
  vence TEXT,                     -- null = desconocido
  enlace TEXT,
  clave_recibida INTEGER NOT NULL DEFAULT 0,
  asociacion TEXT NOT NULL,       -- confirmada | revisar | sin_radicado
  id_mensaje TEXT NOT NULL,
  UNIQUE (usuario_id, id_mensaje)
);

CREATE TABLE IF NOT EXISTS solicitudes (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  radicado TEXT NOT NULL,
  numero TEXT,
  etapa TEXT NOT NULL,            -- radicada | recibida | incorporada | en_revision | tramitada
  fechas TEXT NOT NULL DEFAULT '{}',
  fuente TEXT NOT NULL,
  id_origen TEXT,                 -- id externo de la actuación de la que salió (memoriales de SAMAI); null en los demás
  actualizado TEXT NOT NULL
);

-- Tareas que el abogado se pone sobre un proceso. No se borran: al cumplirlas o descartarlas
-- quedan en el historial del proceso. "historial" es un JSON [{ estado, fecha }].
CREATE TABLE IF NOT EXISTS tareas (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  radicado TEXT NOT NULL,
  titulo TEXT NOT NULL,
  -- En qué estado deja el proceso: notificado, impulso, despacho, secretaria o cerrado. Lo elige el abogado.
  tipo TEXT,
  nota TEXT,
  vence TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente',
  creada TEXT NOT NULL,
  actualizada TEXT NOT NULL,
  historial TEXT NOT NULL DEFAULT '[]'
);

-- Navegadores donde el abogado activó los avisos. Solo el canal cifrado del navegador, nada del expediente.
CREATE TABLE IF NOT EXISTS push_suscripciones (
  endpoint TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  creada TEXT NOT NULL
);

-- Qué avisos ya se enviaron, para no repetirlos en cada corrida.
CREATE TABLE IF NOT EXISTS avisos_push (
  usuario_id TEXT NOT NULL,
  clave TEXT NOT NULL,
  enviado TEXT NOT NULL,
  PRIMARY KEY (usuario_id, clave)
);

CREATE TABLE IF NOT EXISTS audiencias (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  radicado TEXT NOT NULL,
  fecha_hora TEXT NOT NULL,
  tipo TEXT,
  enlace TEXT,
  lugar TEXT,
  fuente TEXT NOT NULL,
  id_externo TEXT NOT NULL,
  UNIQUE (usuario_id, fuente, id_externo)
);

-- Cuadro de cobertura: una fila por proceso, fuente y día.
-- Sin fila "ok" no se dice "sin novedades": se dice "hoy no se revisó".
-- Audiencias que la IA encontró en un auto o en un correo. Son propuestas: solo entran a la agenda si la abogada las
-- acepta. Sin texto del auto ni del correo: tipo de lista cerrada, fecha, hora, modalidad y enlace que constan en él.
CREATE TABLE IF NOT EXISTS propuestas_audiencia (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  radicado TEXT NOT NULL,
  origen TEXT NOT NULL,           -- 'auto' | 'correo'
  origen_id TEXT NOT NULL,        -- id del evento (auto) o id del mensaje (correo)
  tipo TEXT NOT NULL,
  fecha_hora TEXT NOT NULL,       -- ISO con zona de Bogotá; si el texto no da hora, solo la fecha
  modalidad TEXT NOT NULL,        -- presencial | virtual | mixta | sin_informar
  enlace TEXT,
  fuente_url TEXT,                -- dónde verificar: la providencia oficial o el correo
  estado TEXT NOT NULL DEFAULT 'propuesta', -- propuesta | aceptada | descartada
  creado TEXT NOT NULL,
  UNIQUE (usuario_id, origen, origen_id, fecha_hora)
);

-- Lecturas de IA ya intentadas, para no repetir ni gastar de más (un auto se lee una vez).
CREATE TABLE IF NOT EXISTS lecturas_ia (
  usuario_id TEXT NOT NULL,
  origen TEXT NOT NULL,
  origen_id TEXT NOT NULL,
  resultado TEXT NOT NULL,        -- 'ok' | 'sin_citaciones' | 'fallo'
  creado TEXT NOT NULL,
  PRIMARY KEY (usuario_id, origen, origen_id)
);

-- Buzón de Gmail conectado. La llave de renovación va cifrada y solo si la abogada activó la revisión automática.
CREATE TABLE IF NOT EXISTS buzones (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios(id),
  proveedor TEXT NOT NULL,        -- 'gmail'
  correo TEXT NOT NULL,
  renovacion_cifrada TEXT,
  ultima_lectura TEXT,
  creado TEXT NOT NULL
);

-- Preferencias de la cuenta (resumen diario por correo).
CREATE TABLE IF NOT EXISTS preferencias (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios(id),
  resumen_diario INTEGER NOT NULL DEFAULT 0,
  baja_token TEXT,
  ultimo_resumen TEXT             -- fecha (AAAA-MM-DD) del último enviado
);

CREATE TABLE IF NOT EXISTS cobertura (
  usuario_id TEXT NOT NULL,
  radicado TEXT NOT NULL,
  fuente TEXT NOT NULL,
  dia TEXT NOT NULL,
  estado TEXT NOT NULL,           -- ok | fallo | pend | falta | na
  detalle TEXT,
  actualizado TEXT NOT NULL,
  PRIMARY KEY (usuario_id, radicado, fuente, dia)
);

-- Última respuesta de Croma (SAMAI) por proceso: con ella se decide si hace falta volver a pagar la consulta.
CREATE TABLE IF NOT EXISTS samai_consultas (
  usuario_id TEXT NOT NULL,
  radicado TEXT NOT NULL,
  ultima TEXT NOT NULL,           -- ISO; el día en Bogotá es lo que se compara con la CPNU
  PRIMARY KEY (usuario_id, radicado)
);

-- Publicaciones ya leídas del portal, para no abrirlas dos veces. Sin nombres de archivo: solo año-consecutivo, tipo y enlace.
CREATE TABLE IF NOT EXISTS publicaciones (
  id TEXT PRIMARY KEY,
  despacho TEXT NOT NULL,
  fecha TEXT NOT NULL,
  datos TEXT NOT NULL,
  leida TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS corridas (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  modo TEXT NOT NULL,
  inicio TEXT NOT NULL,
  fin TEXT,
  estado TEXT NOT NULL,           -- corriendo | terminada | fallida
  resumen TEXT
);

-- Trazabilidad que pide el reto: quién consultó qué y cuándo.
CREATE TABLE IF NOT EXISTS bitacora (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id TEXT,
  accion TEXT NOT NULL,
  detalle TEXT,
  fecha TEXT NOT NULL
);

-- Correos oficiales ya procesados, para ofrecer respuestas de trámite (borradores que la abogada envía).
-- Sin asunto ni cuerpo: tipo de lista cerrada, fecha, radicado y la dirección oficial del despacho que lo envió.
CREATE TABLE IF NOT EXISTS mensajes_correo (
  usuario_id TEXT NOT NULL,
  id_mensaje TEXT NOT NULL,
  origen TEXT NOT NULL,           -- carpeta | gmail
  radicado TEXT NOT NULL,
  id_evento TEXT,                 -- id_externo de la novedad que generó (fuente 'correo'), si generó una
  remitente TEXT,                 -- solo si es de un dominio oficial de la Rama
  tipo TEXT NOT NULL,             -- citacion_audiencia | expediente_compartido | notificacion_providencia | requerimiento | acuse | otro
  pide_algo INTEGER NOT NULL DEFAULT 0,
  leido_ia INTEGER NOT NULL DEFAULT 0,
  fecha TEXT NOT NULL,
  audiencia TEXT,                 -- fecha y hora de la audiencia citada, si consta
  con_sala INTEGER NOT NULL DEFAULT 0, -- el correo trae el enlace de conexión
  PRIMARY KEY (usuario_id, id_mensaje)
);
`;

// Columnas agregadas después: se suman a las bases que ya existen.
export const COLUMNAS_NUEVAS: [tabla: string, columna: string, tipo: string][] = [
  ['eventos', 'archivado', 'INTEGER NOT NULL DEFAULT 0'],
  ['eventos', 'tiene_documentos', 'INTEGER NOT NULL DEFAULT 0'],
  ['eventos', 'documentos', 'TEXT'],
  ['procesos', 'ciudad', 'TEXT'],
  ['procesos', 'correo_despacho', 'TEXT'],
  ['procesos', 'acceso_pedido', 'TEXT'],
  ['procesos', 'destacado', 'INTEGER NOT NULL DEFAULT 0'],
  ['audiencias', 'lugar', 'TEXT'],
  ['tareas', 'tipo', 'TEXT'],
  ['eventos', 'consecutivo', 'INTEGER'],
  ['eventos', 'instancia', 'TEXT'],
  ['solicitudes', 'id_origen', 'TEXT'],
  ['eventos', 'enlace_notificacion', 'TEXT'],
];
