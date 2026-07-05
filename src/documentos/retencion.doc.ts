/**
 * ══════════════════════════════════════════════════════════════════════════════
 * COMPROBANTE DE RETENCIÓN — Tipo 07
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Documento emitido por agentes de retención para sustentar la retención
 * de impuestos (Renta e IVA) aplicada a proveedores.
 *
 * Quiénes emiten retenciones: empresas obligadas a llevar contabilidad,
 * contribuyentes especiales, instituciones del sector público.
 *
 * ESTRUCTURA DIFERENTE a la factura:
 *   - No tiene detalles de artículos
 *   - Tiene "retenciones" (impuestos retenidos por documento sustento)
 *   - Referencia siempre un documento de sustento (factura del proveedor)
 *
 * Tipos de impuesto para retención:
 *   codigo "1" = Renta (IR)
 *   codigo "2" = IVA
 *
 * El request para este tipo tiene esta estructura:
 *
 *   {
 *     "tipo_documento": "retencion",
 *     "pago_id": "ACC-PAY-2026-00011",
 *     "fecha": "2026-03-11",            // Fecha del comprobante de retención
 *     "empresa": { ...igual que siempre (el agente de retención)... },
 *     "cliente": {                       // El proveedor al que se le retiene
 *       "nombre": "Proveedor S.A.",
 *       "ruc": "1234567890001"
 *     },
 *     "retenciones": [
 *       {
 *         "tipo_impuesto": "renta",            // "renta" (IR) | "iva"
 *         "codigo_porcentaje": "303",          // Código del % según tabla SRI
 *         "tarifa": 1,                         // Porcentaje como número (ej: 1 = 1%)
 *         "base_imponible": 100.00,
 *         "documento_sustento": {
 *           "tipo": "01",                      // Tipo del doc del proveedor
 *           "numero": "001-001-000000001",      // Número de la factura del proveedor
 *           "fecha_emision": "2026-03-10"       // Fecha de esa factura (ISO)
 *         }
 *       }
 *     ]
 *   }
 *
 * Códigos de porcentaje de retención en renta (tabla SRI, ejemplos):
 *   "303" = Honorarios Profesionales (10%)
 *   "304" = Servicios Predomina Mano de Obra (2%)
 *   "307" = Arrendamiento Bienes Inmuebles (8%)
 *   "312" = Transferencia de Bienes Muebles (1%)
 *   "332" = Otras retenciones (1%)
 *
 * Códigos de porcentaje de retención en IVA (tabla SRI, ejemplos):
 *   "1"  = Retención 10% del IVA
 *   "2"  = Retención 20% del IVA
 *   "3"  = Retención 30% del IVA
 *   "6"  = Retención 70% del IVA
 *   "7"  = Retención 100% del IVA
 *
 * Generación XML: manual siguiendo esquema SRI versión 2.0.0
 * ══════════════════════════════════════════════════════════════════════════════
 */

import {
  extraerSecuencial, resolverIdentificacion,
  generarClaveAcceso, buildInfoTributariaXML, formatFecha, formatFechaStr,
  formatPeriodoFiscal, esc,
} from "./utils";
import { SRI_ENV } from "../constants/emisor.const";

// ─── Interfaces del request ────────────────────────────────────────────────────

export interface RetencionRequest {
  pago_id: string;
  fecha: string; // Fecha del comprobante de retención (ISO "aaaa-mm-dd")
  empresa: {
    ruc: string;
    razon_social: string;
    nombre_comercial: string;
    establecimiento: string;
    punto_de_emision: string;
    direccion_matriz: string;
    direccion_establecimiento: string;
  };
  cliente: {
    nombre: string; // Nombre del proveedor retenido
    ruc?: string;   // RUC/cédula del proveedor
  };
  retenciones: Array<{
    tipo_impuesto: "renta" | "iva"; // "renta" = código 1, "iva" = código 2
    codigo_porcentaje: string;      // Código según tabla SRI (ej: "303", "304")
    tarifa: number;                 // Porcentaje de retención (ej: 1 para 1%)
    base_imponible: number;         // Monto sobre el que se aplica la retención
    documento_sustento: {
      tipo: string;          // Tipo de comprobante del proveedor (ej: "01")
      numero: string;        // Número del comprobante (ej: "001-001-000000001")
      fecha_emision: string; // Fecha del comprobante del proveedor (ISO)
    };
  }>;
}

