/**
 * ══════════════════════════════════════════════════════════════════════════════
 * NOTA DE CRÉDITO — Tipo 04
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Documento que anula total o parcialmente una factura ya autorizada.
 * Se emite cuando el cliente devuelve mercadería, hay un error en la factura
 * o se otorga un descuento posterior a la emisión.
 *
 * Campos ADICIONALES requeridos en el request (además de la estructura base):
 *
 *   "documento_modificado": {
 *     "tipo": "01",                      // Tipo del doc que se modifica (01=Factura)
 *     "numero": "001-001-000000001",      // Número del comprobante original
 *     "fecha_emision": "2026-03-01"       // Fecha del comprobante original (ISO)
 *   },
 *   "motivo": "Devolución de mercadería por producto defectuoso"
 *
 * Generación XML: manual siguiendo esquema SRI versión 2.0.0
 *
 * Referencia SRI: Ficha técnica Nota de Crédito v2.0.0
 * ══════════════════════════════════════════════════════════════════════════════
 */

import {
  extraerSecuencial, resolverIdentificacion, round2, normalizePaymentMethod,
  generarClaveAcceso, buildInfoTributariaXML, formatFecha, formatFechaStr, esc,
} from "./utils";
import { SRI_ENV } from "../constants/emisor.const";

// ─── Interfaces del request ────────────────────────────────────────────────────

export interface NotaCreditoRequest {
  pago_id: string;
  fecha: string;
  forma_pago: string;
  monto_pagado: number;
  moneda: string;
  // Campo adicional obligatorio para nota de crédito:
  documento_modificado: {
    tipo: string;          // "01" para factura
    numero: string;        // "001-001-000000001"
    fecha_emision: string; // "aaaa-mm-dd"
  };
  motivo: string; // Razón de la nota de crédito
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
  facturas: Array<{
    articulos: Array<{
      codigo: string;
      nombre: string;
      cantidad: number;
      precio?: number;
      precio_unitario?: number;
    }>;
    impuestos?: Array<{ tasa: number }>;
    descuentos?: Array<{ tipo: string; descripcion: string; monto: number }>;
  }>;
}

// ─── Build del XML ─────────────────────────────────────────────────────────────

export function buildNotaCredito(body: NotaCreditoRequest) {
  // Validaciones
  if (!body.empresa?.ruc || body.empresa.ruc.length !== 13) throw new Error("empresa.ruc inválido");
  if (!body.documento_modificado?.numero) throw new Error("documento_modificado.numero es requerido");
  if (!body.documento_modificado?.fecha_emision) throw new Error("documento_modificado.fecha_emision es requerido");
  if (!body.motivo?.trim()) throw new Error("motivo es requerido para la nota de crédito");
  if (!body.facturas?.[0]?.articulos?.length) throw new Error("Debe haber al menos un artículo");

  const emp = body.empresa;
  const factura = body.facturas[0];
  const secuencial = extraerSecuencial(body.pago_id);
  const ambiente = SRI_ENV === "prod" ? 2 : 1;
  const { identificacion, tipo: tipoId, razonSocial } = resolverIdentificacion(body.cliente.ruc || "", body.cliente.nombre);
  const tasaIva = factura.impuestos?.[0]?.tasa ?? 15;
  const tasaDec = tasaIva / 100;
  const hoy = new Date();
  const claveAcceso = generarClaveAcceso({ fecha: hoy, tipoDoc: "04", ruc: emp.ruc, ambiente, estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial });

  // Calcular totales
  const detalles = factura.articulos.map((art) => {
    const precio = art.precio ?? art.precio_unitario ?? 0;
    const subtotal = round2(art.cantidad * precio);
    const iva = round2(subtotal * tasaDec);
    return { codigo: art.codigo, nombre: art.nombre, cantidad: art.cantidad, precio, subtotal, iva };
  });

  const totalSinImpuestos = round2(detalles.reduce((a, d) => a + d.subtotal, 0));
  const totalIva = round2(totalSinImpuestos * tasaDec);
  const valorModificacion = round2(totalSinImpuestos + totalIva);

  // Construir XML nota de crédito (versión SRI 2.0.0)
  const infoTributaria = buildInfoTributariaXML({
    ambiente, razonSocial: emp.razon_social, nombreComercial: emp.nombre_comercial,
    ruc: emp.ruc, claveAcceso, codDoc: "04",
    estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial, dirMatriz: emp.direccion_matriz,
  });

  const detallesXML = detalles.map((d) => `
    <detalle>
      <codigoInterno>${esc(d.codigo)}</codigoInterno>
      <descripcion>${esc(d.nombre)}</descripcion>
      <cantidad>${d.cantidad.toFixed(6)}</cantidad>
      <precioUnitario>${d.precio.toFixed(6)}</precioUnitario>
      <descuento>0.00</descuento>
      <precioTotalSinImpuesto>${d.subtotal.toFixed(2)}</precioTotalSinImpuesto>
      <impuestos>
        <impuesto>
          <codigo>2</codigo>
          <codigoPorcentaje>4</codigoPorcentaje>
          <tarifa>${tasaIva.toFixed(2)}</tarifa>
          <baseImponible>${d.subtotal.toFixed(2)}</baseImponible>
          <valor>${d.iva.toFixed(2)}</valor>
        </impuesto>
      </impuestos>
    </detalle>`).join("");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<notaCredito id="comprobante" version="1.1.0">
  ${infoTributaria}
  <infoNotaCredito>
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
    <valorModificacion>${valorModificacion.toFixed(2)}</valorModificacion>
    <moneda>DOLAR</moneda>
    <totalConImpuestos>
      <totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>4</codigoPorcentaje>
        <baseImponible>${totalSinImpuestos.toFixed(2)}</baseImponible>
        <valor>${totalIva.toFixed(2)}</valor>
      </totalImpuesto>
    </totalConImpuestos>
    <motivo>${esc(body.motivo)}</motivo>
  </infoNotaCredito>
  <detalles>${detallesXML}
  </detalles>
</notaCredito>`;

  return {
    xml,
    claveAcceso,
    numeroDocumento: `${emp.establecimiento}-${emp.punto_de_emision}-${secuencial}`,
  };
}
