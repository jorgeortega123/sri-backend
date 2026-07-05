/**
 * Parser para archivos TXT (TSV) descargados del SRI.
 * Compartido entre /consulta y /descarga-masiva.
 */

export interface FilaSRI {
  rucEmisor: string;
  razonSocialEmisor: string;
  tipoComprobante: string;
  serieComprobante: string;
  claveAcceso: string;
  fechaAutorizacion: string;
  fechaEmision: string;
  identificacionReceptor: string;
  valorSinImpuestos: number;
  iva: number;
  importeTotal: number;
  numeroDocumentoModificado: string;
}

export function parsearTXT(txt: string): FilaSRI[] {
  const lineas = txt.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lineas.length < 2) return [];

  // Detectar la línea de encabezado (busca CLAVE_ACCESO)
  let headerIdx = -1;
  for (let i = 0; i < Math.min(lineas.length, 3); i++) {
    if (lineas[i].toUpperCase().includes("CLAVE_ACCESO")) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return [];

  const headers = lineas[headerIdx].split(/\t/).map((h) => h.trim().toUpperCase());
  const colIdx = (name: string) => headers.indexOf(name);

  const colRuc = colIdx("RUC_EMISOR");
  const colRazon = colIdx("RAZON_SOCIAL_EMISOR");
  const colTipo = colIdx("TIPO_COMPROBANTE");
  const colSerie = colIdx("SERIE_COMPROBANTE");
  const colClave = colIdx("CLAVE_ACCESO");
  const colFechaAut = colIdx("FECHA_AUTORIZACION");
  const colFechaEmi = colIdx("FECHA_EMISION");
  const colIdReceptor = colIdx("IDENTIFICACION_RECEPTOR");
  const colSinImp = colIdx("VALOR_SIN_IMPUESTOS");
  const colIva = colIdx("IVA");
  const colTotal = colIdx("IMPORTE_TOTAL");
  const colDocMod = colIdx("NUMERO_DOCUMENTO_MODIFICADO");

  if (colClave === -1) return [];

  const filas: FilaSRI[] = [];

  for (let i = headerIdx + 1; i < lineas.length; i++) {
    const cols = lineas[i].split(/\t/).map((c) => c.trim());
    if (cols.length < colClave + 1) continue;

    const clave = cols[colClave] || "";
    if (!/^\d{49}$/.test(clave)) continue; // solo filas con clave válida

    filas.push({
      rucEmisor: colRuc >= 0 ? cols[colRuc] || "" : "",
      razonSocialEmisor: colRazon >= 0 ? cols[colRazon] || "" : "",
      tipoComprobante: colTipo >= 0 ? cols[colTipo] || "" : "",
      serieComprobante: colSerie >= 0 ? cols[colSerie] || "" : "",
      claveAcceso: clave,
      fechaAutorizacion: colFechaAut >= 0 ? cols[colFechaAut] || "" : "",
      fechaEmision: colFechaEmi >= 0 ? cols[colFechaEmi] || "" : "",
      identificacionReceptor: colIdReceptor >= 0 ? cols[colIdReceptor] || "" : "",
      valorSinImpuestos: colSinImp >= 0 ? parseFloat(cols[colSinImp]) || 0 : 0,
      iva: colIva >= 0 ? parseFloat(cols[colIva]) || 0 : 0,
      importeTotal: colTotal >= 0 ? parseFloat(cols[colTotal]) || 0 : 0,
      numeroDocumentoModificado: colDocMod >= 0 ? cols[colDocMod] || "" : "",
    });
  }

  return filas;
}
