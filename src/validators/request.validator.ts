import { IDENTIFICATION_CODE_ENUM } from "../constants/enums.const";
import { FORMAS_PAGO } from "../constants/payment.const";
import { ValidatedRequest } from "../interfaces/request.interface";

export function validateRequest(body: any): ValidatedRequest {
  if (!body || typeof body !== "object") {
    throw new Error("El cuerpo de la petición es inválido");
  }

  // Comprador
  if (!body.comprador || typeof body.comprador !== "object") {
    throw new Error("El campo 'comprador' es requerido");
  }
  if (!body.comprador.identificacion || typeof body.comprador.identificacion !== "string") {
    throw new Error("El campo 'comprador.identificacion' es requerido");
  }
  if (!body.comprador.razonSocial || typeof body.comprador.razonSocial !== "string") {
    throw new Error("El campo 'comprador.razonSocial' es requerido");
  }

  // Secuencial
  if (!body.secuencial || typeof body.secuencial !== "string") {
    throw new Error("El campo 'secuencial' es requerido");
  }
  if (!/^\d{9}$/.test(body.secuencial)) {
    throw new Error("El 'secuencial' debe tener exactamente 9 dígitos");
  }

  // Forma de pago
  if (!body.formaPago || typeof body.formaPago !== "string") {
    throw new Error("El campo 'formaPago' es requerido");
  }
  if (!FORMAS_PAGO[body.formaPago]) {
    throw new Error(
      "Forma de pago inválida. Valores: 01 (Efectivo), 15 (Compensación), 16 (Débito), 17 (Dinero electrónico), 18 (Prepago), 19 (Crédito), 20 (Otros), 21 (Endoso)"
    );
  }

  // Detalles
  if (!Array.isArray(body.detalles) || body.detalles.length === 0) {
    throw new Error("El campo 'detalles' debe ser un array con al menos un elemento");
  }
  for (let i = 0; i < body.detalles.length; i++) {
    const d = body.detalles[i];
    if (!d.codigo) throw new Error(`detalle[${i}].codigo es requerido`);
    if (!d.descripcion) throw new Error(`detalle[${i}].descripcion es requerido`);
    if (typeof d.cantidad !== "number" || d.cantidad <= 0) {
      throw new Error(`detalle[${i}].cantidad debe ser un número mayor a 0`);
    }
    if (typeof d.precioUnitario !== "number" || d.precioUnitario < 0) {
      throw new Error(`detalle[${i}].precioUnitario debe ser un número válido`);
    }
  }

  // Detectar tipo de identificación
  const identificacion = body.comprador.identificacion.replace(/\D/g, "");
  let tipoIdentificacion: IDENTIFICATION_CODE_ENUM;

  if (identificacion.length === 13) {
    tipoIdentificacion = IDENTIFICATION_CODE_ENUM.RUC;
  } else if (identificacion.length === 10) {
    tipoIdentificacion = IDENTIFICATION_CODE_ENUM.CEDULA;
  } else {
    tipoIdentificacion = IDENTIFICATION_CODE_ENUM.PASAPORTE;
  }

  return {
    ...body,
    comprador: {
      ...body.comprador,
      identificacion,
      tipoIdentificacion,
    },
    formaPagoEnum: FORMAS_PAGO[body.formaPago],
  };
}
