/**
 * ══════════════════════════════════════════════════════════════════════════════
 * NOTA DE DÉBITO — Tipo 05
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Documento que incrementa el valor de una factura ya autorizada.
 * Casos de uso: intereses por mora, gastos adicionales, ajustes de precio,
 * comisiones, etc.
 *
 * A diferencia de la nota de crédito, la nota de débito NO usa artículos.
 * En su lugar usa "razones" (motivos con valor monetario).
 *
 * Campos ADICIONALES requeridos en el request:
 *
 *   "documento_modificado": {
 *     "tipo": "01",                     // Tipo del doc original (01=Factura)
 *     "numero": "001-001-000000001",     // Número del comprobante original
 *     "fecha_emision": "2026-03-01"      // Fecha del comprobante original (ISO)
 *   },
 *   "razones": [
 *     { "descripcion": "Interés por mora", "valor": 15.00 },
 *     { "descripcion": "Gasto de envío adicional", "valor": 5.00 }
 *   ]
 *
 * NOTA: El campo "facturas[].articulos" NO aplica para nota de débito.
 *       Se usan "razones" en su lugar.
 *
 * Generación XML: manual siguiendo esquema SRI versión 2.0.0
 * ══════════════════════════════════════════════════════════════════════════════
 */

import {
  extraerSecuencial, resolverIdentificacion, round2, normalizePaymentMethod,
  generarClaveAcceso, buildInfoTributariaXML, formatFecha, formatFechaStr, esc,
} from "./utils";
import { SRI_ENV } from "../constants/emisor.const";

// ─── Interfaces del request ────────────────────────────────────────────────────

export interface NotaDebitoRequest {
  pago_id: string;
  fecha: string;
  forma_pago: string;
  monto_pagado: number;
  moneda: string;
  // Campos adicionales obligatorios para nota de débito:
  documento_modificado: {
    tipo: string;          // "01" para factura
    numero: string;        // "001-001-000000001"
    fecha_emision: string; // "aaaa-mm-dd"
  };
  razones: Array<{
    descripcion: string; // Motivo del cargo adicional
    valor: number;       // Monto a cargar
  }>;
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
    nombre: string;
    ruc?: string;
    email?: string;
    telefono?: string;
    direccion?: string;
    numero?: string;
  };
  // tasa_iva: porcentaje de IVA a aplicar (default 15)
  tasa_iva?: number;
}

// ─── Build del XML ─────────────────────────────────────────────────────────────

export function buildNotaDebito(body: NotaDebitoRequest) {
  // Validaciones
  if (!body.empresa?.ruc || body.empresa.ruc.length !== 13) throw new Error("empresa.ruc inválido");
  if (!body.documento_modificado?.numero) throw new Error("documento_modificado.numero es requerido");
  if (!body.documento_modificado?.fecha_emision) throw new Error("documento_modificado.fecha_emision es requerido");
  if (!Array.isArray(body.razones) || body.razones.length === 0)
    throw new Error("razones[] es requerido y no puede estar vacío para nota de débito");

  const emp = body.empresa;
  const formaPagoEnum = normalizePaymentMethod(body.forma_pago);
  const secuencial = extraerSecuencial(body.pago_id);
  const ambiente = SRI_ENV === "prod" ? 2 : 1;
  const { identificacion, tipo: tipoId, razonSocial } = resolverIdentificacion(body.cliente.ruc || "", body.cliente.nombre);
  const tasaIva = body.tasa_iva ?? 15;
  const tasaDec = tasaIva / 100;
  const hoy = new Date();
  const claveAcceso = generarClaveAcceso({ fecha: hoy, tipoDoc: "05", ruc: emp.ruc, ambiente, estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial });

  // Calcular totales de las razones
  const totalSinImpuestos = round2(body.razones.reduce((a, r) => a + r.valor, 0));
  const totalIva = round2(totalSinImpuestos * tasaDec);
  const valorTotal = round2(totalSinImpuestos + totalIva);

  // Construir XML nota de débito (versión SRI 2.0.0)
  const infoTributaria = buildInfoTributariaXML({
    ambiente, razonSocial: emp.razon_social, nombreComercial: emp.nombre_comercial,
    ruc: emp.ruc, claveAcceso, codDoc: "05",
    estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial, dirMatriz: emp.direccion_matriz,
  });

  const motivosXML = body.razones.map((r) => `
    <motivo>
      <razon>${esc(r.descripcion)}</razon>
      <valor>${r.valor.toFixed(2)}</valor>
    </motivo>`).join("");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<notaDebito id="comprobante" version="1.1.0">
  ${infoTributaria}
  <infoNotaDebito>
    <fechaEmision>${formatFecha(hoy)}</fechaEmision>
    <dirEstablecimiento>${esc(emp.direccion_establecimiento)}</dirEstablecimiento>
    <tipoIdentificacionComprador>${tipoId}</tipoIdentificacionComprador>
    <razonSocialComprador>${esc(razonSocial)}</razonSocialComprador>
    <identificacionComprador>${identificacion}</identificacionComprador>
    <obligadoContabilidad>NO</obligadoContabilidad>
    <codDocModificado>${esc(body.documento_modificado.tipo)}</codDocModificado>
    <numDocModificado>${esc(body.documento_modificado.numero)}</numDocModificado>
    <fechaEmisionDocSustento>${formatFechaStr(body.documento_modificado.fecha_emision)}</fechaEmisionDocSustento>
    <totalSinImpuestos>${totalSinImpuestos.toFixed(2)}</totalSinImpuestos>
    <valorTotal>${valorTotal.toFixed(2)}</valorTotal>
    <impuestos>
      <impuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>4</codigoPorcentaje>
        <tarifa>${tasaIva.toFixed(2)}</tarifa>
        <baseImponible>${totalSinImpuestos.toFixed(2)}</baseImponible>
        <valor>${totalIva.toFixed(2)}</valor>
      </impuesto>
    </impuestos>
    <pagos>
      <pago>
        <formaPago>${formaPagoEnum}</formaPago>
        <total>${valorTotal.toFixed(2)}</total>
      </pago>
    </pagos>
  </infoNotaDebito>
  <motivos>${motivosXML}
  </motivos>
</notaDebito>`;

  return {
    xml,
    claveAcceso,
    numeroDocumento: `${emp.establecimiento}-${emp.punto_de_emision}-${secuencial}`,
  };
}
