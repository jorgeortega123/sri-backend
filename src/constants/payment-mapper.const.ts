/**
 * MAPEO DE FORMAS DE PAGO PARA SRI
 *
 * Documentación SRI: Formas de pago válidas para facturación electrónica
 *
 * | Código | Descripción                        | Ejemplos de uso                          |
 * |--------|------------------------------------|------------------------------------------|
 * | 01     | Sin utilización del sistema financiero | Efectivo, cheque, giros postales, etc. |
 * | 15     | Compensación de deudas             | Compensación con anticipos, cuentas por pagar |
 * | 16     | Tarjeta de débito                  | Pagos con tarjeta de débito             |
 * | 17     | Dinero electrónico                 | Transferencias electrónicas, Apps bancarias |
 * | 18     | Tarjeta prepago                    | Tarjetas prepago                       |
 * | 19     | Tarjeta de crédito                 | Pagos con tarjeta de crédito           |
 * | 20     | Otros con sistema financiero       | Otros medios electrónicos no especificados |
 * | 21     | Endoso de títulos                  | Cheques endosados                      |
 *
 * FUENTE: Tabla 12 del Anexo 1 - Especificaciones Técnicas del SRI
 */

import { PAYMENT_METHOD_CODE_ENUM } from "./enums.const";

/**
 * Mapeo de nombres comunes de formas de pago a códigos SRI
 * Key-insensitive para facilitar la integración
 */
export const PAYMENT_METHOD_MAPPER: Record<string, PAYMENT_METHOD_CODE_ENUM> = {
  // Sin utilización del sistema financiero (Efectivo)
  efectivo: PAYMENT_METHOD_CODE_ENUM.SIN_UTILIZACION_DEL_SISTEMA_FINANCIERO,
  cash: PAYMENT_METHOD_CODE_ENUM.SIN_UTILIZACION_DEL_SISTEMA_FINANCIERO,
  cheque: PAYMENT_METHOD_CODE_ENUM.SIN_UTILIZACION_DEL_SISTEMA_FINANCIERO,
  giro: PAYMENT_METHOD_CODE_ENUM.SIN_UTILIZACION_DEL_SISTEMA_FINANCIERO,

  // Tarjeta de crédito (pago con tarjeta, sin plazo)
  "tarjeta de credito": PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_CREDITO,
  "tarjeta crédito": PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_CREDITO,
  "credit card": PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_CREDITO,

  // Crédito (venta a plazo financiada, distinto de tarjeta de crédito) → Otros con sistema financiero
  credito: PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO,
  crédito: PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO,
  credit: PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO,

  // Tarjeta de débito
  "tarjeta de debito": PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_DEBITO,
  "tarjeta débito": PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_DEBITO,
  debito: PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_DEBITO,
  debit: PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_DEBITO,
  "debit card": PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_DEBITO,

  // Dinero electrónico
  "dinero electronico": PAYMENT_METHOD_CODE_ENUM.DINERO_ELECTRONICO,
  "dinero electrónico": PAYMENT_METHOD_CODE_ENUM.DINERO_ELECTRONICO,
  deposito: PAYMENT_METHOD_CODE_ENUM.DINERO_ELECTRONICO,
  deposit: PAYMENT_METHOD_CODE_ENUM.DINERO_ELECTRONICO,

  // Otros con sistema financiero (transferencias bancarias)
  transferencia: PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO,
  transfer: PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO,
  "wire transfer": PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO,
  "ach transfer": PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO,

  // Tarjeta prepago
  "tarjeta prepago": PAYMENT_METHOD_CODE_ENUM.TARJETA_PREPAGO,
  "tarjeta pre-pago": PAYMENT_METHOD_CODE_ENUM.TARJETA_PREPAGO,
  "prepaid card": PAYMENT_METHOD_CODE_ENUM.TARJETA_PREPAGO,

  // Compensación de deudas
  compensacion: PAYMENT_METHOD_CODE_ENUM.COMPENSACION_DE_DEUDAS,
  compensación: PAYMENT_METHOD_CODE_ENUM.COMPENSACION_DE_DEUDAS,
  compensation: PAYMENT_METHOD_CODE_ENUM.COMPENSACION_DE_DEUDAS,

  // Otros con sistema financiero
  otros: PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO,
  other: PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO,

  // Endoso de títulos
  endoso: PAYMENT_METHOD_CODE_ENUM.ENDOSO_DE_TITULOS,
  endorsement: PAYMENT_METHOD_CODE_ENUM.ENDOSO_DE_TITULOS,
};

/**
 * Normaliza el texto de forma de pago y retorna el código SRI correspondiente
 * @param paymentMethod - Texto de forma de pago (ej: "Efectivo", "Tarjeta de crédito")
 * @returns Código de forma de pago del SRI
 * @throws Error si la forma de pago no es reconocida
 */
export function normalizePaymentMethod(paymentMethod?: string): PAYMENT_METHOD_CODE_ENUM {
  if (!paymentMethod || typeof paymentMethod !== "string") {
    return PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO;
  }

  const normalized = paymentMethod.trim().toLowerCase();

  if (!PAYMENT_METHOD_MAPPER[normalized]) {
    return PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO;
  }

  return PAYMENT_METHOD_MAPPER[normalized];
}

/**
 * Retorna el código SRI directamente para una forma de pago
 * @param paymentMethod - Nombre de la forma de pago
 * @returns Código numérico de 2 dígitos (ej: "01", "19", "20")
 */
export function getPaymentMethodCode(paymentMethod: string): string {
  const enumValue = normalizePaymentMethod(paymentMethod);

  // Mapeo inverso para obtener el código
  const codeMap: Record<PAYMENT_METHOD_CODE_ENUM, string> = {
    [PAYMENT_METHOD_CODE_ENUM.SIN_UTILIZACION_DEL_SISTEMA_FINANCIERO]: "01",
    [PAYMENT_METHOD_CODE_ENUM.COMPENSACION_DE_DEUDAS]: "15",
    [PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_DEBITO]: "16",
    [PAYMENT_METHOD_CODE_ENUM.DINERO_ELECTRONICO]: "17",
    [PAYMENT_METHOD_CODE_ENUM.TARJETA_PREPAGO]: "18",
    [PAYMENT_METHOD_CODE_ENUM.TARJETA_DE_CREDITO]: "19",
    [PAYMENT_METHOD_CODE_ENUM.OTROS_CON_SISTEMA_FINANCIERO]: "20",
    [PAYMENT_METHOD_CODE_ENUM.ENDOSO_DE_TITULOS]: "21",
  };

  return codeMap[enumValue];
}

/**
 * Indica si la forma de pago recibida es "Crédito" (venta financiada a plazo),
 * distinta de "Tarjeta de crédito". Solo en este caso el comprobante debe
 * incluir plazo y unidadTiempo en el bloque <pago>.
 * @param paymentMethod - Texto de forma de pago (ej: "Credito", "Tarjeta de credito")
 */
export function isCreditoAPlazo(paymentMethod?: string): boolean {
  if (!paymentMethod || typeof paymentMethod !== "string") return false;
  const normalized = paymentMethod.trim().toLowerCase();
  return normalized === "credito" || normalized === "crédito" || normalized === "credit";
}
