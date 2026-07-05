/**
 * ══════════════════════════════════════════════════════════════════════════════
 * LIQUIDACIÓN DE COMPRA — Tipo 03
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Documento emitido cuando se compra a personas naturales que NO tienen RUC
 * y no están obligadas a emitir comprobantes (agricultores, artesanos informales,
 * proveedores ocasionales, etc.).
 *
 * La empresa EMITE este documento a nombre del proveedor.
 * El campo "proveedor" reemplaza al "cliente" de la factura.
 *
 * Diferencias con la factura:
 *   - El "comprador" aquí es el PROVEEDOR (quien vende sin RUC)
 *   - tipoIdentificacionProveedor: cédula (05) o pasaporte (06) — NO puede ser RUC
 *   - No requiere forma de pago obligatoria en XML (pero sí en el request para consistencia)
 *
 * Campos del request: estructura base idéntica, pero se interpreta como:
 *   empresa = quien emite (el comprador real, tiene RUC)
 *   cliente = el proveedor (persona natural sin RUC)
 *
 * Generación XML: manual siguiendo esquema SRI versión 2.0.0
 * ══════════════════════════════════════════════════════════════════════════════
 */

import {
  extraerSecuencial, round2, normalizePaymentMethod,
  generarClaveAcceso, buildInfoTributariaXML, formatFecha, esc,
} from "./utils";
import { SRI_ENV } from "../constants/emisor.const";
import { IDENTIFICATION_CODE_ENUM } from "../constants/enums.const";

// ─── Interfaces del request ────────────────────────────────────────────────────

export interface LiquidacionRequest {
  pago_id: string;
  fecha: string;
  forma_pago: string;
  monto_pagado: number;
  moneda: string;
  empresa: {
    ruc: string;
    razon_social: string;
    nombre_comercial: string;
    establecimiento: string;
    punto_de_emision: string;
    direccion_matriz: string;
    direccion_establecimiento: string;
  };
  // En liquidación de compra, "cliente" representa al PROVEEDOR (sin RUC)
  cliente: {
    nombre: string;
    ruc?: string;        // Cédula o pasaporte (NO RUC de 13 dígitos)
    direccion?: string;
    email?: string;
    telefono?: string;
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
    descuentos?: Array<{ monto: number }>;
  }>;
}

// ─── Build del XML ─────────────────────────────────────────────────────────────

export function buildLiquidacion(body: LiquidacionRequest) {
  // Validaciones
  if (!body.empresa?.ruc || body.empresa.ruc.length !== 13) throw new Error("empresa.ruc inválido");
  if (!body.cliente?.nombre) throw new Error("cliente.nombre (proveedor) es requerido");
  if (!body.facturas?.[0]?.articulos?.length) throw new Error("Debe haber al menos un artículo");

  const emp = body.empresa;
  const factura = body.facturas[0];
  const formaPagoEnum = normalizePaymentMethod(body.forma_pago);
  const secuencial = extraerSecuencial(body.pago_id);
  const ambiente = SRI_ENV === "prod" ? 2 : 1;
  const tasaIva = factura.impuestos?.[0]?.tasa ?? 15;
  const tasaDec = tasaIva / 100;
  const hoy = new Date();
  const claveAcceso = generarClaveAcceso({ fecha: hoy, tipoDoc: "03", ruc: emp.ruc, ambiente, estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial });

  // Identificación del proveedor: cédula (05) o pasaporte (06)
  const idProveedor = body.cliente.ruc?.trim().replace(/\D/g, "") || "";
  let tipoIdProveedor: string;
  if (!idProveedor || idProveedor.length === 0) {
    tipoIdProveedor = IDENTIFICATION_CODE_ENUM.CONSUMIDOR_FINAL; // No aplica realmente, pero es el fallback
  } else if (idProveedor.length === 10) {
    tipoIdProveedor = IDENTIFICATION_CODE_ENUM.CEDULA; // cédula
  } else {
    tipoIdProveedor = IDENTIFICATION_CODE_ENUM.PASAPORTE; // pasaporte u otro
  }

  // Calcular totales
  const detalles = factura.articulos.map((art) => {
    const precio = art.precio ?? art.precio_unitario ?? 0;
    const subtotal = round2(art.cantidad * precio);
    const iva = round2(subtotal * tasaDec);
    return { codigo: art.codigo, nombre: art.nombre, cantidad: art.cantidad, precio, subtotal, iva };
  });

  let totalSinImpuestos = round2(detalles.reduce((a, d) => a + d.subtotal, 0));
  let totalDescuento = 0;

  if (factura.descuentos?.length) {
    const descGlobal = round2(factura.descuentos.reduce((s, d) => s + (d.monto || 0), 0));
    totalDescuento = descGlobal;
    totalSinImpuestos = round2(totalSinImpuestos - descGlobal);
  }

  const totalIva = round2(totalSinImpuestos * tasaDec);
  const importeTotal = round2(totalSinImpuestos + totalIva);

  // Construir XML liquidación de compra (versión SRI 2.0.0)
  const infoTributaria = buildInfoTributariaXML({
    ambiente, razonSocial: emp.razon_social, nombreComercial: emp.nombre_comercial,
    ruc: emp.ruc, claveAcceso, codDoc: "03",
    estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial, dirMatriz: emp.direccion_matriz,
  });

  const detallesXML = detalles.map((d) => `
    <detalle>
      <codigoPrincipal>${esc(d.codigo)}</codigoPrincipal>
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
<liquidacionCompra id="comprobante" version="1.1.0">
  ${infoTributaria}
  <infoLiquidacionCompra>
    <fechaEmision>${formatFecha(hoy)}</fechaEmision>
    <dirEstablecimiento>${esc(emp.direccion_establecimiento)}</dirEstablecimiento>
    <obligadoContabilidad>NO</obligadoContabilidad>
    <tipoIdentificacionProveedor>${tipoIdProveedor}</tipoIdentificacionProveedor>
    <razonSocialProveedor>${esc(body.cliente.nombre)}</razonSocialProveedor>
    <identificacionProveedor>${idProveedor || "9999999999999"}</identificacionProveedor>
    <direccionProveedor>${esc(body.cliente.direccion?.trim() || "S/D")}</direccionProveedor>
    <totalSinImpuestos>${totalSinImpuestos.toFixed(2)}</totalSinImpuestos>
    <totalDescuento>${totalDescuento.toFixed(2)}</totalDescuento>
    <totalConImpuestos>
      <totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>4</codigoPorcentaje>
        <baseImponible>${totalSinImpuestos.toFixed(2)}</baseImponible>
        <valor>${totalIva.toFixed(2)}</valor>
      </totalImpuesto>
    </totalConImpuestos>
    <importeTotal>${importeTotal.toFixed(2)}</importeTotal>
    <moneda>DOLAR</moneda>
    <pagos>
      <pago>
        <formaPago>${formaPagoEnum}</formaPago>
        <total>${importeTotal.toFixed(2)}</total>
        <plazo>0</plazo>
        <unidadTiempo>dias</unidadTiempo>
      </pago>
    </pagos>
  </infoLiquidacionCompra>
  <detalles>${detallesXML}
  </detalles>
</liquidacionCompra>`;

  return {
    xml,
    claveAcceso,
    numeroDocumento: `${emp.establecimiento}-${emp.punto_de_emision}-${secuencial}`,
  };
}
