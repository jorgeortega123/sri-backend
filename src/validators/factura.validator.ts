/**
 * VALIDADOR PARA ENDPOINT /FACTURA
 *
 * Valida y transforma el request de factura recibido desde el sistema de pagos
 * al formato esperado por el SRI
 */

import { IDENTIFICATION_CODE_ENUM, PAYMENT_METHOD_CODE_ENUM } from "../constants/enums.const";
import { normalizePaymentMethod, isCreditoAPlazo } from "../constants/payment-mapper.const";

/**
 * Empresa (emisor) del request de factura
 */
export interface FacturaEmpresa {
  ruc: string;
  razon_social: string;
  nombre_comercial: string;
  establecimiento: string;
  punto_de_emision: string;
  direccion_matriz: string;
  direccion_establecimiento: string;
}

/**
 * Cliente del request de factura
 */
export interface FacturaCliente {
  codigo: string;
  nombre: string;
  ruc: string;
  email: string;
  telefono: string;
  direccion: string;
  numero: string;
}

/**
 * Artículo de la factura
 */
export interface FacturaArticulo {
  codigo: string;
  nombre: string;
  cantidad: number;
  precio?: number;
  precio_unitario?: number;  // Campo alternativo
  total: number;
}

/**
 * Impuesto del request
 */
export interface FacturaImpuesto {
  descripcion: string;
  cuenta: string;
  tasa: number;  // Porcentaje de IVA (ej: 15)
  monto: number;
}

/**
 * Descuento del request
 */
export interface FacturaDescuento {
  tipo: string;
  descripcion: string;
  monto: number;
}

/**
 * Factura individual del request
 */
export interface FacturaItem {
  factura_id: string;
  fecha_factura: string;
  monto_factura: number;
  monto_pagado: number;
  subtotal: number;
  total_impuestos: number;
  descuento: number;
  total: number;
  articulos: FacturaArticulo[];
  impuestos?: FacturaImpuesto[];  // Opcional
  descuentos?: FacturaDescuento[];  // Opcional
}

/**
 * Request body para el endpoint /factura
 */
export interface FacturaRequest {
  pago_id: string;
  fecha: string;
  forma_pago: string;
  monto_pagado: number;
  moneda: string;
  empresa: FacturaEmpresa;
  cliente: FacturaCliente;
  facturas: FacturaItem[];
}

/**
 * Request validado y transformado para procesamiento
 */
export interface ValidatedFacturaRequest {
  secuencial: string;
  formaPagoEnum: PAYMENT_METHOD_CODE_ENUM;
  pagoPlazo: number;
  pagoUnidadTiempo: string;
  pagoTotal?: number;  // Si no viene, se usa el importeTotal calculado de la factura
  tasaIva: number;  // Tasa de IVA a aplicar (ej: 15 para 15%)
  descuentosGlobales?: Array<{
    tipo: string;
    descripcion: string;
    monto: number;
  }>;
  emisor: {
    ruc: string;
    razonSocial: string;
    nombreComercial: string;
    estab: string;
    ptoEmi: string;
    dirMatriz: string;
    dirEstablecimiento: string;
  };
  comprador: {
    identificacion: string;
    tipoIdentificacion: IDENTIFICATION_CODE_ENUM;
    razonSocial: string;
    direccion: string;
    telefono?: string;
    email?: string;
  };
  detalles: Array<{
    codigo: string;
    descripcion: string;
    cantidad: number;
    precioUnitario: number;
    descuento?: number;
  }>;
}

/**
 * Valida y transforma el request de factura
 */
