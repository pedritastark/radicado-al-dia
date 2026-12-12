import { croma } from './cliente.js';

// Validación del abogado al ingresar (SIRNA).
export async function verificarAbogado(cedula: string) {
  const d = await croma.llamar<any>('sirna_lawyer', { document_type: 'CC', document_number: cedula });
  return {
    inscrito: Boolean(d?.found),
    nombre: d?.full_name ?? d?.name ?? null,
    estado: d?.registration?.status ?? d?.status ?? null,
  };
}

// ¿La dirección está en el directorio oficial de la Rama? Devuelve el despacho y su código.
export async function despachoPorCorreo(correo: string) {
  const d = await croma.llamar<any>('rama_judicial_emails_search', { query: correo, per_page: 5 });
  const exacto = (d?.results ?? d?.mailboxes ?? []).find((m: any) => String(m.email).toLowerCase() === correo.toLowerCase());
  return exacto ? { despacho: exacto.name as string, codigoDespacho: exacto.court_code as string } : null;
}

// Correo oficial del despacho a partir del radicado (12 primeros dígitos).
export async function correoDelDespacho(radicado: string) {
  const d = await croma.llamar<any>('rama_judicial_emails_by_court', { court_code: radicado });
  const m = d?.mailboxes?.[0];
  return m ? { correo: m.email as string, despacho: m.name as string, ciudad: (m.city ?? null) as string | null } : null;
}

// Procesos de SAMAI donde aparece el nombre (sirve para apoderados). Hay homónimos: el abogado confirma.
export async function descubrirSamaiPorNombre(nombre: string, corporaciones: string[] = ['1100103']) {
  const encontrados: { radicado: string; corporacion: string; clase: string; urlFuente: string }[] = [];
  for (const corporacion of corporaciones) {
    const d = await croma.llamar<any>('samai_processes', { query: nombre, search_type: 'parte', corporacion, per_page: 50 });
    for (const r of d?.results ?? []) encontrados.push({ radicado: r.radicado, corporacion, clase: r.clase, urlFuente: r.official_url });
  }
  return encontrados;
}

// Procesos de un ciudadano que actúa en causa propia.
export async function procesosPorCedula(cedula: string) {
  const d = await croma.llamar<any>('rama_judicial_cases_by_document', { document_number: cedula, document_type: 'CC' });
  return (d?.cases ?? []).map((c: any) => ({ radicado: c.registration_number as string, reservado: Boolean(c.is_private) }));
}
