/**
 * Utilidades compartidas para generación de comprobantes electrónicos SRI Ecuador.
 * Usadas por todos los tipos de documento.
 */

import { IDENTIFICATION_CODE_ENUM } from "../constants/enums.const";
import { normalizePaymentMethod } from "../constants/payment-mapper.const";

// ─── Resultado estándar de cualquier documento procesado ───────────────────────

export interface ResultadoDocumento {
  pago_id: string;
  tipo_documento: string;
  claveAcceso: string;
  numeroDocumento: string; // formato "estab-ptoEmi-secuencial"
  estadoAutorizacion: string;
  fechaAutorizacion: string;
  xml: string; // XML autorizado por el SRI
}

// ─── Helpers numéricos ─────────────────────────────────────────────────────────

/** Redondea a 2 decimales evitando errores de punto flotante */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ─── Helpers de fecha ──────────────────────────────────────────────────────────

/** Convierte Date a "dd/mm/aaaa" (formato SRI) */
export function formatFecha(d: Date): string {
  return [
    d.getDate().toString().padStart(2, "0"),
    (d.getMonth() + 1).toString().padStart(2, "0"),
    d.getFullYear().toString(),
  ].join("/");
}

/** Convierte string ISO "aaaa-mm-dd" a "dd/mm/aaaa" (formato SRI) */
export function formatFechaStr(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Convierte string ISO "aaaa-mm-dd" a "mm/aaaa" (formato periodo fiscal retención) */
export function formatPeriodoFiscal(iso: string): string {
  const [y, m] = iso.split("-");
  return `${m}/${y}`;
}

// ─── Secuencial ────────────────────────────────────────────────────────────────

/**
 * Extrae el secuencial a partir del pago_id.
 * Ejemplo: "Factura-UIO-2026-00002" → "000000002"
 */
export function extraerSecuencial(pagoId: string): string {
  const match = pagoId.match(/(\d+)$/);
  if (!match) throw new Error("El pago_id debe terminar en un número para generar el secuencial");
  const n = parseInt(match[1], 10);
  return n.toString().padStart(9, "0").slice(-9);
}


// export function extraerSecuencial(pagoId: string): string {
//   const match = pagoId.match(/(\d+)$/);
//   if (!match) throw new Error("El pago_id debe terminar en un número para generar el secuencial");
//   const n = parseInt(match[1], 10);
//   return n.toString().padStart(9, "0").slice(-9);
// }




// ─── Clave de acceso ───────────────────────────────────────────────────────────

/**
 * Calcula el dígito verificador módulo 11 (algoritmo oficial SRI).
 * Los pesos [2,3,4,5,6,7] se asignan de derecha a izquierda ciclando.
 */
function digitoVerificador(base: string): number {
  const pesos = [2, 3, 4, 5, 6, 7];
  let suma = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    suma += parseInt(base[i]) * pesos[(base.length - 1 - i) % 6];
  }
  const r = 11 - (suma % 11);
  if (r === 11) return 0;
  if (r === 10) return 1;
  return r;
}

/**
 * Genera la clave de acceso de 49 dígitos según estándar SRI Ecuador.
 *
 * Estructura (48 base + 1 dígito verificador):
 *   fechaEmision(8) + tipoDoc(2) + ruc(13) + ambiente(1)
 *   + estab(3) + ptoEmi(3) + secuencial(9) + codigoNum(8) + tipoEmision(1)
 *
 * Tipos de documento:
 *   01=Factura | 03=Liquidación | 04=Nota Crédito | 05=Nota Débito
 *   06=Guía Remisión | 07=Comprobante Retención
 */
export function generarClaveAcceso(params: {
  fecha: Date;
  tipoDoc: string;
  ruc: string;
  ambiente: number; // 1=Test, 2=Producción
  estab: string;
  ptoEmi: string;
  secuencial: string;
}): string {
  const { fecha, tipoDoc, ruc, ambiente, estab, ptoEmi, secuencial } = params;
  const dd = fecha.getDate().toString().padStart(2, "0");
  const mm = (fecha.getMonth() + 1).toString().padStart(2, "0");
  const yyyy = fecha.getFullYear().toString();
  // Código numérico: 8 dígitos derivados del secuencial (determinístico, evita random)
  const codigoNum = parseInt(secuencial).toString().padStart(8, "0").slice(-8);
  const base = `${dd}${mm}${yyyy}${tipoDoc}${ruc}${ambiente}${estab}${ptoEmi}${secuencial}${codigoNum}1`;
  return base + digitoVerificador(base).toString();
}

// ─── XML helpers ───────────────────────────────────────────────────────────────

/** Escapa caracteres especiales para XML */
export function esc(text: string | number): string {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Genera el bloque <infoTributaria> — idéntico para todos los tipos de comprobante.
 */
export function buildInfoTributariaXML(p: {
  ambiente: number;
  razonSocial: string;
  nombreComercial: string;
  ruc: string;
  claveAcceso: string;
  codDoc: string;
  estab: string;
  ptoEmi: string;
  secuencial: string;
  dirMatriz: string;
}): string {
  return `<infoTributaria>
    <ambiente>${p.ambiente}</ambiente>
    <tipoEmision>1</tipoEmision>
    <razonSocial>${esc(p.razonSocial)}</razonSocial>
    <nombreComercial>${esc(p.nombreComercial)}</nombreComercial>
    <ruc>${p.ruc}</ruc>
    <claveAcceso>${p.claveAcceso}</claveAcceso>
    <codDoc>${p.codDoc}</codDoc>
    <estab>${p.estab}</estab>
    <ptoEmi>${p.ptoEmi}</ptoEmi>
    <secuencial>${p.secuencial}</secuencial>
    <dirMatriz>${esc(p.dirMatriz)}</dirMatriz>
  </infoTributaria>`;
}

// ─── Normalización de identificación del comprador/proveedor ───────────────────

/** Determina tipo de identificación y razón social según el RUC/cédula del cliente */
export function resolverIdentificacion(rucRaw: string, nombre: string) {
  const ruc = rucRaw?.trim().replace(/\D/g, "") || "";
  if (!ruc) {
    return {
      identificacion: "9999999999999",
      tipo: IDENTIFICATION_CODE_ENUM.CONSUMIDOR_FINAL,
      razonSocial: "CONSUMIDOR FINAL",
    };
  }
  if (ruc.length === 13) return { identificacion: ruc, tipo: IDENTIFICATION_CODE_ENUM.RUC, razonSocial: nombre.trim() };
  if (ruc.length === 10) return { identificacion: ruc, tipo: IDENTIFICATION_CODE_ENUM.CEDULA, razonSocial: nombre.trim() };
  return { identificacion: ruc, tipo: IDENTIFICATION_CODE_ENUM.PASAPORTE, razonSocial: nombre.trim() };
}

/** Re-exporta normalizePaymentMethod para uso en los doc files */
export { normalizePaymentMethod };
