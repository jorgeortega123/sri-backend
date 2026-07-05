/**
 * Script para probar la generación de XML directamente
 * Copiado del endpoint /generate que funciona
 */

import { generateXmlInvoice } from "osodreamer-sri-xml-signer";
import { EMISOR } from "../constants/emisor.const";
import { OBLIGADO_CONTABILIDAD_ENUM, PAYMENT_METHOD_CODE_ENUM } from "../constants/enums.const";

async function testGenerateXML() {
  // Comprobante de prueba - exactamente como /generate
  const comprobante: any = {
    infoTributaria: {
      ambiente: EMISOR.ambiente,
      razonSocial: EMISOR.razonSocial,
      nombreComercial: EMISOR.nombreComercial,
      ruc: EMISOR.ruc,
      estab: EMISOR.estab,
      ptoEmi: EMISOR.ptoEmi,
      secuencial: "000000011",
      dirMatriz: EMISOR.dirMatriz,
    },
    infoFactura: {
      fechaEmision: new Date(),
      dirEstablecimiento: EMISOR.dirEstablecimiento,
      obligadoContabilidad: OBLIGADO_CONTABILIDAD_ENUM.NO,
      tipoIdentificacionComprador: "07",
      razonSocialComprador: "Jorge Ortega",
      identificacionComprador: "9999999999999",
      direccionComprador: "Tumbaco",
      totalSinImpuestos: 22,
      totalDescuento: 0,
      totalConImpuestos: {
        totalImpuesto: [
          { codigo: 2, codigoPorcentaje: 4, baseImponible: 22, valor: 3.3 },
        ],
      },
      propina: 0,
      importeTotal: 25.3,
      moneda: "DOLAR",
      pagos: {
        pago: [{ formaPago: PAYMENT_METHOD_CODE_ENUM.SIN_UTILIZACION_DEL_SISTEMA_FINANCIERO, total: 25.3, plazo: 0, unidadTiempo: "dias" }],
      },
      valorRetIva: 0,
      valorRetRenta: 0,
    },
    detalles: {
      detalle: [
        {
          codigoPrincipal: "SKU002",
          descripcion: "Laptop",
          cantidad: 1,
          precioUnitario: 10,
          descuento: 0,
          precioTotalSinImpuesto: 10,
          impuestos: {
            impuesto: [
              { codigo: 2, codigoPorcentaje: 4, tarifa: 15, baseImponible: 10, valor: 1.5 },
            ],
          },
        },
        {
          codigoPrincipal: "SKU003",
          descripcion: "Mouse",
          cantidad: 1,
          precioUnitario: 12,
          descuento: 0,
          precioTotalSinImpuesto: 12,
          impuestos: {
            impuesto: [
              { codigo: 2, codigoPorcentaje: 4, tarifa: 15, baseImponible: 12, valor: 1.8 },
            ],
          },
        },
      ],
    },
    infoAdicional: {
      campoAdicional: [{ nombre: "Telefono", value: "0962716235" }],
    },
  };

  console.log("🧪 Test: Generando XML...");
  console.log("📋 Comprobante:", JSON.stringify(comprobante, null, 2));

  try {
    const result = await generateXmlInvoice(comprobante);
    console.log("✅ Éxito! Clave de acceso:", result.invoiceJson.factura.infoTributaria.claveAcceso);
  } catch (error: any) {
    console.error("❌ Error:", error.message);
    console.error("Stack:", error.stack);
  }
}

testGenerateXML();
