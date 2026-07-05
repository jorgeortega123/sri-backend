/**
 * ENDPOINT /FACTURA - Versión para Cloudflare Workers
 *
 * Versión adaptada para usar R2 de Cloudflare en lugar de sistema de archivos local
 */

import { Hono } from "hono";
import { ComprobanteType, ENV_ENUM } from "osodreamer-sri-xml-signer";
import { XmlProccessService } from "../services/xml-proccess.service";
import { validateFacturaRequest } from "../validators/factura.validator";
import { SRI_ENV } from "../constants/emisor.const";
import { OBLIGADO_CONTABILIDAD_ENUM } from "../constants/enums.const";
import { R2Service } from "../services/r2.service";
import { guardarXmlLocal } from "../services/local-xml.service";

// Tipos para el contexto de Cloudflare Workers
type Env = {
  SIGNATURAPWD: string;
  P12_CERTIFICATE: string;
  AMBIENTE: string;
  R2: R2Bucket;
};

const facturaRoute = new Hono<{ Bindings: Env }>();
const xmlService = new XmlProccessService();

// Helper para logs con timestamp
const log = (message: string, data?: any) => {
  const timestamp = new Date().toISOString();
  if (data !== undefined) {
    console.log(`[${timestamp}] [FACTURA] ${message}`, data);
  } else {
    console.log(`[${timestamp}] [FACTURA] ${message}`);
  }
};

const logError = (message: string, error: any) => {
  const timestamp = new Date().toISOString();
  console.error(
    `[${timestamp}] [FACTURA ERROR] ${message}`,
    error.message || error,
  );
};

