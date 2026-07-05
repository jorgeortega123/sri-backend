import { IDENTIFICATION_CODE_ENUM, PAYMENT_METHOD_CODE_ENUM } from "../constants/enums.const";

export interface DetalleRequest {
  codigo: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento?: number;
}

export interface CompradorRequest {
  identificacion: string;
  razonSocial: string;
  direccion?: string;
  telefono?: string;
  email?: string;
}

export interface GenerateRequest {
  comprador: CompradorRequest;
  detalles: DetalleRequest[];
  secuencial: string;
  formaPago: "01" | "15" | "16" | "17" | "18" | "19" | "20" | "21";
}

export interface ValidatedRequest extends GenerateRequest {
  comprador: CompradorRequest & {
    tipoIdentificacion: IDENTIFICATION_CODE_ENUM;
  };
  formaPagoEnum: PAYMENT_METHOD_CODE_ENUM;
}
