/**
 * ══════════════════════════════════════════════════════════════════════════════
 * POST /consulta — Consulta comprobantes electrónicos al SRI desde archivo TXT
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Acepta un archivo TXT (TSV del SRI) via multipart/form-data.
 * El archivo tiene formato tabulado con columnas del SRI:
 *   RUC_EMISOR | RAZON_SOCIAL_EMISOR | TIPO_COMPROBANTE | SERIE_COMPROBANTE |
 *   CLAVE_ACCESO | FECHA_AUTORIZACION | FECHA_EMISION | IDENTIFICACION_RECEPTOR |
 *   VALOR_SIN_IMPUESTOS | IVA | IMPORTE_TOTAL | NUMERO_DOCUMENTO_MODIFICADO
 *
 * También acepta JSON para consulta directa:
 *   { "claveAcceso": "..." }           → una sola factura
 *   { "clavesAcceso": ["...", "..."] } → varias facturas
 *
 * Retorna los detalles completos de cada comprobante consultando directamente al SRI.
 * ══════════════════════════════════════════════════════════════════════════════
 */

import { Hono } from "hono";
import { authorizeXml } from "osodreamer-sri-xml-signer";
import { SRI_ENV } from "../constants/emisor.const";
import { parsearTXT, FilaSRI } from "../utils/sri-parser.util";

type Env = {
  AMBIENTE: string;
  [key: string]: unknown;
};

const consultaRoute = new Hono<{ Bindings: Env }>();

// ─── Parser de TXT del SRI (TSV) → importado de utils/sri-parser.util.ts ───

// ─── Parser de XML a JSON estructurado ──────────────────────────────────────

function parseXMLDetalles(xml: string) {
  const detalles: any[] = [];

  const detalleRegex = /<detalle>([\s\S]*?)<\/detalle>/g;
  let match: RegExpExecArray | null;

  while ((match = detalleRegex.exec(xml)) !== null) {
    const block = match[1];

    const getTag = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
      return m ? m[1].trim() : "";
    };

    const getTagNum = (tag: string) => {
      const v = getTag(tag);
      return v ? parseFloat(v) : 0;
    };

    const impuestos: any[] = [];
    const impRegex = /<impuesto>([\s\S]*?)<\/impuesto>/g;
    let impMatch: RegExpExecArray | null;
    while ((impMatch = impRegex.exec(block)) !== null) {
      const impBlock = impMatch[1];
      const getImp = (tag: string) => {
        const m = impBlock.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
        return m ? m[1].trim() : "";
      };
      impuestos.push({
        codigo: getImp("codigo"),
        codigoPorcentaje: getImp("codigoPorcentaje"),
        tarifa: parseFloat(getImp("tarifa")) || 0,
        baseImponible: parseFloat(getImp("baseImponible")) || 0,
        valor: parseFloat(getImp("valor")) || 0,
      });
    }

    detalles.push({
      codigoPrincipal: getTag("codigoPrincipal"),
      codigoAuxiliar: getTag("codigoAuxiliar"),
      descripcion: getTag("descripcion"),
      cantidad: getTagNum("cantidad"),
      precioUnitario: getTagNum("precioUnitario"),
      descuento: getTagNum("descuento"),
      precioTotalSinImpuesto: getTagNum("precioTotalSinImpuesto"),
      impuestos,
    });
  }

  return detalles;
}

