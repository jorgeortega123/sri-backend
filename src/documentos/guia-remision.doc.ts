/**
 * ══════════════════════════════════════════════════════════════════════════════
 * GUÍA DE REMISIÓN — Tipo 06
 * ══════════════════════════════════════════════════════════════════════════════
 *
 * Documento que sustenta el traslado de mercadería dentro del territorio nacional.
 * Es obligatoria cuando se transportan bienes de un lugar a otro.
 *
 * ESTRUCTURA DIFERENTE a los otros documentos:
 *   - No tiene comprador/proveedor, tiene TRANSPORTISTA y DESTINATARIOS
 *   - No tiene detalles de precio, solo descripción de bultos/mercadería
 *   - Referencia el documento de sustento (factura original)
 *
 * El request para este tipo tiene una estructura DISTINTA a la base.
 * Usar este JSON de ejemplo:
 *
 *   {
 *     "tipo_documento": "guia_remision",
 *     "pago_id": "ACC-PAY-2026-00011",
 *     "empresa": { ...igual que siempre... },
 *     "transportista": {
 *       "nombre": "Juan Transportista",
 *       "identificacion": "0504357930",       // cédula o RUC
 *       "tipo_identificacion": "cedula",       // "cedula" | "ruc" | "pasaporte"
 *       "placa": "AAA-1234"
 *     },
 *     "fecha_inicio_transporte": "2026-03-11", // ISO
 *     "fecha_fin_transporte": "2026-03-12",    // ISO
 *     "direccion_partida": "Av. Principal 123",
 *     "destinatarios": [
 *       {
 *         "nombre": "Juan Pérez",
 *         "identificacion": "1234567890",
 *         "tipo_identificacion": "cedula",
 *         "direccion": "Calle Secundaria 456",
 *         "motivo_traslado": "Venta",
 *         "documento_sustento": {
 *           "tipo": "01",                         // "01"=Factura
 *           "numero": "001-001-000000001",
 *           "fecha_emision": "2026-03-11"
 *         },
 *         "articulos": [
 *           { "codigo": "PROD-001", "nombre": "Producto", "cantidad": 2 }
 *         ]
 *       }
 *     ]
 *   }
 *
 * Generación XML: manual siguiendo esquema SRI versión 1.1.0
 * ══════════════════════════════════════════════════════════════════════════════
 */

import {
  extraerSecuencial, generarClaveAcceso, buildInfoTributariaXML,
  formatFecha, formatFechaStr, esc,
} from "./utils";
import { SRI_ENV } from "../constants/emisor.const";

// ─── Interfaces del request ────────────────────────────────────────────────────

export interface GuiaRemisionRequest {
  pago_id: string;
  empresa: {
    ruc: string;
    razon_social: string;
    nombre_comercial: string;
    establecimiento: string;
    punto_de_emision: string;
    direccion_matriz: string;
    direccion_establecimiento: string;
  };
  transportista: {
    nombre: string;
    identificacion: string;          // cédula o RUC del transportista
    tipo_identificacion: "cedula" | "ruc" | "pasaporte";
    placa: string;
  };
  fecha_inicio_transporte: string;   // ISO "aaaa-mm-dd"
  fecha_fin_transporte: string;      // ISO "aaaa-mm-dd"
  direccion_partida: string;
  destinatarios: Array<{
    nombre: string;
    identificacion: string;
    tipo_identificacion: "cedula" | "ruc" | "pasaporte" | "consumidor_final";
    direccion: string;
    motivo_traslado: string;
    documento_sustento: {
      tipo: string;          // "01"=Factura, "03"=Liquidación, etc.
      numero: string;        // "001-001-000000001"
      fecha_emision: string; // ISO "aaaa-mm-dd"
    };
    articulos: Array<{
      codigo: string;
      nombre: string;
      cantidad: number;
    }>;
  }>;
}

// ─── Helpers de tipo de identificación del transportista ──────────────────────

const TIPO_ID_TRANSPORTISTA: Record<string, string> = {
  cedula: "05",
  ruc: "04",
  pasaporte: "06",
};

const TIPO_ID_DESTINATARIO: Record<string, string> = {
  cedula: "05",
  ruc: "04",
  pasaporte: "06",
  consumidor_final: "07",
};

/** Detecta el tipo de identificación según la longitud del número */
function detectarTipoId(identificacion: string): string {
  const soloDigitos = identificacion.replace(/\D/g, "");
  if (soloDigitos.length === 13) return "ruc";
  if (soloDigitos.length === 10) return "cedula";
  if (soloDigitos.length === 9) return "pasaporte";
  return "cedula"; // fallback
}

