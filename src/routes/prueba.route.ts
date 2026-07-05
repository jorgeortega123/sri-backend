import { Hono } from "hono";

const pruebaRoute = new Hono();

// Helper para logs con timestamp
const log = (message: string, data?: any) => {
  const timestamp = new Date().toISOString();
  if (data !== undefined) {
    console.log(`[${timestamp}] [PRUEBA] ${message}`, data);
  } else {
    console.log(`[${timestamp}] [PRUEBA] ${message}`);
  }
};

const logError = (message: string, error: any) => {
  const timestamp = new Date().toISOString();
  console.error(`[${timestamp}] [PRUEBA ERROR] ${message}`, error.message || error);
};

// Endpoint POST /prueba - Imprime todos los datos recibidos
pruebaRoute.post("/", async (c) => {
  log("Datos recibidos");

  try {
    // Obtener el body del request
    const body = await c.req.json();

    // Imprimir todos los datos recibidos
    log("Body:", body);

    // Imprimir headers
    log("Headers:", c.req.header());

    return c.json({
      success: true,
      message: "Datos recibidos e impresos en consola",
      data: body,
    });
  } catch (error: any) {
    logError("Error procesando request", error);
    return c.json({
      success: false,
      error: error.message,
    }, 500);
  }
});

export { pruebaRoute };