function parseXMLFactura(xml: string) {
  const getTag = (parent: string, tag: string) => {
    const regex = new RegExp(`<${parent}>([\\s\\S]*?)<\\/${parent}>`);
    const parentMatch = xml.match(regex);
    if (!parentMatch) return "";
    const m = parentMatch[1].match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
    return m ? m[1].trim() : "";
  };

  const getTagNum = (parent: string, tag: string) => {
    const v = getTag(parent, tag);
    return v ? parseFloat(v) : 0;
  };

  const infoTributaria = {
    ambiente: getTag("infoTributaria", "ambiente"),
    tipoEmision: getTag("infoTributaria", "tipoEmision"),
    razonSocial: getTag("infoTributaria", "razonSocial"),
    nombreComercial: getTag("infoTributaria", "nombreComercial"),
    ruc: getTag("infoTributaria", "ruc"),
    claveAcceso: getTag("infoTributaria", "claveAcceso"),
    codDoc: getTag("infoTributaria", "codDoc"),
    estab: getTag("infoTributaria", "estab"),
    ptoEmi: getTag("infoTributaria", "ptoEmi"),
    secuencial: getTag("infoTributaria", "secuencial"),
    dirMatriz: getTag("infoTributaria", "dirMatriz"),
  };

  const infoFactura = {
    fechaEmision: getTag("infoFactura", "fechaEmision"),
    dirEstablecimiento: getTag("infoFactura", "dirEstablecimiento"),
    obligadoContabilidad: getTag("infoFactura", "obligadoContabilidad"),
    tipoIdentificacionComprador: getTag("infoFactura", "tipoIdentificacionComprador"),
    razonSocialComprador: getTag("infoFactura", "razonSocialComprador"),
    identificacionComprador: getTag("infoFactura", "identificacionComprador"),
    direccionComprador: getTag("infoFactura", "direccionComprador"),
    totalSinImpuestos: getTagNum("infoFactura", "totalSinImpuestos"),
    totalDescuento: getTagNum("infoFactura", "totalDescuento"),
    propina: getTagNum("infoFactura", "propina"),
    importeTotal: getTagNum("infoFactura", "importeTotal"),
    moneda: getTag("infoFactura", "moneda"),
  };

  const totalImpuesto: any[] = [];
  const tiRegex = /<totalImpuesto>([\s\S]*?)<\/totalImpuesto>/g;
  const infoFacturaBlock = xml.match(/<infoFactura>([\s\S]*?)<\/infoFactura>/);
  if (infoFacturaBlock) {
    let tiMatch: RegExpExecArray | null;
    while ((tiMatch = tiRegex.exec(infoFacturaBlock[1])) !== null) {
      const block = tiMatch[1];
      const get = (tag: string) => {
        const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
        return m ? m[1].trim() : "";
      };
      totalImpuesto.push({
        codigo: get("codigo"),
        codigoPorcentaje: get("codigoPorcentaje"),
        baseImponible: parseFloat(get("baseImponible")) || 0,
        valor: parseFloat(get("valor")) || 0,
      });
    }
  }

  const pagos: any[] = [];
  const pagoRegex = /<pago>([\s\S]*?)<\/pago>/g;
  if (infoFacturaBlock) {
    let pagoMatch: RegExpExecArray | null;
    while ((pagoMatch = pagoRegex.exec(infoFacturaBlock[1])) !== null) {
      const block = pagoMatch[1];
      const get = (tag: string) => {
        const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
        return m ? m[1].trim() : "";
      };
      pagos.push({
        formaPago: get("formaPago"),
        total: parseFloat(get("total")) || 0,
        plazo: parseFloat(get("plazo")) || 0,
        unidadTiempo: get("unidadTiempo"),
      });
    }
  }

  const detalles = parseXMLDetalles(xml);

  const camposAdicionales: any[] = [];
  const campoRegex = /<campoAdicional[^>]*>([\s\S]*?)<\/campoAdicional>/g;
  let campoMatch: RegExpExecArray | null;
  while ((campoMatch = campoRegex.exec(xml)) !== null) {
    const nombreMatch = campoMatch[0].match(/nombre="([^"]*)"/);
    camposAdicionales.push({
      nombre: nombreMatch ? nombreMatch[1] : "",
      valor: campoMatch[1].trim(),
    });
  }

  return {
    infoTributaria,
    infoFactura: {
      ...infoFactura,
      totalConImpuestos: totalImpuesto,
      pagos,
    },
    detalles,
    infoAdicional: camposAdicionales.length > 0 ? camposAdicionales : undefined,
  };
}

