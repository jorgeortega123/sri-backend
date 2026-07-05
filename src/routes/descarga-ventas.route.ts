/**
 * POST /descarga-masiva/ventas
 *
 * Recibe un JSON con las claves de autorizacion:
 *   { data: { facturas: [{ clave_autorizacion: "..." }, ...] } }
 *
 * Valida cada clave, consulta el SRI, descarga los XML y retorna un ZIP.
 */

import { Hono } from "hono";
import { authorizeXml } from "osodreamer-sri-xml-signer";
import archiver from "archiver";
import { PassThrough } from "stream";
import { SRI_ENV } from "../constants/emisor.const";

type Env = {
  AMBIENTE: string;
  [key: string]: unknown;
};

const descargaVentasRoute = new Hono<{ Bindings: Env }>();

// ─── Consulta individual al SRI ─────────────────────────────────────────────

async function obtenerXml(claveAcceso: string, maxReintentos = 3): Promise<string | null> {
  for (let intento = 1; intento <= maxReintentos; intento++) {
    try {
      const result = await authorizeXml({ claveAcceso, env: SRI_ENV });
      if (result.comprobante) {
        return result.comprobante;
      }
      return null;
    } catch (e: any) {
      console.warn(`[DESCARGA-VENTAS] Intento ${intento} fallido para ${claveAcceso}: ${e.message}`);
      if (intento < maxReintentos) {
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }
  return null;
}

// ─── Crear ZIP en memoria ───────────────────────────────────────────────────

interface XmlEntry {
  nombre: string;
  xml: string;
}

function crearZip(xmls: XmlEntry[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const passthrough = new PassThrough();
    const chunks: Buffer[] = [];

    passthrough.on("data", (chunk: Buffer) => chunks.push(chunk));
    passthrough.on("end", () => resolve(Buffer.concat(chunks)));
    passthrough.on("error", reject);

    const archive = archiver("zip", { zlib: { level: 9 } });
    archive.on("error", reject);
    archive.pipe(passthrough);

    for (const entry of xmls) {
      archive.append(Buffer.from(entry.xml), { name: entry.nombre });
    }

    archive.finalize();
  });
}

// ─── Procesar lote ──────────────────────────────────────────────────────────

async function procesarLoteDescarga(claves: string[]): Promise<{ xmls: XmlEntry[]; fallidas: string[] }> {
  const LOTE = 5;
  const xmls: XmlEntry[] = [];
  const fallidas: string[] = [];

  for (let i = 0; i < claves.length; i += LOTE) {
    const lote = claves.slice(i, i + LOTE);
    console.log(
      `[DESCARGA-VENTAS] Procesando lote ${Math.floor(i / LOTE) + 1}/${Math.ceil(claves.length / LOTE)} (${lote.length} claves)`,
    );

    const resultados = await Promise.all(
      lote.map(async (clave) => {
        const xml = await obtenerXml(clave);
        return { clave, xml };
      }),
    );

    for (const { clave, xml } of resultados) {
      if (xml) {
        xmls.push({ nombre: `${clave}.xml`, xml });
      } else {
        fallidas.push(clave);
      }
    }

    if (i + LOTE < claves.length) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  return { xmls, fallidas };
}

// ─── Route ──────────────────────────────────────────────────────────────────

descargaVentasRoute.post("/", async (c) => {
  const timestamp = new Date().toISOString();
  console.log(`\n[${timestamp}] ========== POST /descarga-masiva/ventas ==========`);

  try {
    const body = await c.req.json();
    console.log(`[DESCARGA-VENTAS] Body recibido`);

    const facturas: any[] = body?.data?.facturas;
    if (!Array.isArray(facturas) || facturas.length === 0) {
      return c.json({
        success: false,
        error: "Enviar JSON con estructura: { data: { facturas: [{ clave_autorizacion: '...' }] } }",
      });
    }

    // Extraer y validar claves
    const clavesValidas: string[] = [];
    const clavesInvalidas: string[] = [];

    for (const f of facturas) {
      const clave = String(f.clave_autorizacion || "").trim();
      if (/^\d{49}$/.test(clave)) {
        clavesValidas.push(clave);
      } else {
        clavesInvalidas.push(clave || "(vacia)");
      }
    }

    if (clavesValidas.length === 0) {
      return c.json({
        success: false,
        error: "Ninguna clave de autorizacion es valida (deben tener 49 digitos)",
        clavesInvalidas,
      });
    }

    if (clavesInvalidas.length > 0) {
      console.warn(`[DESCARGA-VENTAS] ${clavesInvalidas.length} claves invalidas ignoradas`);
    }

    console.log(`[DESCARGA-VENTAS] ${clavesValidas.length} claves validas, ${clavesInvalidas.length} invalidas`);

    const { xmls, fallidas } = await procesarLoteDescarga(clavesValidas);

    console.log(
      `[DESCARGA-VENTAS] Resultado: ${xmls.length} descargados, ${fallidas.length} fallidos`,
    );

    if (xmls.length === 0) {
      return c.json({
        success: false,
        error: "No se pudo descargar ningun XML del SRI",
        fallidas,
      });
    }

    const fechaZip = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const nombreZip = `ventas_${fechaZip}.zip`;

    console.log(`[DESCARGA-VENTAS] Generando ZIP: ${nombreZip} con ${xmls.length} archivos`);

    const zipBuffer = await crearZip(xmls);

    console.log(`[DESCARGA-VENTAS] ZIP generado (${zipBuffer.length} bytes)`);
    console.log(`[DESCARGA-VENTAS] ==========================================\n`);

    const headers: Record<string, string> = {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${nombreZip}"`,
      "X-Total-Comprobantes": String(clavesValidas.length),
      "X-Descargados": String(xmls.length),
      "X-Fallidos": String(fallidas.length),
    };

    if (fallidas.length > 0) {
      headers["X-Fallidas"] = encodeURIComponent(fallidas.join("; "));
    }

    return new Response(zipBuffer, { headers });
  } catch (error: any) {
    console.error("[DESCARGA-VENTAS] ERROR:", error.message);
    return c.json({ success: false, error: error.message });
  }
});

export { descargaVentasRoute };