export function validateFacturaRequest(body: any): ValidatedFacturaRequest {
  if (!body || typeof body !== "object") {
    throw new Error("El cuerpo de la petición es inválido");
  }

  // Validar campos principales
  if (!body.pago_id || typeof body.pago_id !== "string") {
    throw new Error("El campo 'pago_id' es requerido");
  }

  if (!body.fecha || typeof body.fecha !== "string") {
    throw new Error("El campo 'fecha' es requerido");
  }

  if (!body.forma_pago || typeof body.forma_pago !== "string") {
    throw new Error("El campo 'forma_pago' es requerido");
  }

  // Validar forma de pago
  let formaPagoEnum: PAYMENT_METHOD_CODE_ENUM;
  try {
    formaPagoEnum = normalizePaymentMethod(body.forma_pago);
  } catch (error: any) {
    throw new Error(error.message);
  }

  // "Credito" (venta financiada a plazo) requiere plazo y unidad_tiempo.
  // Es distinto de "Tarjeta de credito", que no lleva plazo.
  let pagoPlazo = 0;
  let pagoUnidadTiempo = "dias";
  let pagoTotal: number | undefined;

  if (isCreditoAPlazo(body.forma_pago)) {
    const plazoNumerico = typeof body.plazo === "string" ? Number(body.plazo) : body.plazo;
    if (typeof plazoNumerico !== "number" || Number.isNaN(plazoNumerico) || plazoNumerico <= 0) {
      throw new Error("El campo 'plazo' es requerido y debe ser un número mayor a 0 cuando forma_pago es 'Credito'");
    }
    const unidadTiempoNormalizada = typeof body.unidadTiempo === "string" ? body.unidadTiempo.trim().toLowerCase() : "";
    if (unidadTiempoNormalizada !== "dias" && unidadTiempoNormalizada !== "meses") {
      throw new Error("El campo 'unidadTiempo' es requerido y debe ser 'dias' o 'meses' cuando forma_pago es 'Credito'");
    }
    pagoPlazo = plazoNumerico;
    pagoUnidadTiempo = unidadTiempoNormalizada;
    if (body.total !== undefined) {
      const totalNumerico = typeof body.total === "string" ? Number(body.total) : body.total;
      if (typeof totalNumerico !== "number" || Number.isNaN(totalNumerico) || totalNumerico <= 0) {
        throw new Error("El campo 'total' debe ser un número mayor a 0");
      }
      pagoTotal = totalNumerico;
    }
  }

  if (!body.monto_pagado || typeof body.monto_pagado !== "number" || body.monto_pagado <= 0) {
    throw new Error("El campo 'monto_pagado' debe ser un número mayor a 0");
  }

  // Validar moneda
  if (!body.moneda || typeof body.moneda !== "string") {
    throw new Error("El campo 'moneda' es requerido");
  }
  const monedaNormalizada = body.moneda.toUpperCase();
  if (monedaNormalizada !== "USD" && monedaNormalizada !== "DOLAR") {
    throw new Error("La moneda debe ser USD o DOLAR");
  }

  // Validar empresa (emisor)
  if (!body.empresa || typeof body.empresa !== "object") {
    throw new Error("El campo 'empresa' es requerido");
  }

  const empresa = body.empresa;

  // Validar campos de la empresa
  if (!empresa.ruc || typeof empresa.ruc !== "string") {
    throw new Error("El campo 'empresa.ruc' es requerido");
  }
  if (empresa.ruc.length !== 13) {
    throw new Error("El campo 'empresa.ruc' debe tener 13 dígitos");
  }

  if (!empresa.razon_social || typeof empresa.razon_social !== "string") {
    throw new Error("El campo 'empresa.razon_social' es requerido");
  }

  if (!empresa.nombre_comercial || typeof empresa.nombre_comercial !== "string") {
    throw new Error("El campo 'empresa.nombre_comercial' es requerido");
  }

  if (!empresa.establecimiento || typeof empresa.establecimiento !== "string") {
    throw new Error("El campo 'empresa.establecimiento' es requerido");
  }
  if (empresa.establecimiento.length !== 3) {
    throw new Error("El campo 'empresa.establecimiento' debe tener 3 dígitos");
  }

  if (!empresa.punto_de_emision || typeof empresa.punto_de_emision !== "string") {
    throw new Error("El campo 'empresa.punto_de_emision' es requerido");
  }
  if (empresa.punto_de_emision.length !== 3) {
    throw new Error("El campo 'empresa.punto_de_emision' debe tener 3 dígitos");
  }

  if (!empresa.direccion_matriz || typeof empresa.direccion_matriz !== "string") {
    throw new Error("El campo 'empresa.direccion_matriz' es requerido");
  }

  if (!empresa.direccion_establecimiento || typeof empresa.direccion_establecimiento !== "string") {
    throw new Error("El campo 'empresa.direccion_establecimiento' es requerido");
  }

  // Validar cliente
  if (!body.cliente || typeof body.cliente !== "object") {
    throw new Error("El campo 'cliente' es requerido");
  }

  const cliente = body.cliente;
  if (!cliente.nombre || typeof cliente.nombre !== "string") {
    throw new Error("El campo 'cliente.nombre' es requerido");
  }

  // Obtener RUC del cliente y limpiar caracteres no numéricos
  let ruc = cliente.ruc?.trim().replace(/\D/g, "") || "";
  const esConsumidorFinal = !ruc || ruc === "";

  if (esConsumidorFinal) {
    // RUC para consumidor final según SRI
    ruc = "9999999999999";
  }

  // Validar dirección
  const direccion = cliente.direccion?.trim() || "S/D";

  // Validar y normalizar teléfono
  let telefono: string | undefined;
  if (cliente.telefono && typeof cliente.telefono === "string" && cliente.telefono.trim()) {
    telefono = cliente.telefono.trim();
  } else if (cliente.numero && typeof cliente.numero === "string" && cliente.numero.trim()) {
    telefono = cliente.numero.trim();
  }

  // Validar email
  let email: string | undefined;
  if (cliente.email && typeof cliente.email === "string" && cliente.email.trim()) {
    email = cliente.email.trim();
  }

  // Validar facturas - solo se permite una factura por request
  if (!Array.isArray(body.facturas) || body.facturas.length === 0) {
    throw new Error("El campo 'facturas' debe ser un array con al menos un elemento");
  }
  if (body.facturas.length > 1) {
    throw new Error("Solo se permite una factura por request. Enviado: " + body.facturas.length);
  }

  // Agrupar todos los artículos de todas las facturas
  const todosArticulos: Array<{
    codigo: string;
    descripcion: string;
    cantidad: number;
    precioUnitario: number;
    descuento?: number;
  }> = [];

  let totalArticulos = 0;
  for (let f = 0; f < body.facturas.length; f++) {
    const factura = body.facturas[f];

    if (!factura.articulos || !Array.isArray(factura.articulos)) {
      throw new Error(`La factura ${f + 1} no tiene artículos`);
    }

    for (let i = 0; i < factura.articulos.length; i++) {
      const art = factura.articulos[i];

      if (!art.codigo || typeof art.codigo !== "string") {
        throw new Error(`El artículo ${i + 1} de la factura ${f + 1} no tiene código`);
      }

      if (!art.nombre || typeof art.nombre !== "string") {
        throw new Error(`El artículo ${i + 1} de la factura ${f + 1} no tiene nombre`);
      }

      if (typeof art.cantidad !== "number" || art.cantidad <= 0) {
        throw new Error(
          `La cantidad del artículo ${i + 1} de la factura ${f + 1} debe ser mayor a 0`
        );
      }

      // Aceptar precio o precio_unitario
      const precio = art.precio ?? art.precio_unitario;
      if (typeof precio !== "number" || precio < 0) {
        throw new Error(
          `El precio del artículo ${i + 1} de la factura ${f + 1} debe ser un número válido`
        );
      }

      // Para múltiples artículos con el mismo código, se pueden agrupar o listar separados
      // Aquí los mantenemos separados
      todosArticulos.push({
        codigo: art.codigo.trim(),
        descripcion: art.nombre.trim(),
        cantidad: art.cantidad,
        precioUnitario: precio,
        descuento: 0, // Se puede agregar lógica de descuento si viene en el request
      });

      totalArticulos++;
    }
  }

  if (totalArticulos === 0) {
    throw new Error("Debe haber al menos un artículo en las facturas");
  }

  // Determinar tipo de identificación según número de dígitos
  // - 13 dígitos → RUC (04)
  // - 10 dígitos → Cédula (05)
  // - Vacío/9999999999999 → Consumidor Final (07)
  // - Otro → Pasaporte (06)
  let tipoIdentificacion: IDENTIFICATION_CODE_ENUM;
  let razonSocial: string;

  if (ruc === "9999999999999") {
    // Consumidor final - SRI exige razón social exacta
    tipoIdentificacion = IDENTIFICATION_CODE_ENUM.CONSUMIDOR_FINAL;
    razonSocial = "CONSUMIDOR FINAL";
  } else if (ruc.length === 13) {
    // RUC de empresa o persona natural
    tipoIdentificacion = IDENTIFICATION_CODE_ENUM.RUC;
    razonSocial = cliente.nombre.trim();
  } else if (ruc.length === 10) {
    // Cédula de identidad
    tipoIdentificacion = IDENTIFICATION_CODE_ENUM.CEDULA;
    razonSocial = cliente.nombre.trim();
  } else {
    // Pasaporte o documento de extranjería
    tipoIdentificacion = IDENTIFICATION_CODE_ENUM.PASAPORTE;
    razonSocial = cliente.nombre.trim();
  }

  // Generar secuencial a partir del pago_id
  // Extraer número del pago_id (ej: "ACC-PAY-2026-00011" -> "00011")
  // Se suma 5000 para evitar colisiones con secuenciales ya usados en el SRI
  const pagoIdMatch = body.pago_id.match(/(\d+)$/);
  if (!pagoIdMatch) {
    throw new Error("El pago_id debe terminar con un número para usar como secuencial");
  }

  // Extraer número, sumar 5000 y formatear a 9 dígitos
  const secuencialBase = parseInt(pagoIdMatch[1], 10);
  const secuencialConOffset = secuencialBase + 5000;
  const secuencial = secuencialConOffset.toString().padStart(9, "0").slice(-9);

  // Procesar impuestos y descuentos de la factura
  const factura = body.facturas[0]; // Solo hay una factura por validación

  // Extraer tasa de IVA de los impuestos (por defecto 15%)
  let tasaIva = 15; // Por defecto 15%
  if (factura.impuestos && Array.isArray(factura.impuestos) && factura.impuestos.length > 0) {
    // Usar la tasa del primer impuesto (generalmente es IVA)
    tasaIva = factura.impuestos[0].tasa || 15;
  }

  // Extraer descuentos globales
  let descuentosGlobales: Array<{ tipo: string; descripcion: string; monto: number }> | undefined;
  if (factura.descuentos && Array.isArray(factura.descuentos) && factura.descuentos.length > 0) {
    descuentosGlobales = factura.descuentos.map((d: any) => ({
      tipo: d.tipo || "Descuento adicional",
      descripcion: d.descripcion || d.tipo || "Descuento",
      monto: d.monto || 0,
    }));
  }

  return {
    secuencial,
    formaPagoEnum: formaPagoEnum,
    pagoPlazo,
    pagoUnidadTiempo,
    pagoTotal,
    tasaIva,
    descuentosGlobales,
    emisor: {
      ruc: empresa.ruc.trim(),
      razonSocial: empresa.razon_social.trim(),
      nombreComercial: empresa.nombre_comercial.trim(),
      estab: empresa.establecimiento.trim(),
      ptoEmi: empresa.punto_de_emision.trim(),
      dirMatriz: empresa.direccion_matriz.trim(),
      dirEstablecimiento: empresa.direccion_establecimiento.trim(),
    },
    comprador: {
      identificacion: ruc,
      tipoIdentificacion,
      razonSocial,
      direccion,
      telefono,
      email,
    },
    detalles: todosArticulos,
  };
}
