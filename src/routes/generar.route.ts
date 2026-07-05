/**
 * ══════════════════════════════════════════════════════════════════════════════
 * POST /generar — Endpoint genérico para todos los comprobantes electrónicos SRI
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Tipos de documento soportados (campo "tipo_documento" en el body):
 *
 *   "factura"      | "01"  → Factura electrónica
 *   "liquidacion"  | "03"  → Liquidación de compra de bienes
 *   "nota_credito" | "04"  → Nota de crédito
 *   "nota_debito"  | "05"  → Nota de débito
 *   "guia_remision"| "06"  → Guía de remisión
 *   "retencion"    | "07"  → Comprobante de retención
 *
 * Flujo general (igual para todos los tipos):
 *   1. Parsear body y leer tipo_documento
 *   2. Obtener certificado P12 (de R2 o variable de entorno)
 *   3. Generar el XML del comprobante (lógica específica por tipo)
 *   4. Firmar el XML con el certificado P12 (XAdES-BES)
 *   5. Enviar al SRI para validación
 *   6. Solicitar autorización al SRI
 *   7. Guardar XML autorizado en R2 (opcional)
 *   8. Retornar resultado
 *
 * Ver cada archivo en src/documentos/*.doc.ts para ver la estructura
 * de request y la lógica de generación XML de cada tipo.
 * ══════════════════════════════════════════════════════════════════════════════
 */

import { Hono } from "hono";
import { signXml, validateXml, authorizeXml } from "osodreamer-sri-xml-signer";
import { R2Service } from "../services/r2.service";
import { guardarXmlLocal } from "../services/local-xml.service";
import { SRI_ENV } from "../constants/emisor.const";

// Importar builders de cada tipo de documento
import { buildFactura } from "../documentos/factura.doc";
import { buildLiquidacion } from "../documentos/liquidacion.doc";
import { buildNotaCredito } from "../documentos/nota-credito.doc";
import { buildNotaDebito } from "../documentos/nota-debito.doc";
import { buildGuiaRemision } from "../documentos/guia-remision.doc";
import { buildRetencion } from "../documentos/retencion.doc";

// ─── Tipos de Cloudflare Workers ───────────────────────────────────────────────

type Env = {
  SIGNATURAPWD: string;
  P12_CERTIFICATE: string;
  AMBIENTE: string;
  R2: R2Bucket;
  [key: string]: unknown;
};

const generarRoute = new Hono<{ Bindings: Env }>();

// ─── Helper: obtener certificado P12 por signatureID ─────────────────────────
//
// Orden de búsqueda:
//   1. R2 bucket  →  "{signatureId}.p12"
//   2. Filesystem →  "p12/{signatureId}.p12"  (solo desarrollo local con Node.js)
//   3. Env var    →  P12_CERTIFICATE (base64, fallback genérico)

async function obtenerCertificado(env: Env, signatureId: string): Promise<Buffer> {
  const archivo = `${signatureId}.p12`;

  // Prioridad 1: R2 bucket (Workers + local si está configurado)
  if (env.R2) {
    try {
      const r2 = new R2Service(env.R2);
      if (await r2.existe(archivo)) {
        const buf = await r2.obtener(archivo);
        console.log(`[GENERAR] Certificado "${archivo}" obtenido de R2`);
        return buf;
      }
    } catch (e: any) {
      console.warn("[GENERAR] R2 no disponible:", e.message);
    }
  }

  // Prioridad 2: Filesystem local — p12/{signatureId}.p12
  // (el import dinámico falla silenciosamente en Cloudflare Workers)
  try {
    const fs = await import("fs");
    const path = await import("path");
    const p12Path = path.join(process.cwd(), "p12", archivo);
    if (fs.existsSync(p12Path)) {
      console.log(`[GENERAR] Certificado "${archivo}" obtenido del filesystem local`);
      return fs.readFileSync(p12Path);
    }
  } catch { /* no disponible en Workers */ }

  // Prioridad 3: Variable de entorno P12_CERTIFICATE en base64 (fallback genérico)
  if (env.P12_CERTIFICATE) {
    console.log(`[GENERAR] Certificado obtenido de variable de entorno (fallback genérico)`);
    return Buffer.from(env.P12_CERTIFICATE, "base64");
  }

  throw new Error(
    `Certificado "${archivo}" no encontrado. ` +
    `Asegúrate de que existe en: p12/${archivo} (local) o en R2 (Workers)`
  );
}

// ─── Helper: determinar tipo de documento ─────────────────────────────────────

