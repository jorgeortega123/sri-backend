/**
 * ══════════════════════════════════════════════════════════════════════════════
 * FACTURA ELECTRÓNICA — Tipo 01
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Documento que sustenta la transferencia de bienes o prestación de servicios.
 * Es el comprobante electrónico más común.
 *
 * Campos adicionales requeridos: ninguno (usa la estructura base completa).
 *
 * Generación XML: a través de la librería osodreamer-sri-xml-signer
 *   → generateXmlInvoice() genera el XML y calcula la clave de acceso automáticamente.
 *
 * Referencia SRI: https://www.sri.gob.ec/factura-electronica
 * ══════════════════════════════════════════════════════════════════════════════
 */

import { generateXmlInvoice, ComprobanteType, ENV_ENUM, OBLIGADO_CONTABILIDAD_ENUM } from "osodreamer-sri-xml-signer";
import { extraerSecuencial, resolverIdentificacion, round2, normalizePaymentMethod } from "./utils";
import { SRI_ENV } from "../constants/emisor.const";
import { isCreditoAPlazo } from "../constants/payment-mapper.const";

// ─── Interfaces del request ────────────────────────────────────────────────────

export interface FacturaRequest {
  pago_id: string;
  fecha: string;
  forma_pago: string;
  monto_pagado: number;
  moneda: string;
  total?: number;  // Solo aplica cuando forma_pago es "Credito": total financiado (si no viene, se usa el importeTotal calculado)
  plazo?: number;  // Solo aplica cuando forma_pago es "Credito"
  unidadTiempo?: string;  // "dias" | "meses" — solo aplica cuando forma_pago es "Credito"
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
    factura_id: string;
    subtotal: number;
    total_impuestos: number;
    descuento?: number;
    total: number;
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

// ─── Resultado del build ───────────────────────────────────────────────────────

export interface FacturaBuildResult {
  xml: string;
  claveAcceso: string;
  numeroDocumento: string;
}

// ─── Validación y construcción ─────────────────────────────────────────────────

/** Valida el request y genera el XML de la factura usando la librería del SRI */
export async function buildFactura(body: FacturaRequest): Promise<FacturaBuildResult> {
  // Validaciones básicas
  if (!body.empresa?.ruc || body.empresa.ruc.length !== 13) throw new Error("empresa.ruc inválido (debe tener 13 dígitos)");
  if (!body.cliente?.nombre) throw new Error("cliente.nombre es requerido");
  if (!Array.isArray(body.facturas) || body.facturas.length === 0) throw new Error("facturas[] no puede estar vacío");
  if (body.facturas.length > 1) throw new Error("Solo se permite una factura por request");
  if (!Array.isArray(body.facturas[0]?.articulos) || body.facturas[0].articulos.length === 0)
    throw new Error("La factura debe tener al menos un artículo");

  const emp = body.empresa;
  const factura = body.facturas[0];
  const formaPagoEnum = normalizePaymentMethod(body.forma_pago);
  const secuencial = extraerSecuencial(body.pago_id);

  // "Credito" (venta financiada a plazo) requiere plazo y unidad_tiempo.
  // Es distinto de "Tarjeta de credito", que no lleva plazo.
  let pagoPlazo = 0;
  let pagoUnidadTiempo = "dias";
  let pagoTotal: number | undefined =
    typeof body.total === "string" ? Number(body.total) : body.total;

  if (isCreditoAPlazo(body.forma_pago)) {
    const plazoNumerico = typeof body.plazo === "string" ? Number(body.plazo) : body.plazo;
    if (typeof plazoNumerico !== "number" || Number.isNaN(plazoNumerico) || plazoNumerico <= 0) {
      throw new Error("El campo 'plazo' es requerido y debe ser un número mayor a 0 cuando forma_pago es 'Credito'");
    }
    const unidadTiempoNormalizada = typeof body.unidadTiempo === "string" ? body.unidadTiempo.trim().toLowerCase() : "";
    if (unidadTiempoNormalizada !== "dias" && unidadTiempoNormalizada !== "meses") {
      throw new Error("El campo 'unidadTiempo' es requerido y debe ser 'dias' o 'meses' cuando forma_pago es 'Credito'");
    }
    pagoPlazo = plazoNumerico;
    pagoUnidadTiempo = unidadTiempoNormalizada;
  }
  const { identificacion, tipo: tipoId, razonSocial } = resolverIdentificacion(body.cliente.ruc || "", body.cliente.nombre);
  const tasaIva = factura.impuestos?.[0]?.tasa ?? 15;
  const tasaDec = tasaIva / 100;

  // Construir detalles calculando impuestos por artículo
  const detalles = factura.articulos.map((art) => {
    const precio = art.precio ?? art.precio_unitario ?? 0;
    const subtotal = round2(art.cantidad * precio);
    const iva = round2(subtotal * tasaDec);
    return {
      codigoPrincipal: (art.codigo || "S/C").slice(0, 25),
      descripcion: art.nombre,
      cantidad: art.cantidad,
      precioUnitario: precio,
      descuento: 0,
      precioTotalSinImpuesto: subtotal,
      impuestos: {
        impuesto: [
          { codigo: 2, codigoPorcentaje: 4, tarifa: tasaIva, baseImponible: subtotal, valor: iva },
        ],
      },
    };
  });

  let totalSinImpuestos = round2(detalles.reduce((a, d) => a + d.precioTotalSinImpuesto, 0));
  let totalDescuento = 0;

  // Descuentos globales de la factura
  if (factura.descuentos && factura.descuentos.length > 0) {
    const totalDescGlobal = round2(factura.descuentos.reduce((s, d) => s + (d.monto || 0), 0));
    totalDescuento = round2(totalDescuento + totalDescGlobal);
    totalSinImpuestos = round2(totalSinImpuestos - totalDescGlobal);
  }

  const totalIva = round2(totalSinImpuestos * tasaDec);
  const importeTotal = round2(totalSinImpuestos + totalIva);

  // Campos adicionales (teléfono, email, descuentos → campos extra del XML)
  const camposAdicionales: { nombre: string; value: string }[] = [];
  if (body.cliente.telefono || body.cliente.numero) {
    camposAdicionales.push({ nombre: "Telefono", value: (body.cliente.telefono || body.cliente.numero)! });
  }
  if (body.cliente.email) {
    camposAdicionales.push({ nombre: "Email", value: body.cliente.email });
  }
  if (factura.descuentos) {
    for (const d of factura.descuentos) {
      camposAdicionales.push({ nombre: d.tipo, value: `${d.descripcion}: ${d.monto}` });
    }
  }

  // Armar el objeto comprobante que espera la librería
  const comprobante: ComprobanteType = {
    infoTributaria: {
      ambiente: SRI_ENV === "prod" ? ENV_ENUM.PROD : ENV_ENUM.TEST,
      razonSocial: emp.razon_social,
      nombreComercial: emp.nombre_comercial,
      ruc: emp.ruc,
      estab: emp.establecimiento,
      ptoEmi: emp.punto_de_emision,
      secuencial,
      dirMatriz: emp.direccion_matriz,
    },
    infoFactura: {
      fechaEmision: new Date(),
      dirEstablecimiento: emp.direccion_establecimiento,
      obligadoContabilidad: OBLIGADO_CONTABILIDAD_ENUM.NO,
      tipoIdentificacionComprador: tipoId,
      razonSocialComprador: razonSocial,
      identificacionComprador: identificacion,
      direccionComprador: body.cliente.direccion?.trim() || "S/D",
      totalSinImpuestos,
      totalDescuento,
      totalConImpuestos: {
        totalImpuesto: [
          { codigo: 2, codigoPorcentaje: 4, baseImponible: totalSinImpuestos, valor: totalIva },
        ],
      },
      propina: 0,
      importeTotal,
      moneda: "DOLAR",
      pagos: {
        pago: [{ formaPago: formaPagoEnum, total: pagoTotal ?? importeTotal, plazo: pagoPlazo, unidadTiempo: pagoUnidadTiempo }],
      },
      valorRetIva: 0,
      valorRetRenta: 0,
    },
    detalles: { detalle: detalles },
    ...(camposAdicionales.length > 0 && {
      infoAdicional: { campoAdicional: camposAdicionales },
    }),
  };

  // Generar XML usando la librería (calcula clave de acceso automáticamente)
  const { generatedXml, invoiceJson } = await generateXmlInvoice(comprobante);
  const claveAcceso: string = invoiceJson.factura.infoTributaria.claveAcceso;
  const numeroDocumento = `${emp.establecimiento}-${emp.punto_de_emision}-${secuencial}`;

  // ─── DEBUG: Montos enviados al SRI ────────────────────────────────────────
  console.log("═══════════════════════════════════════════════════════════");
  console.log("🔍 DEBUG FACTURA — Montos enviados al SRI");
  console.log("═══════════════════════════════════════════════════════════");
  console.log(`  documento      : ${numeroDocumento}`);
  console.log(`  claveAcceso    : ${claveAcceso}`);
  console.log(`  totalSinImpuestos : ${comprobante.infoFactura.totalSinImpuestos}`);
  console.log(`  totalDescuento    : ${comprobante.infoFactura.totalDescuento}`);
  console.log(`  totalIva          : ${comprobante.infoFactura.totalConImpuestos.totalImpuesto[0].valor}`);
  console.log(`  importeTotal      : ${comprobante.infoFactura.importeTotal}`);
  console.log(`  pago.total        : ${comprobante.infoFactura.pagos.pago[0].total}`);
  console.log("═══════════════════════════════════════════════════════════");
  // ──────────────────────────────────────────────────────────────────────────

  return { xml: generatedXml, claveAcceso, numeroDocumento };
}