facturaRoute.post("/", async (c) => {
  console.log("========================================");
  console.log("🚀 [FACTURA] Iniciando proceso...");
  console.log("========================================");

  try {
    // Intentar parsear el JSON
    let rawBody: any;
    try {
      rawBody = await c.req.json();
      console.log("✅ [FACTURA] JSON parseado correctamente");
    } catch (parseError: any) {
      console.error("❌ [FACTURA] Error al parsear JSON:", parseError.message);
      return c.json(
        {
          success: false,
          error:
            "JSON inválido. Asegúrate de enviar Content-Type: application/json",
        },
        400,
      );
    }

    console.log("📥 [FACTURA] pago_id:", rawBody?.pago_id);
    console.log("👤 [FACTURA] cliente:", rawBody?.cliente?.nombre);
    console.log("💳 [FACTURA] forma_pago:", rawBody?.forma_pago);
    console.log("📋 [FACTURA] facturas:", rawBody?.facturas?.length);

    // Validar
    let body: any;
    try {
      body = validateFacturaRequest(rawBody);
      console.log("✅ [FACTURA] Validación OK");
    } catch (validationError: any) {
      console.error(
        "❌ [FACTURA] Error de validación:",
        validationError.message,
      );
      return c.json(
        {
          success: false,
          error: validationError.message,
          field: validationError.field || "unknown",
        },
        400,
      );
    }

    // Función helper para redondear a 2 decimales
    const round2 = (num: number) =>
      Math.round((num + Number.EPSILON) * 100) / 100;

    // Obtener tasa de IVA
    const tasaIvaPorcentaje = body.tasaIva || 15;
    const tasaIvaDecimal = tasaIvaPorcentaje / 100;

    // Calcular detalles
    const detallesCalculados = body.detalles.map((d: any) => {
      const descuento = d.descuento || 0;
      const subtotal = round2(d.cantidad * d.precioUnitario);
      const baseImponible = subtotal - descuento;
      const iva = round2(baseImponible * tasaIvaDecimal);
      return {
        codigoPrincipal: d.codigo,
        descripcion: d.descripcion,
        cantidad: d.cantidad,
        precioUnitario: d.precioUnitario,
        descuento,
        precioTotalSinImpuesto: subtotal,
        impuestos: {
          impuesto: [
            {
              codigo: 2,
              codigoPorcentaje: 4,
              tarifa: tasaIvaPorcentaje,
              baseImponible: baseImponible,
              valor: iva,
            },
          ],
        },
      };
    });

    let totalSinImpuestos = round2(
      detallesCalculados.reduce(
        (a: number, d: any) => a + d.precioTotalSinImpuesto,
        0,
      ),
    );
    let totalIva = round2(
      detallesCalculados.reduce(
        (a: number, d: any) => a + d.impuestos.impuesto[0].valor,
        0,
      ),
    );
    let totalDescuento = round2(
      detallesCalculados.reduce((a: number, d: any) => a + d.descuento, 0),
    );

    // Procesar descuentos globales
    if (body.descuentosGlobales && body.descuentosGlobales.length > 0) {
      const totalDescuentoGlobal = round2(
        body.descuentosGlobales.reduce(
          (sum: number, d: any) => sum + (d.monto || 0),
          0,
        ),
      );
      totalDescuento = round2(totalDescuento + totalDescuentoGlobal);
      totalSinImpuestos = round2(totalSinImpuestos - totalDescuentoGlobal);
      totalIva = round2(totalSinImpuestos * tasaIvaDecimal);
    }

    const importeTotal = round2(totalSinImpuestos + totalIva);

    // Construir campos adicionales
    const camposAdicionales: { nombre: string; value: string }[] = [];
    if (body.comprador.telefono) {
      camposAdicionales.push({
        nombre: "Telefono",
        value: body.comprador.telefono,
      });
    }
    if (body.comprador.email) {
      camposAdicionales.push({ nombre: "Email", value: body.comprador.email });
    }

    if (body.descuentosGlobales && body.descuentosGlobales.length > 0) {
      for (const desc of body.descuentosGlobales) {
        camposAdicionales.push({
          nombre: desc.tipo,
          value: `${desc.descripcion}: ${desc.monto}`,
        });
      }
    }

    const comprobante: ComprobanteType = {
      infoTributaria: {
        ambiente: SRI_ENV === "prod" ? ENV_ENUM.PROD : ENV_ENUM.TEST,
        razonSocial: body.emisor.razonSocial,
        nombreComercial: body.emisor.nombreComercial,
        ruc: body.emisor.ruc,
        estab: body.emisor.estab,
        ptoEmi: body.emisor.ptoEmi,
        secuencial: body.secuencial,
        dirMatriz: body.emisor.dirMatriz,
      },
      infoFactura: {
        fechaEmision: new Date(),
        dirEstablecimiento: body.emisor.dirEstablecimiento,
        obligadoContabilidad: OBLIGADO_CONTABILIDAD_ENUM.NO,
        tipoIdentificacionComprador: body.comprador.tipoIdentificacion,
        razonSocialComprador: body.comprador.razonSocial,
        identificacionComprador: body.comprador.identificacion,
        direccionComprador: body.comprador.direccion,
        totalSinImpuestos,
        totalDescuento,
        totalConImpuestos: {
          totalImpuesto: [
            {
              codigo: 2,
              codigoPorcentaje: 4,
              baseImponible: totalSinImpuestos,
              valor: totalIva,
            },
          ],
        },
        propina: 0,
        importeTotal,
        moneda: "DOLAR",
        pagos: {
          pago: [
            {
              formaPago: body.formaPagoEnum,
              total: body.pagoTotal ?? importeTotal,
              plazo: body.pagoPlazo,
              unidadTiempo: body.pagoUnidadTiempo,
            },
          ],
        },
        valorRetIva: 0,
        valorRetRenta: 0,
      },
      detalles: { detalle: detallesCalculados },
      ...(camposAdicionales.length > 0 && {
        infoAdicional: { campoAdicional: camposAdicionales },
      }),
    };

    // 1. Generar XML
    console.log("📄 [FACTURA] Generando XML...");
    let generatedXml: string;
    let invoiceJson: any;
    let claveAcceso: string;
    try {
      const result = await xmlService.generateXML(comprobante);
      generatedXml = result.generatedXml;
      invoiceJson = result.invoiceJson;
      claveAcceso = invoiceJson.factura.infoTributaria.claveAcceso;
      console.log("✅ [FACTURA] XML generado - Clave de acceso:", claveAcceso);
    } catch (xmlError: any) {
      console.error("❌ [FACTURA] Error generando XML:", xmlError.message);
      return c.json(
        {
          success: false,
          error: "Error al generar XML: " + xmlError.message,
        },
        500,
      );
    }

    // 2. Obtener certificado P12 de R2 o variable de entorno
    console.log("📦 [FACTURA] Obteniendo certificado...");
    let p12Buffer: Buffer | undefined;

    // Intentar usar R2 primero si está disponible
    if (c.env.R2) {
      try {
        const r2 = new R2Service(c.env.R2);
        if (await r2.existe("alixon.p12")) {
          p12Buffer = await r2.obtener("alixon.p12");
          console.log("✅ [FACTURA] Certificado obtenido de R2");
        }
      } catch (r2Error: any) {
        console.log("⚠️ [FACTURA] Error en R2:", r2Error.message);
      }
    }

    // Si no se pudo obtener de R2, intentar variable de entorno
    if (!p12Buffer) {
      const certBase64 = c.env.P12_CERTIFICATE;
      if (certBase64) {
        p12Buffer = Buffer.from(certBase64, "base64");
        console.log("✅ [FACTURA] Certificado obtenido de variable de entorno");
      }
    }

    // Verificar que tenemos el certificado
    if (!p12Buffer) {
      return c.json(
        {
          success: false,
          error: "Certificado no encontrado. Configura P12_CERTIFICATE o crea el bucket R2",
        },
        500,
      );
    }

    // 3. Firmar XML
    console.log("✍️ [FACTURA] Firmando XML...");
    let signedXml: string;
    try {
      signedXml = await xmlService.signXML({
        p12Buffer: p12Buffer,
        password: c.env.SIGNATURAPWD,
        xmlBuffer: Buffer.from(generatedXml),
      });
      console.log("✅ [FACTURA] XML firmado correctamente");
    } catch (signError: any) {
      console.error("❌ [FACTURA] Error firmando XML:", signError.message);
      return c.json(
        {
          success: false,
          error: "Error al firmar XML: " + signError.message,
        },
        500,
      );
    }

    // 4. Validar con SRI
    console.log("🔍 [FACTURA] Validando en SRI... Ambiente:", SRI_ENV);
    let validationResult: any;
    try {
      validationResult = await xmlService.validateXML(
        Buffer.from(signedXml),
        SRI_ENV,
      );
      console.log("✅ [FACTURA] Resultado de validación:", validationResult);
    } catch (validateError: any) {
      console.error(
        "❌ [FACTURA] Error en validación SRI:",
        validateError.message,
      );
      return c.json(
        {
          success: false,
          error: "Error en validación SRI: " + validateError.message,
        },
        500,
      );
    }

    // 5. Autorizar
    console.log("📋 [FACTURA] Autorizando en SRI...");
    let authorization: any;
    try {
      authorization = await xmlService.authorizeXML(claveAcceso, SRI_ENV);
      console.log(
        "✅ [FACTURA] Autorización:",
        authorization.estadoAutorizacion,
      );
    } catch (authError: any) {
      console.error(
        "❌ [FACTURA] Error en autorización SRI:",
        authError.message,
      );
      return c.json(
        {
          success: false,
          error: "Error en autorización SRI: " + authError.message,
        },
        500,
      );
    }

    // Opcional: Guardar XML autorizado en R2 (respaldo en nube)
    if (c.env.R2) {
      try {
        const r2 = new R2Service(c.env.R2);
        await r2.guardar(`facturas/${claveAcceso}.xml`, Buffer.from(authorization.comprobante));
      } catch (r2Error: any) {
        console.warn("⚠️ [FACTURA] No se pudo guardar XML en R2:", r2Error.message);
      }
    } else {
      console.log("ℹ️ [FACTURA] R2 no configurado, omitiendo guardado de XML");
    }

    // Guardar XML autorizado en disco local (volumen ./xml → /app/xml)
    await guardarXmlLocal("facturas", claveAcceso, authorization.comprobante);

    console.log("========================================");
    console.log("✅ [FACTURA] Proceso completado exitosamente");
    console.log("========================================");

    return c.json({
      success: true,
      data: {
        pago_id: rawBody.pago_id,
        claveAcceso,
        estado: authorization.estadoAutorizacion,
        fechaAutorizacion: authorization.fechaAutorizacion,
        numeroFactura: `${body.emisor.ruc}-${body.emisor.estab}-${body.emisor.ptoEmi}-${body.secuencial}`,
        xml: authorization.comprobante,
        totales: {
          subtotal: totalSinImpuestos,
          iva: totalIva,
          descuento: totalDescuento,
          total: importeTotal,
        },
      },
    });
  } catch (error: any) {
    logError("Error durante el proceso", error);
    return c.json(
      {
        success: false,
        error: error.message,
      },
      500,
    );
  }
});

export { facturaRoute };
