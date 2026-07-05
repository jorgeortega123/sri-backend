import { SRIEnv } from "./enums.const";

const SRI_ENV = (process.env.AMBIENTE as SRIEnv) || "test";

export const EMISOR = {
  ambiente: SRI_ENV === "prod" ? 2 : 1,
  razonSocial: "CHILUISA SANGOQUIZA ALIXON MAURICIO",
  nombreComercial: "CHILUISA SANGOQUIZA ALIXON MAURICIO",
  ruc: "0504357930001",
  estab: "001",
  ptoEmi: "002",
  dirMatriz: "SIMON RODRIGUEZ SN Y LA FLORIDA",
  dirEstablecimiento: "Sebastián Moreno S/N Francisco García",
};

export { SRI_ENV };
