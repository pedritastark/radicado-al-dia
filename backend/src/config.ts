import 'dotenv/config';

export type ModoDatos = 'fixtures' | 'vivo';

export const config = {
  port: Number(process.env.PORT ?? 3001),
  // Solo este equipo: el ingreso no comprueba de quién es el correo, así que no se abre a la red.
  host: process.env.API_HOST || 'localhost',
  sesionHoras: 12,
  frontendOrigin: (process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000').split(',').map((x) => x.trim()),
  dbPath: process.env.DB_PATH ?? './data/app.db',
  modoDatos: (process.env.MODO_DATOS ?? 'fixtures') as ModoDatos,
  carpetaFixtures: './data/fixtures',

  // Avisos del navegador (Web Push, estándar abierto): llegan por el servicio push del propio navegador, sin correo.
  push: {
    publica: process.env.VAPID_PUBLIC_KEY ?? '',
    privada: process.env.VAPID_PRIVATE_KEY ?? '',
    sujeto: process.env.VAPID_SUBJECT ?? 'mailto:avisos@example.com',
  },

  croma: {
    baseUrl: process.env.CROMA_BASE_URL || 'https://api.croma.run',
    apiKey: (process.env.CROMA_API_KEY ?? '').trim(),
    tamanoLote: 50,
    reintentos: 3,
    esperaReintentoMs: 20_000,
  },

  // API pública de la CPNU, según el manual técnico de Shelly.
  // Según ese manual, la CPNU bloquea ráfagas y puede exigir IP colombiana.
  // Demo para el jurado: cada correo nuevo nace con una copia de la cuenta semilla; no hay revisiones automáticas
  // (ni al ingresar ni por horario) para no gastar créditos; agregar un proceso sí consulta en vivo, con tope.
  jurado: {
    activo: process.env.DEMO_JURADO === '1',
    semilla: (process.env.DEMO_SEMILLA ?? 'abogada.demo@ejemplo.co').toLowerCase(),
    maxProcesosNuevos: Number(process.env.DEMO_MAX_PROCESOS ?? 5),
    minutosEntreRevisiones: Number(process.env.DEMO_MINUTOS_REVISION ?? 10),
  },

  cpnuDirecta: {
    activa: process.env.CPNU_DIRECTA !== 'false',
    baseUrl: 'https://consultaprocesos.ramajudicial.gov.co:448/api/v2',
    pausaMs: 3_000,
    esperaErrorMs: 20_000,
    esperaMaximaMs: 20_000, // cuando funciona responde en menos de 1 s
    reintentos: 4,
    maxPaginas: 5,
    diasConDocumentos: 15,
  },

  // SAMAI vía Croma cuesta 10 créditos por consulta. Con la CPNU directa activa, la CPNU (gratis) detecta los cambios
  // y Croma se consulta solo cuando hace falta (src/domain/samai-ahorro.ts). SAMAI_AHORRO=false consulta todo siempre.
  samai: {
    ahorro: process.env.SAMAI_AHORRO !== 'false',
    diasMaximoSinConsultar: Number(process.env.SAMAI_DIAS_MAXIMO ?? 7),
  },

  // Página pública, sin API: consultas programadas y con pausa, nunca masivas.
  publicaciones: {
    portal: 'https://publicacionesprocesales.ramajudicial.gov.co/web/publicaciones-procesales/inicio',
    pausaMs: 1_500,
    esperaMaximaMs: 15_000, // cuando funciona responde en 1 a 2 s; más que esto es que está saturado
    diasAtras: 15,
    maxPaginas: 10,
    topeCorridaMs: 120_000, // tiempo máximo de toda la revisión; lo que no alcance queda "hoy no se revisó"
    despachosCaidos: 2, // si tantos despachos seguidos no responden, el portal está caído: no se insiste
  },

  mockCe: {
    baseUrl: process.env.MOCK_CE_URL ?? '',
    esperaMaximaMs: 30_000,
  },

  correo: {
    carpeta: process.env.CARPETA_CORREOS ?? './data/fixtures/correos',
    // Dominios oficiales según la alerta de correos fraudulentos del Consejo Superior de la Judicatura.
    dominiosOficiales: [
      'cendoj.ramajudicial.gov.co',
      'deaj.ramajudicial.gov.co',
      'consejodeestado.gov.co',
      'notificacionesrj.gov.co',
    ],
    remitenteSamai: 'samai@notificacionesrj.gov.co',
    remitenteSiugj: 'notificaciones1siugj@deaj.ramajudicial.gov.co',
  },

  accesos: {
    diasAviso: Number(process.env.DIAS_AVISO_ACCESO ?? 3),
  },

  // IA: lectura de autos, asistente del caso y clasificación de correos. Sin clave, no se ofrece.
  // Proveedor: Claude (ANTHROPIC_API_KEY) u OpenAI (OPENAI_API_KEY). Con las dos, manda IA_PROVEEDOR (por defecto Claude).
  ia: {
    apiKey: (process.env.ANTHROPIC_API_KEY ?? '').trim(),
    openaiKey: (process.env.OPENAI_API_KEY ?? '').trim(),
    openaiModelo: (process.env.OPENAI_MODEL ?? '').trim() || 'gpt-5.4-mini',
    proveedor: (process.env.IA_PROVEEDOR ?? '').trim().toLowerCase(),
    timeoutMs: 120_000,
    // Demo pública: preguntas al asistente por cuenta y por día (cada una cuesta). 0 = sin tope.
    maxPreguntasDemo: Number(process.env.DEMO_MAX_PREGUNTAS_IA ?? 15),
  },

  // Ingreso con Google o Microsoft y Gmail de solo lectura. Sin cliente configurado, el botón no aparece.
  oauth: {
    // Dirección pública del front (los callbacks pasan por su proxy /api): http://localhost:3000 en local
    urlBase: (process.env.OAUTH_URL_BASE ?? 'http://localhost:3000').replace(/\/$/, ''),
    google: { clientId: process.env.GOOGLE_CLIENT_ID ?? '', secreto: process.env.GOOGLE_CLIENT_SECRET ?? '' },
    microsoft: {
      clientId: process.env.MICROSOFT_CLIENT_ID ?? '',
      secreto: process.env.MICROSOFT_CLIENT_SECRET ?? '',
      tenant: process.env.MICROSOFT_TENANT || 'common',
    },
    // Llave (32 bytes en base64) para cifrar la llave de renovación de Gmail. Sin ella no se guarda ninguna.
    llaveTokens: process.env.TOKENS_LLAVE ?? '',
  },

  // Resumen diario por correo, solo a quien lo active y solo a su propio correo. Sin SMTP, no se ofrece.
  correoDiario: {
    smtpUrl: process.env.SMTP_URL ?? '',
    remitente: process.env.CORREO_REMITENTE ?? '',
    hora: '15 9 * * 1-5', // después de la revisión de las 8:30, para que el correo traiga la del día
  },

  programacion: {
    zona: 'America/Bogota',
    // Corrida completa y dos reintentos, de lunes a viernes.
    corridas: ['30 8 * * 1-5', '45 10 * * 1-5', '45 13 * * 1-5'],
    candadoMinutos: 50,
  },
} as const;