function normalizarTipo(tipo: string): string {
  const mapa: Record<string, string> = {
    factura: "factura", "01": "factura",
    liquidacion: "liquidacion", "03": "liquidacion",
    nota_credito: "nota_credito", "04": "nota_credito",
    nota_debito: "nota_debito", "05": "nota_debito",
    guia_remision: "guia_remision", "06": "guia_remision",
    retencion: "retencion", "07": "retencion",
  };
  return mapa[tipo?.toLowerCase()] || "";
}

// ─── Route principal ───────────────────────────────────────────────────────────

generarRoute.post("/", async (c) => {
  console.log("========================================");
  console.log("[GENERAR] Iniciando proceso...");

  try {
    // 1. Parsear body
    let body: any;
    try {
      body = await c.req.json();
      console.log("[GENERAR] Body recibido:", JSON.stringify(body));
    } catch (e: any) {
      console.error("[GENERAR] Error parseando JSON:", e.message);
      return c.json({ success: false, error: "JSON inválido. Enviar Content-Type: application/json" });
    }

    const tipoRaw: string = body.tipo_documento || "";
    const tipo = normalizarTipo(tipoRaw);
    console.log(`[GENERAR] tipo_documento raw: "${tipoRaw}" → normalizado: "${tipo}"`);

    if (!tipo) {
      console.error(`[GENERAR] 400 — tipo_documento inválido: "${tipoRaw}"`);
      return c.json({
        success: false,
        error: `Campo "tipo_documento" inválido o ausente: "${tipoRaw}". Valores válidos: factura, liquidacion, nota_credito, nota_debito, guia_remision, retencion`,
      });
    }

    // Leer signatureID del request — identifica qué certificado .p12 usar
    const signatureId: string = body.empresa?.signatureID?.trim();
    console.log(`[GENERAR] empresa.signatureID: "${signatureId}"`);
    if (!signatureId) {
      console.error("[GENERAR] 400 — empresa.signatureID ausente o vacío");
      return c.json({ success: false, error: 'El campo "empresa.signatureID" es requerido' });
    }

    console.log(`[GENERAR] tipo_documento: ${tipo} (recibido: "${tipoRaw}")`);
    console.log(`[GENERAR] pago_id: ${body.pago_id}`);
    console.log(`[GENERAR] signatureID: ${signatureId}`);

    // 2. Obtener certificado P12 según el signatureID
    let p12Buffer: Buffer;
    try {
      p12Buffer = await obtenerCertificado(c.env, signatureId);
    } catch (e: any) {
      return c.json({ success: false, error: e.message });
    }

    // Contraseña específica por firma: SIGNATURAPWD_{signatureId} (ej: SIGNATURAPWD_empresa1)
    // Si no existe la específica, usa SIGNATURAPWD como fallback genérico.
    const passwordKey = `SIGNATURAPWD_${signatureId}`;
    const password: string =
      (c.env?.[passwordKey] as string) || process.env[passwordKey] ||
      c.env?.SIGNATURAPWD || process.env.SIGNATURAPWD || "";

    // 3. Generar XML según el tipo de documento (switch)
    console.log(`[GENERAR] Generando XML para: ${tipo}`);
    let xmlGenerado: string;
    let claveAcceso: string;
    let numeroDocumento: string;

    switch (tipo) {
      case "factura": {
        const r = await buildFactura(body);
        xmlGenerado = r.xml; claveAcceso = r.claveAcceso; numeroDocumento = r.numeroDocumento;
        break;
      }
      case "liquidacion": {
        const r = buildLiquidacion(body);
        xmlGenerado = r.xml; claveAcceso = r.claveAcceso; numeroDocumento = r.numeroDocumento;
        break;
      }
      case "nota_credito": {
        const r = buildNotaCredito(body);
        xmlGenerado = r.xml; claveAcceso = r.claveAcceso; numeroDocumento = r.numeroDocumento;
        break;
      }
      case "nota_debito": {
        const r = buildNotaDebito(body);
        xmlGenerado = r.xml; claveAcceso = r.claveAcceso; numeroDocumento = r.numeroDocumento;
        break;
      }
      case "guia_remision": {
        const r = buildGuiaRemision(body);
        xmlGenerado = r.xml; claveAcceso = r.claveAcceso; numeroDocumento = r.numeroDocumento;
        break;
      }
      case "retencion": {
        const r = buildRetencion(body);
        xmlGenerado = r.xml; claveAcceso = r.claveAcceso; numeroDocumento = r.numeroDocumento;
        break;
      }
      default:
        return c.json({ success: false, error: `Tipo no soportado: ${tipo}` });
    }

    console.log(`[GENERAR] XML generado — clave: ${claveAcceso}`);

    // 4. Firmar XML con certificado P12 (XAdES-BES)
    console.log("[GENERAR] Firmando XML...");
    let xmlFirmado: string;
    try {
      xmlFirmado = await signXml({ p12Buffer, password, xmlBuffer: Buffer.from(xmlGenerado) });
      console.log("[GENERAR] XML firmado OK");
    } catch (e: any) {
      console.error("[GENERAR] Error al firmar:", e.message);
      return c.json({ success: false, error: "Error al firmar XML: " + e.message });
    }

    // 5. Validar en el SRI (con reintentos por ECONNRESET / errores de red)
    console.log(`[GENERAR] Validando en SRI (${SRI_ENV})...`);
    const VALIDAR_REINTENTOS = 2;
    const VALIDAR_DELAY = 3000;

    for (let intentoVal = 1; intentoVal <= VALIDAR_REINTENTOS; intentoVal++) {
      try {
        const validacion = await validateXml({ xml: Buffer.from(xmlFirmado), env: SRI_ENV });
        console.log("[GENERAR] Validación SRI:", validacion);
        break; // éxito
      } catch (e: any) {
        const msg = e.message || "";
        // "CLAVE ACCESO REGISTRADA" → ya fue validada, proceder a autorizar
        if (msg.includes("CLAVE ACCESO REGISTRADA")) {
          console.warn("[GENERAR] Clave ya registrada en SRI (reenvío), procediendo a autorización...");
          break;
        }
        const esErrorRed = /ECONNRESET|ECONNREFUSED|ETIMEDOUT|socket hang up|fetch failed/i.test(msg);
        if (esErrorRed && intentoVal < VALIDAR_REINTENTOS) {
          console.warn(`[GENERAR] Validación intento ${intentoVal} fallido (error de red): ${msg}`);
          console.log(`[GENERAR] Reintentando validación en ${VALIDAR_DELAY / 1000}s...`);
          await new Promise((r) => setTimeout(r, VALIDAR_DELAY));
        } else {
          console.error("[GENERAR] Error en validación SRI:", msg);
          return c.json({ success: false, error: "Error en validación SRI: " + msg });
        }
      }
    }

    // 6. Autorizar en el SRI (con reintentos — el SRI necesita tiempo tras la validación)
    console.log("[GENERAR] Autorizando en SRI...");
    let autorizacion: any;
    const MAX_REINTENTOS = 3;
    const DELAY_MS = 3000;

    for (let intento = 1; intento <= MAX_REINTENTOS; intento++) {
      try {
        console.log(`[GENERAR] Intento de autorización ${intento}/${MAX_REINTENTOS}...`);
        autorizacion = await authorizeXml({ claveAcceso, env: SRI_ENV });
        console.log("[GENERAR] Autorización:", autorizacion.estadoAutorizacion);
        break; // éxito → salir del loop
      } catch (e: any) {
        console.warn(`[GENERAR] Intento ${intento} fallido: ${e.message}`);
        if (intento < MAX_REINTENTOS) {
          console.log(`[GENERAR] Esperando ${DELAY_MS / 1000}s antes de reintentar...`);
          await new Promise((r) => setTimeout(r, DELAY_MS));
        } else {
          console.error("[GENERAR] Autorización fallida después de", MAX_REINTENTOS, "intentos");
          return c.json({ success: false, error: "Error en autorización SRI: " + e.message });
        }
      }
    }

    // 7. Guardar XML autorizado en R2 (respaldo en nube, opcional, no bloquea si falla)
    if (c.env.R2) {
      try {
        const r2 = new R2Service(c.env.R2);
        await r2.guardar(`${tipo}/${claveAcceso}.xml`, Buffer.from(autorizacion.comprobante));
        console.log(`[GENERAR] XML guardado en R2: ${tipo}/${claveAcceso}.xml`);
      } catch (e: any) {
        console.warn("[GENERAR] No se pudo guardar en R2:", e.message);
      }
    }

    // 7b. Guardar XML autorizado en disco local (volumen ./xml → /app/xml)
    await guardarXmlLocal(tipo, claveAcceso, autorizacion.comprobante);

    console.log("[GENERAR] Proceso completado exitosamente");
    console.log("========================================");

    // 8. Retornar resultado
    return c.json({
      success: true,
      data: {
        pago_id: body.pago_id,
        tipo_documento: tipo,
        claveAcceso,
        numeroDocumento,
        estado: autorizacion.estadoAutorizacion,
        fechaAutorizacion: autorizacion.fechaAutorizacion,
        xml: autorizacion.comprobante,
      },
    });

  } catch (error: any) {
    console.error("[GENERAR] Error inesperado:", error.message);
    if (error.errors) {
      console.error("[GENERAR] Detalles de validación:", JSON.stringify(error.errors, null, 2));
      return c.json({ success: false, error: error.message, detalles: error.errors });
    }
    return c.json({ success: false, error: error.message });
  }
});

export { generarRoute };
