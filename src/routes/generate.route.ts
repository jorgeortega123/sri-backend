import { Hono } from "hono";
import { ComprobanteType } from "osodreamer-sri-xml-signer";
import { XmlProccessService } from "../services/xml-proccess.service";
import { validateRequest } from "../validators/request.validator";
import { EMISOR, SRI_ENV } from "../constants/emisor.const";
import { OBLIGADO_CONTABILIDAD_ENUM } from "../constants/enums.const";

type Env = {
  SIGNATURAPWD: string;
  P12_CERTIFICATE: string;
  R2: R2Bucket;
};

const generateRoute = new Hono<{ Bindings: Env; Variables: { r2: R2Bucket } }>();
const xmlService = new XmlProccessService();

const P12_KEY = "certificates/alixon.p12";

// Helper para logs con timestamp
const log = (message: string, data?: any) => {
  const timestamp = new Date().toISOString();
  if (data !== undefined) {
    console.log(`[${timestamp}] [GENERATE] ${message}`, data);
  } else {
    console.log(`[${timestamp}] [GENERATE] ${message}`);
  }
};

const logError = (message: string, error: any) => {
  const timestamp = new Date().toISOString();
  console.error(`[${timestamp}] [GENERATE ERROR] ${message}`, error.message || error);
};

generateRoute.post("/", async (c) => {
  log("Iniciando proceso de generación...");
  try {
    const rawBody = await c.req.json();
    log("Body recibido:", rawBody);

    const body = validateRequest(rawBody);
    log("Validación OK - Tipo ID:", body.comprador.tipoIdentificacion);

    // Función helper para redondear a 2 decimales (evitar errores de punto flotante)
    const round2 = (num: number) => Math.round((num + Number.EPSILON) * 100) / 100;

    // Calcular detalles
    const detallesCalculados = body.detalles.map((d) => {
      const descuento = d.descuento || 0;
      const subtotal = round2(d.cantidad * d.precioUnitario - descuento);
      const iva = round2(subtotal * 0.15);
      return {
        codigoPrincipal: d.codigo,
        descripcion: d.descripcion,
        cantidad: d.cantidad,
        precioUnitario: d.precioUnitario,
        descuento,
        precioTotalSinImpuesto: subtotal,
        impuestos: {
          impuesto: [
            { codigo: 2, codigoPorcentaje: 4, tarifa: 15.0, baseImponible: subtotal, valor: iva },
          ],
        },
      };
    });

    const totalSinImpuestos = detallesCalculados.reduce((a, d) => a + d.precioTotalSinImpuesto, 0);
    const totalIva = detallesCalculados.reduce((a, d) => a + d.impuestos.impuesto[0].valor, 0);
    const importeTotal = totalSinImpuestos + totalIva;

    // Construir campos adicionales solo si existen
    const camposAdicionales: { nombre: string; value: string }[] = [];
    if (body.comprador.telefono) camposAdicionales.push({ nombre: "Telefono", value: body.comprador.telefono });
    if (body.comprador.email) camposAdicionales.push({ nombre: "Email", value: body.comprador.email });

    const comprobante: ComprobanteType = {
      infoTributaria: {
        ambiente: EMISOR.ambiente,
        razonSocial: EMISOR.razonSocial,
        nombreComercial: EMISOR.nombreComercial,
        ruc: EMISOR.ruc,
        estab: EMISOR.estab,
        ptoEmi: EMISOR.ptoEmi,
        secuencial: body.secuencial,
        dirMatriz: EMISOR.dirMatriz,
      },
      infoFactura: {
        fechaEmision: new Date(),
        dirEstablecimiento: EMISOR.dirEstablecimiento,
        obligadoContabilidad: OBLIGADO_CONTABILIDAD_ENUM.NO,
        tipoIdentificacionComprador: body.comprador.tipoIdentificacion,
        razonSocialComprador: body.comprador.razonSocial,
        identificacionComprador: body.comprador.identificacion,
        direccionComprador: body.comprador.direccion,
        totalSinImpuestos,
        totalDescuento: detallesCalculados.reduce((a, d) => a + d.descuento, 0),
        totalConImpuestos: {
          totalImpuesto: [
            { codigo: 2, codigoPorcentaje: 4, baseImponible: totalSinImpuestos, valor: totalIva },
          ],
        },
        propina: 0,
        importeTotal,
        moneda: "DOLAR",
        pagos: {
          pago: [{ formaPago: body.formaPagoEnum, total: importeTotal, plazo: 0, unidadTiempo: "dias" }],
        },
        valorRetIva: 0,
        valorRetRenta: 0,
      },
      detalles: { detalle: detallesCalculados },
      ...(camposAdicionales.length > 0 && {
        infoAdicional: { campoAdicional: camposAdicionales },
      }),
    };

    // 1. Generar
    log("Generando XML...");
    const { generatedXml, invoiceJson } = await xmlService.generateXML(comprobante);
    const claveAcceso = invoiceJson.factura.infoTributaria.claveAcceso;
    log(`XML generado - Clave: ${claveAcceso}`);

    // 2. Firmar
    log("Firmando XML...");
    const r2 = c.get("r2");
    const p12Object = await r2.get(P12_KEY);
    if (!p12Object) {
      throw new Error(`Certificado P12 no encontrado en R2: ${P12_KEY}`);
    }
    const p12Buffer = Buffer.from(await p12Object.arrayBuffer());
 //   const p12Password = c.env.SIGNATURAPWD;
       const p12Password = "M@uchiluisa1803"
    log(`P12 obtenido desde R2, tamaño: ${p12Buffer.length} bytes`);
    const signedXml = await xmlService.signXML({
      p12Buffer,
      password: p12Password,
      xmlBuffer: Buffer.from(generatedXml),
    });
    log("XML firmado OK");

    // 3. Validar
    log(`Validando en SRI... Ambiente: ${SRI_ENV}`);
    const validationResult = await xmlService.validateXML(Buffer.from(signedXml), SRI_ENV);
    log("Validación:", validationResult);

    // 4. Autorizar
    log("Autorizando...");
    const authorization = await xmlService.authorizeXML(claveAcceso, SRI_ENV);
    log(`Autorización: ${authorization.estadoAutorizacion}`);

    return c.json({
      success: true,
      claveAcceso,
      estado: authorization.estadoAutorizacion,
      fechaAutorizacion: authorization.fechaAutorizacion,
      xml: authorization.comprobante,
    });
  } catch (error: any) {
    logError("Error durante el proceso", error);
    return c.json({ success: false, error: error.message }, 500);
  }
});

export { generateRoute };
