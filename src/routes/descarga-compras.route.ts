/**
 * POST /descarga-masiva/compras
 *
 * Acepta un archivo TXT (TSV del SRI) via multipart/form-data con el mismo
 * formato que usa /consulta. Consulta cada clave de acceso al SRI, obtiene
 * el XML autorizado y retorna un archivo ZIP con todos los XMLs descargados.
 *
 * Los archivos dentro del ZIP se nombran como: {rucEmisor}_{serieComprobante}.xml
 */

import { Hono } from "hono";
import { authorizeXml } from "osodreamer-sri-xml-signer";
import archiver from "archiver";
import { PassThrough } from "stream";
import { parsearTXT, FilaSRI } from "../utils/sri-parser.util";
import { SRI_ENV } from "../constants/emisor.const";

type Env = {
  AMBIENTE: string;
  [key: string]: unknown;
};

const descargaComprasRoute = new Hono<{ Bindings: Env }>();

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
      console.warn(`[DESCARGA-COMPRAS] Intento ${intento} fallido para ${claveAcceso}: ${e.message}`);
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

async function procesarLoteDescarga(filas: FilaSRI[]): Promise<{ xmls: XmlEntry[]; fallidas: string[] }> {
  const LOTE = 5;
  const xmls: XmlEntry[] = [];
  const fallidas: string[] = [];

  for (let i = 0; i < filas.length; i += LOTE) {
    const lote = filas.slice(i, i + LOTE);
    console.log(
      `[DESCARGA-COMPRAS] Procesando lote ${Math.floor(i / LOTE) + 1}/${Math.ceil(filas.length / LOTE)} (${lote.length} claves)`,
    );

    const resultados = await Promise.all(
      lote.map(async (fila) => {
        const xml = await obtenerXml(fila.claveAcceso);
        return { fila, xml };
      }),
    );

    for (const { fila, xml } of resultados) {
      if (xml) {
        const nombre = `${fila.rucEmisor}_${fila.serieComprobante}.xml`;
        xmls.push({ nombre, xml });
      } else {
        fallidas.push(`${fila.rucEmisor}_${fila.serieComprobante} (${fila.claveAcceso})`);
      }
    }

    // Pausa entre lotes para no saturar el SRI
    if (i + LOTE < filas.length) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  return { xmls, fallidas };
}

// ─── Route ──────────────────────────────────────────────────────────────────

descargaComprasRoute.post("/", async (c) => {
  const timestamp = new Date().toISOString();
  console.log(`\n[${timestamp}] ========== POST /descarga-masiva/compras ==========`);

  try {
    const contentType = c.req.header("content-type") || "";

    if (!contentType.includes("multipart/form-data")) {
      return c.json({
        success: false,
        error: "Enviar el archivo TXT como campo 'archivo' en multipart/form-data",
      });
    }

    const body = await c.req.parseBody();
    const archivo = body["archivo"];

    if (!archivo || !(archivo instanceof File)) {
      return c.json({
        success: false,
        error: "Campo 'archivo' no encontrado. Enviar el archivo TXT como campo 'archivo' en form-data",
      });
    }

    const txt = await archivo.text();
    console.log(`[DESCARGA-COMPRAS] Archivo recibido: "${archivo.name}" (${txt.length} bytes)`);

    const filas = parsearTXT(txt);
    if (filas.length === 0) {
      return c.json({
        success: false,
        error: "No se encontraron claves de acceso validas en el archivo",
      });
    }

    console.log(`[DESCARGA-COMPRAS] ${filas.length} comprobantes detectados`);

    const { xmls, fallidas } = await procesarLoteDescarga(filas);

    console.log(
      `[DESCARGA-COMPRAS] Resultado: ${xmls.length} descargados, ${fallidas.length} fallidos`,
    );

    if (xmls.length === 0) {
      return c.json({
        success: false,
        error: "No se pudo descargar ningun XML del SRI",
        fallidas,
      });
    }

    // Generar nombre del ZIP
    const fechaZip = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const nombreZip = `compras_${fechaZip}.zip`;

    console.log(`[DESCARGA-COMPRAS] Generando ZIP: ${nombreZip} con ${xmls.length} archivos`);

    const zipBuffer = await crearZip(xmls);

    console.log(`[DESCARGA-COMPRAS] ZIP generado (${zipBuffer.length} bytes)`);
    console.log(`[DESCARGA-COMPRAS] ==========================================\n`);

    // Si hubo fallidas, agregarlas como header para que el cliente sepa
    const headers: Record<string, string> = {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${nombreZip}"`,
      "X-Total-Comprobantes": String(filas.length),
      "X-Descargados": String(xmls.length),
      "X-Fallidos": String(fallidas.length),
    };

    if (fallidas.length > 0) {
      headers["X-Fallidas"] = encodeURIComponent(fallidas.join("; "));
    }

    return new Response(zipBuffer, { headers });
  } catch (error: any) {
    console.error("[DESCARGA-COMPRAS] ERROR:", error.message);
    return c.json({ success: false, error: error.message });
  }
});

export { descargaComprasRoute };
