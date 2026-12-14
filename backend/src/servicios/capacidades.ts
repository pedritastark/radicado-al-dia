import { config } from '../config.js';
import { iaDisponible } from '../connectors/claude.js';

// Funciones opcionales que dependen de claves del servidor. Sin la clave, la función no se ofrece y la app sigue igual.
export function capacidades() {
  const google = Boolean(config.oauth.google.clientId && config.oauth.google.secreto);
  return {
    ia: iaDisponible(),
    google,
    microsoft: Boolean(config.oauth.microsoft.clientId && config.oauth.microsoft.secreto),
    gmail: google,
    gmailAutomatico: google && Boolean(config.oauth.llaveTokens),
    correoDiario: Boolean(config.correoDiario.smtpUrl && config.correoDiario.remitente),
  };
}
export type Capacidades = ReturnType<typeof capacidades>;
