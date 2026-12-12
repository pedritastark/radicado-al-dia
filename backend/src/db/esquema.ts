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
  actualizado TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audiencias (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  radicado TEXT NOT NULL,
  fecha_hora TEXT NOT NULL,
  tipo TEXT,
  enlace TEXT,
  fuente TEXT NOT NULL,
  id_externo TEXT NOT NULL,
  UNIQUE (usuario_id, fuente, id_externo)
);

-- Cuadro de cobertura: una fila por proceso, fuente y día.
-- Sin fila "ok" no se dice "sin novedades": se dice "hoy no se revisó".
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
`;

// Columnas agregadas después: se suman a las bases que ya existen.
export const COLUMNAS_NUEVAS: [tabla: string, columna: string, tipo: string][] = [
  ['eventos', 'archivado', 'INTEGER NOT NULL DEFAULT 0'],
  ['eventos', 'tiene_documentos', 'INTEGER NOT NULL DEFAULT 0'],
  ['eventos', 'documentos', 'TEXT'],
  ['procesos', 'ciudad', 'TEXT'],
  ['procesos', 'correo_despacho', 'TEXT'],
  ['procesos', 'acceso_pedido', 'TEXT'],
];
