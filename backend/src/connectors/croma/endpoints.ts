// Herramientas de Croma que usa el backend.
// Rutas de https://docs.usecroma.com (guías de Colombia). Todos los endpoints de datos son POST.
export type HerramientaCroma =
  | 'rama_judicial_cases_by_radicado'
  | 'rama_judicial_cases_by_radicado_batch'
  | 'rama_judicial_cases_by_document'
  | 'rama_judicial_cases_by_entity'
  | 'rama_judicial_emails_by_court'
  | 'rama_judicial_emails_search'
  | 'samai_actions'
  | 'samai_processes'
  | 'sirna_lawyer'
  | 'sirna_card';

export const ENDPOINTS: Record<HerramientaCroma, string> = {
  rama_judicial_cases_by_radicado: '/co/rama-judicial/cases-by-radicado/v1',
  rama_judicial_cases_by_radicado_batch: '/co/rama-judicial/cases-by-radicado/v1/batch',
  rama_judicial_cases_by_document: '/co/rama-judicial/cases-by-document/v1',
  rama_judicial_cases_by_entity: '/co/rama-judicial/cases-by-entity/v1',
  rama_judicial_emails_by_court: '/co/rama-judicial/emails-by-court/v1',
  rama_judicial_emails_search: '/co/rama-judicial/emails-search/v1',
  samai_actions: '/co/samai/actions/v1',
  samai_processes: '/co/samai/processes/v1',
  sirna_lawyer: '/co/sirna/lawyer/v1',
  sirna_card: '/co/sirna/card/v1',
};
