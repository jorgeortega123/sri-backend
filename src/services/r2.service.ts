/**
 * Servicio para manejar operaciones con R2 de Cloudflare
 */

import { R2Bucket } from "@cloudflare/workers-types";

export class R2Service {
  private bucket: R2Bucket;

  constructor(bucket: R2Bucket) {
    this.bucket = bucket;
  }

  /** Obtener archivo desde R2 */
  async obtener(nombre: string): Promise<Buffer> {
    const object = await this.bucket.get(nombre);
    if (!object) {
      throw new Error(`Archivo no encontrado en R2: ${nombre}`);
    }
    const arrayBuffer = await object.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  /** Guardar archivo en R2 */
  async guardar(nombre: string, data: Buffer): Promise<void> {
    await this.bucket.put(nombre, data);
    console.log(`✅ Guardado en R2: ${nombre}`);
  }

  /** Verificar si archivo existe en R2 */
  async existe(nombre: string): Promise<boolean> {
    if (!this.bucket) {
      throw new Error("Bucket R2 no configurado");
    }
    const object = await this.bucket.head(nombre);
    return object !== null;
  }

  /** Listar archivos en R2 */
  async listar(): Promise<string[]> {
    const listed = await this.bucket.list();
    return listed.objects.map((obj) => obj.key);
  }

  /** Eliminar archivo de R2 */
  async eliminar(nombre: string): Promise<void> {
    await this.bucket.delete(nombre);
    console.log(`✅ Eliminado de R2: ${nombre}`);
  }
}
