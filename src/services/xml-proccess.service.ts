import {
  generateXmlInvoice,
  signXml,
  validateXml,
  authorizeXml,
  ComprobanteType,
  SignXmlRequest,
} from "osodreamer-sri-xml-signer";
import { SRIEnv } from "../constants/enums.const";

export class XmlProccessService {
  async generateXML(invoice: ComprobanteType) {
    console.log("🔍 [XML SERVICE] generateXML llamado con:", JSON.stringify(invoice, null, 2));
    try {
      const result = await generateXmlInvoice(invoice);
      console.log("✅ [XML SERVICE] generateXmlInvoice exitoso");
      return result;
    } catch (error: any) {
      console.error("❌ [XML SERVICE] Error en generateXmlInvoice:", error.message);
      throw error;
    }
  }
  async signXML(cmd: SignXmlRequest) {
    return await signXml(cmd);
  }
  async validateXML(xml: Uint8Array, env:  SRIEnv) {
    return await validateXml({ xml, env });
  }

  async authorizeXML(claveAcceso: string, env: SRIEnv) {
    return await authorizeXml({ claveAcceso, env }); // "test" o "prod"
  }
}