// ─── Códigos de tipo de impuesto ───────────────────────────────────────────────

const CODIGO_TIPO_IMPUESTO: Record<string, string> = {
  renta: "1",
  iva: "2",
};

// ─── Build del XML ─────────────────────────────────────────────────────────────

export function buildRetencion(body: RetencionRequest) {
  // Validaciones
  if (!body.empresa?.ruc || body.empresa.ruc.length !== 13) throw new Error("empresa.ruc inválido");
  if (!body.cliente?.nombre) throw new Error("cliente.nombre (proveedor) es requerido");
  if (!Array.isArray(body.retenciones) || body.retenciones.length === 0)
    throw new Error("retenciones[] no puede estar vacío");

  for (const ret of body.retenciones) {
    if (!ret.tipo_impuesto || !CODIGO_TIPO_IMPUESTO[ret.tipo_impuesto])
      throw new Error(`tipo_impuesto inválido: "${ret.tipo_impuesto}". Usar "renta" o "iva"`);
    if (!ret.codigo_porcentaje) throw new Error("codigo_porcentaje es requerido en cada retención");
    if (typeof ret.base_imponible !== "number") throw new Error("base_imponible debe ser un número");
    if (!ret.documento_sustento?.numero) throw new Error("documento_sustento.numero es requerido");
  }

  const emp = body.empresa;
  const secuencial = extraerSecuencial(body.pago_id);
  const ambiente = SRI_ENV === "prod" ? 2 : 1;
  const { identificacion, tipo: tipoId, razonSocial } = resolverIdentificacion(body.cliente.ruc || "", body.cliente.nombre);
  const hoy = new Date();
  const claveAcceso = generarClaveAcceso({ fecha: hoy, tipoDoc: "07", ruc: emp.ruc, ambiente, estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial });

  // Periodo fiscal: mes/año de la fecha del comprobante de retención
  const periodoFiscal = formatPeriodoFiscal(body.fecha);

  // Construir XML comprobante de retención (versión SRI 2.0.0)
  const infoTributaria = buildInfoTributariaXML({
    ambiente, razonSocial: emp.razon_social, nombreComercial: emp.nombre_comercial,
    ruc: emp.ruc, claveAcceso, codDoc: "07",
    estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial, dirMatriz: emp.direccion_matriz,
  });

  const impuestosXML = body.retenciones.map((ret) => {
    const codigoImpuesto = CODIGO_TIPO_IMPUESTO[ret.tipo_impuesto];
    const valorRetenido = Math.round((ret.base_imponible * ret.tarifa / 100) * 100) / 100;

    return `
    <impuesto>
      <codigo>${codigoImpuesto}</codigo>
      <codigoPorcentaje>${esc(ret.codigo_porcentaje)}</codigoPorcentaje>
      <tarifa>${ret.tarifa}</tarifa>
      <baseImponible>${ret.base_imponible.toFixed(2)}</baseImponible>
      <valorRetenido>${valorRetenido.toFixed(2)}</valorRetenido>
      <codDocSustento>${esc(ret.documento_sustento.tipo)}</codDocSustento>
      <numDocSustento>${esc(ret.documento_sustento.numero)}</numDocSustento>
      <fechaEmisionDocSustento>${formatFechaStr(ret.documento_sustento.fecha_emision)}</fechaEmisionDocSustento>
    </impuesto>`;
  }).join("");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<comprobanteRetencion id="comprobante" version="1.1.0">
  ${infoTributaria}
  <infoCompRetencion>
    <fechaEmision>${formatFecha(hoy)}</fechaEmision>
    <dirEstablecimiento>${esc(emp.direccion_establecimiento)}</dirEstablecimiento>
    <obligadoContabilidad>NO</obligadoContabilidad>
    <tipoIdentificacionSujetoRetenido>${tipoId}</tipoIdentificacionSujetoRetenido>
    <razonSocialSujetoRetenido>${esc(razonSocial)}</razonSocialSujetoRetenido>
    <identificacionSujetoRetenido>${identificacion}</identificacionSujetoRetenido>
    <periodoFiscal>${periodoFiscal}</periodoFiscal>
  </infoCompRetencion>
  <impuestos>${impuestosXML}
  </impuestos>
</comprobanteRetencion>`;

  return {
    xml,
    claveAcceso,
    numeroDocumento: `${emp.establecimiento}-${emp.punto_de_emision}-${secuencial}`,
  };
}