// ─── Build del XML ─────────────────────────────────────────────────────────────

export function buildGuiaRemision(body: GuiaRemisionRequest) {
  // Validaciones
  if (!body.empresa?.ruc || body.empresa.ruc.length !== 13) throw new Error("empresa.ruc inválido");
  if (!body.transportista?.identificacion) throw new Error("transportista.identificacion es requerido");
  if (!body.transportista?.placa) throw new Error("transportista.placa es requerida");
  if (!body.fecha_inicio_transporte) throw new Error("fecha_inicio_transporte es requerido");
  if (!body.fecha_fin_transporte) throw new Error("fecha_fin_transporte es requerido");
  if (!body.direccion_partida) throw new Error("direccion_partida es requerida");
  if (!Array.isArray(body.destinatarios) || body.destinatarios.length === 0)
    throw new Error("destinatarios[] no puede estar vacío");

  const emp = body.empresa;
  const secuencial = extraerSecuencial(body.pago_id);
  const ambiente = SRI_ENV === "prod" ? 2 : 1;
  const fechaEmision = new Date(body.fecha_inicio_transporte + "T00:00:00");
  const claveAcceso = generarClaveAcceso({ fecha: fechaEmision, tipoDoc: "06", ruc: emp.ruc, ambiente, estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial });

  const tipoIdTranspDetectado = detectarTipoId(body.transportista.identificacion);
  const tipoIdTransportista = TIPO_ID_TRANSPORTISTA[tipoIdTranspDetectado] || "05";

  // Construir XML guía de remisión (versión SRI 1.1.0)
  const infoTributaria = buildInfoTributariaXML({
    ambiente, razonSocial: emp.razon_social, nombreComercial: emp.nombre_comercial,
    ruc: emp.ruc, claveAcceso, codDoc: "06",
    estab: emp.establecimiento, ptoEmi: emp.punto_de_emision, secuencial, dirMatriz: emp.direccion_matriz,
  });

  const destinatariosXML = body.destinatarios.map((dest) => {
    const tipoIdDestDetectado = detectarTipoId(dest.identificacion);
    const tipoIdDest = TIPO_ID_DESTINATARIO[tipoIdDestDetectado] || "05";
    const articulosXML = dest.articulos.map((art) => `
      <detalle>
        <codigoInterno>${esc(art.codigo)}</codigoInterno>
        <descripcion>${esc(art.nombre)}</descripcion>
        <cantidad>${Number(art.cantidad).toFixed(6)}</cantidad>
      </detalle>`).join("");

    return `
  <destinatario>
    <identificacionDestinatario>${esc(dest.identificacion)}</identificacionDestinatario>
    <razonSocialDestinatario>${esc(dest.nombre)}</razonSocialDestinatario>
    <dirDestinatario>${esc(dest.direccion)}</dirDestinatario>
    <motivoTraslado>${esc(dest.motivo_traslado)}</motivoTraslado>
    <codDocSustento>${esc(dest.documento_sustento.tipo)}</codDocSustento>
    <numDocSustento>${esc(dest.documento_sustento.numero)}</numDocSustento>
    <fechaEmisionDocSustento>${formatFechaStr(dest.documento_sustento.fecha_emision)}</fechaEmisionDocSustento>
    <detalles>${articulosXML}
    </detalles>
  </destinatario>`;
  }).join("");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<guiaRemision id="comprobante" version="1.1.0">
  ${infoTributaria}
  <infoGuiaRemision>
    <dirEstablecimiento>${esc(emp.direccion_establecimiento)}</dirEstablecimiento>
    <dirPartida>${esc(body.direccion_partida)}</dirPartida>
    <razonSocialTransportista>${esc(body.transportista.nombre)}</razonSocialTransportista>
    <tipoIdentificacionTransportista>${tipoIdTransportista}</tipoIdentificacionTransportista>
    <rucTransportista>${esc(body.transportista.identificacion)}</rucTransportista>
    <obligadoContabilidad>NO</obligadoContabilidad>
    <fechaIniTransporte>${formatFechaStr(body.fecha_inicio_transporte)}</fechaIniTransporte>
    <fechaFinTransporte>${formatFechaStr(body.fecha_fin_transporte)}</fechaFinTransporte>
    <placa>${esc(body.transportista.placa)}</placa>
  </infoGuiaRemision>
  <destinatarios>${destinatariosXML}
  </destinatarios>
</guiaRemision>`;

  return {
    xml,
    claveAcceso,
    numeroDocumento: `${emp.establecimiento}-${emp.punto_de_emision}-${secuencial}`,
  };
}