// ─── Consulta individual al SRI ─────────────────────────────────────────────

async function consultarComprobante(claveAcceso: string): Promise<any> {
  console.log(`[CONSULTA] Consultando clave: ${claveAcceso}`);

  const MAX_REINTENTOS = 3;
  const DELAY_MS = 2000;

  for (let intento = 1; intento <= MAX_REINTENTOS; intento++) {
    try {
      const result = await authorizeXml({ claveAcceso, env: SRI_ENV });
      const xmlComprobante = result.comprobante || "";

      return {
        claveAcceso,
        estado: result.estadoAutorizacion,
        fechaAutorizacion: result.fechaAutorizacion,
        datos: xmlComprobante ? parseXMLFactura(xmlComprobante) : null,
      };
    } catch (e: any) {
      console.warn(`[CONSULTA] Intento ${intento} fallido para ${claveAcceso}: ${e.message}`);
      if (intento < MAX_REINTENTOS) {
        await new Promise((r) => setTimeout(r, DELAY_MS));
      } else {
        return {
          claveAcceso,
          estado: "ERROR",
          error: e.message,
          datos: null,
        };
      }
    }
  }
}

// ─── Procesar lote de claves ────────────────────────────────────────────────

async function procesarLote(claves: string[], datosArchivo?: Map<string, FilaSRI>): Promise<any[]> {
  const LOTE = 5;
  const resultados: any[] = [];

  for (let i = 0; i < claves.length; i += LOTE) {
    const lote = claves.slice(i, i + LOTE);
    console.log(`[CONSULTA] Procesando lote ${Math.floor(i / LOTE) + 1}/${Math.ceil(claves.length / LOTE)} (${lote.length} claves)`);

    const respuestas = await Promise.all(lote.map((c) => consultarComprobante(c)));

    // Cruzar con datos del archivo si están disponibles
    for (const resp of respuestas) {
      const filaArchivo = datosArchivo?.get(resp.claveAcceso);
      if (filaArchivo) {
        resp.datosArchivo = filaArchivo;
      }
      resultados.push(resp);
    }

    // Pausa entre lotes
    if (i + LOTE < claves.length) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  return resultados;
}

// ─── Route ──────────────────────────────────────────────────────────────────

consultaRoute.post("/", async (c) => {
  const timestamp = new Date().toISOString();
  console.log(`\n[${timestamp}] ========== POST /consulta ==========`);

  try {
    const contentType = c.req.header("content-type") || "";
    console.log(`[CONSULTA] Content-Type: ${contentType}`);

    // ── CASO 1: Archivo TXT (multipart/form-data) ──
    if (contentType.includes("multipart/form-data")) {
      console.log("[CONSULTA] Detectado multipart/form-data — procesando archivo...");
      const body = await c.req.parseBody();
      console.log("[CONSULTA] Campos recibidos en form-data:", Object.keys(body));

      const archivo = body["archivo"];

      if (!archivo || !(archivo instanceof File)) {
        console.error("[CONSULTA] Campo 'archivo' no encontrado o no es un archivo. Recibido:", typeof archivo);
        return c.json({ success: false, error: "Enviar el archivo TXT como campo 'archivo' en form-data" });
      }

      const txt = await archivo.text();
      console.log(`[CONSULTA] Archivo recibido: "${archivo.name}" (${txt.length} bytes)`);
      console.log(`[CONSULTA] Primeras 300 chars del archivo:\n${txt.substring(0, 300)}`);

      const filas = parsearTXT(txt);
      if (filas.length === 0) {
        console.error("[CONSULTA] No se encontraron claves válidas en el archivo");
        return c.json({ success: false, error: "No se encontraron claves de acceso válidas en el archivo" });
      }

      console.log(`[CONSULTA] ${filas.length} comprobantes detectados en el archivo`);
      console.log(`[CONSULTA] Primera clave: ${filas[0].claveAcceso}`);
      console.log(`[CONSULTA] Última clave: ${filas[filas.length - 1].claveAcceso}`);

      // Mapa de clave → datos del archivo para cruzar después
      const datosArchivo = new Map<string, FilaSRI>();
      const claves: string[] = [];
      for (const f of filas) {
        datosArchivo.set(f.claveAcceso, f);
        claves.push(f.claveAcceso);
      }

      const resultados = await procesarLote(claves, datosArchivo);

      const exitosas = resultados.filter((r) => r.estado !== "ERROR").length;
      const fallidas = resultados.filter((r) => r.estado === "ERROR").length;

      // Resumen financiero con los datos del archivo
      const totalSinImpuestos = filas.reduce((s, f) => s + f.valorSinImpuestos, 0);
      const totalIva = filas.reduce((s, f) => s + f.iva, 0);
      const totalGeneral = filas.reduce((s, f) => s + f.importeTotal, 0);

      console.log(`[CONSULTA] Resultado final: ${exitosas} exitosas, ${fallidas} fallidas de ${claves.length} total`);
      console.log(`[CONSULTA] ==========================================\n`);

      return c.json({
        success: true,
        resumen: {
          total: claves.length,
          exitosas,
          fallidas,
          archivo: archivo.name,
          montosArchivo: {
            totalSinImpuestos: Math.round(totalSinImpuestos * 100) / 100,
            iva: Math.round(totalIva * 100) / 100,
            importeTotal: Math.round(totalGeneral * 100) / 100,
          },
        },
        data: resultados,
      });
    }

    // ── CASO 2: JSON directo ──
    console.log("[CONSULTA] Detectado JSON — procesando claves...");
    const body = await c.req.json();
    console.log("[CONSULTA] Body recibido:", JSON.stringify(body).substring(0, 500));

    const clavesRaw: string[] = body.clavesAcceso || (body.claveAcceso ? [body.claveAcceso] : []);

    if (clavesRaw.length === 0) {
      console.error("[CONSULTA] No se recibieron claves de acceso");
      return c.json({ success: false, error: "Enviar archivo TXT (form-data campo 'archivo'), o JSON con 'claveAcceso'/'clavesAcceso'" });
    }

    console.log(`[CONSULTA] ${clavesRaw.length} claves recibidas`);

    const claves = clavesRaw.filter((c: string) => /^\d{49}$/.test(c.trim()));
    if (claves.length === 0) {
      console.error("[CONSULTA] Ninguna clave tiene formato válido (49 dígitos)");
      return c.json({ success: false, error: "Las claves de acceso deben tener 49 dígitos numéricos" });
    }

    console.log(`[CONSULTA] ${claves.length} claves válidas`);

    if (claves.length === 1) {
      const resultado = await consultarComprobante(claves[0].trim());
      console.log(`[CONSULTA] Resultado individual: estado=${resultado.estado}`);
      console.log(`[CONSULTA] ==========================================\n`);
      return c.json({ success: true, data: resultado });
    }

    const resultados = await procesarLote(claves);

    const exitosas = resultados.filter((r) => r.estado !== "ERROR").length;
    const fallidas = resultados.filter((r) => r.estado === "ERROR").length;

    console.log(`[CONSULTA] Resultado final: ${exitosas} exitosas, ${fallidas} fallidas de ${claves.length} total`);
    console.log(`[CONSULTA] ==========================================\n`);

    return c.json({
      success: true,
      resumen: { total: claves.length, exitosas, fallidas },
      data: resultados,
    });

  } catch (error: any) {
    console.error(`[CONSULTA] ==========================================`);
    console.error("[CONSULTA] ERROR NO CONTROLADO:", error.message);
    console.error("[CONSULTA] Stack:", error.stack);
    console.error(`[CONSULTA] ==========================================\n`);
    return c.json({ success: false, error: error.message });
  }
});

export { consultaRoute };
