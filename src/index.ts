import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { generateRoute } from "./routes/generate.route";
import { pruebaRoute } from "./routes/prueba.route";
import { facturaRoute } from "./routes/factura.route";
import { generarRoute } from "./routes/generar.route";
import { consultaRoute } from "./routes/consulta.route";
import { descargaComprasRoute } from "./routes/descarga-compras.route";
import { descargaVentasRoute } from "./routes/descarga-ventas.route";
import { descargaVentaRoute } from "./routes/descarga-venta.route";

const app = new Hono();

// CORS — permitir peticiones desde el frontend de Megamobilier
app.use("*", cors({
  origin: [
    "https://contriva.megamobilier.com",
    "https://megamobilier.com",
  ],
  allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowHeaders: ["Content-Type", "Authorization"],
}));

// Middleware de logging para todas las requests
app.use("*", async (c, next) => {
  const start = Date.now();
  const method = c.req.method;
  const path = c.req.path;
  const timestamp = new Date().toISOString();

  console.log(`[${timestamp}] 📥 ${method} ${path}`);

  await next();

  const duration = Date.now() - start;
  const status = c.res.status;
  const emoji = status >= 400 ? "❌" : status >= 300 ? "⚠️" : "✅";

  console.log(`[${timestamp}] ${emoji} ${method} ${path} - ${status} (${duration}ms)`);
});

app.route("/generate", generateRoute);
app.route("/prueba", pruebaRoute);
app.route("/factura", facturaRoute);
app.route("/generar", generarRoute);
app.route("/consulta", consultaRoute);
app.route("/descarga-masiva/compras", descargaComprasRoute);
app.route("/descarga-masiva/ventas", descargaVentasRoute);
app.route("/descarga-venta", descargaVentaRoute);

const PORT = Number(process.env.PORT) || 3001;

serve({ fetch: app.fetch, port: PORT }, (info) => {
  console.log(`========================================`);
  console.log(`🚀 Backend SRI Factura iniciado`);
  console.log(`📡 Puerto: ${info.port}`);
  console.log(`🌍 Ambiente: ${process.env.AMBIENTE || "test"}`);
  console.log(`⏰ ${new Date().toISOString()}`);
  console.log(`========================================`);
});
