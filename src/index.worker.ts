/**
 * Entry point para Cloudflare Workers
 * Versión compatible con runtime de Cloudflare Workers
 */

import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { generateRoute } from "./routes/generate.route";
import { pruebaRoute } from "./routes/prueba.route";
import { facturaRoute } from "./routes/factura.route";
import { generarRoute } from "./routes/generar.route";

// Tipos para las bindings de Cloudflare
type Env = {
  SIGNATURAPWD: string;
  P12_CERTIFICATE: string;
  AMBIENTE: string;
  R2: R2Bucket;
};

type Variables = {
  r2: R2Bucket;
};

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

// Middleware CORS para permitir peticiones desde cualquier origen
app.use("*", cors());

// Middleware de logging
app.use("*", logger());

// Middleware para agregar contexto de R2 a las requests
app.use("*", async (c, next) => {
  // Agregar R2 al contexto para que las rutas puedan usarlo
  c.set("r2", c.env.R2);
  await next();
});

// Rutas de la API
app.route("/generate", generateRoute);
app.route("/prueba", pruebaRoute);
app.route("/factura", facturaRoute);
app.route("/generar", generarRoute);

// Ruta de health check
app.get("/health", (c) => {
  return c.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    environment: c.env.AMBIENTE || "test",
  });
});

// Ruta raíz
app.get("/", (c) => {
  return c.json({
    name: "Backend SRI Factura",
    version: "1.0.0",
    status: "running",
    endpoints: {
      generar: "POST /generar  (factura | liquidacion | nota_credito | nota_debito | guia_remision | retencion)",
      factura: "POST /factura",
      generate: "POST /generate",
      prueba: "GET /prueba",
      health: "GET /health",
    },
  });
});

// Exportar para Cloudflare Workers
export default app;
