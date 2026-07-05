/**
 * POST /descarga-venta
 *
 * Recibe una sola clave de autorizacion y retorna el XML directamente.
 * Body: { data: { factura: "clave_acceso" } }
 */

import { Hono } from "hono";
import { authorizeXml } from "osodreamer-sri-xml-signer";
import { SRI_ENV } from "../constants/emisor.const";

type Env = {
  AMBIENTE: string;
  [key: string]: unknown;
};

const descargaVentaRoute = new Hono<{ Bindings: Env }>();

descargaVentaRoute.post("/", async (c) => {
  const timestamp = new Date().toISOString();
  console.log(`\n[${timestamp}] ========== POST /descarga-venta ==========`);

  try {
    const body = await c.req.json();

    const claveAcceso = String(body?.data?.factura || "").trim();
    if (!/^\d{49}$/.test(claveAcceso)) {
      return c.json({
        success: false,
        error: "Clave de acceso invalida. Debe tener 49 digitos.",
      });
    }

    console.log(`[DESCARGA-VENTA] Consultando: ${claveAcceso}`);

    const MAX_REINTENTOS = 3;
    let xml: string | null = null;

    for (let intento = 1; intento <= MAX_REINTENTOS; intento++) {
      try {
        const result = await authorizeXml({ claveAcceso, env: SRI_ENV });
        xml = result.comprobante || null;
        break;
      } catch (e: any) {
        console.warn(`[DESCARGA-VENTA] Intento ${intento} fallido: ${e.message}`);
        if (intento < MAX_REINTENTOS) {
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    }

    if (!xml) {
      return c.json({
        success: false,
        error: "No se pudo obtener el XML del SRI",
      });
    }

    console.log(`[DESCARGA-VENTA] XML obtenido (${xml.length} bytes)`);
    console.log(`[DESCARGA-VENTA] ==========================================\n`);

    return new Response(xml, {
      headers: {
        "Content-Type": "application/xml",
        "Content-Disposition": `attachment; filename="${claveAcceso}.xml"`,
      },
    });
  } catch (error: any) {
    console.error("[DESCARGA-VENTA] ERROR:", error.message);
    return c.json({ success: false, error: error.message });
  }
});

export { descargaVentaRoute };
