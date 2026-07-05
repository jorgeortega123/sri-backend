/**
 * Servicio para guardar XML autorizados en el sistema de archivos local.
 *
 * Pensado para el runtime de Node.js, donde se monta el volumen `./xml` en
 * `/app/xml` (ver docker-compose.yml). La estructura usada es:
 *
 *   xml/<carpeta>/<claveAcceso>.xml
 *
 * Ejemplo:
 *   xml/facturas/2106202401011000123450010010000000001234567891.xml
 *   xml/guia_remision/2106202401061000123450010010000000001234567891.xml
 *
 * En Cloudflare Workers no existe filesystem escribible: las operaciones se
 * realizan con `import("fs")` dinámico y se captura el error para degradar
 * suavemente (solo emite un warning), igual que el guardado en R2.
 */

type FsModule = typeof import("fs");
type PathModule = typeof import("path");

/**
 * Guarda un comprobante XML en disco como `xml/<carpeta>/<claveAcceso>.xml`.
 * Crea la carpeta si no existe. No lanza: en caso de error retorna `null`
 * y emite un warning, para no bloquear el flujo de facturación.
 *
 * @returns La ruta absoluta del archivo guardado, o `null` si falló.
 */
export async function guardarXmlLocal(
  carpeta: string,
  claveAcceso: string,
  data: string | Buffer,
): Promise<string | null> {
  try {
    const fs: FsModule = await import("fs");
    const path: PathModule = await import("path");

    const baseDir = path.resolve(process.cwd(), "xml");
    const dir = path.join(baseDir, carpeta);
    await fs.promises.mkdir(dir, { recursive: true });

    const filePath = path.join(dir, `${claveAcceso}.xml`);
    await fs.promises.writeFile(filePath, data);

    console.log(`✅ [LOCAL] XML guardado en disco: ${filePath}`);
    return filePath;
  } catch (e: any) {
    console.warn(`⚠️ [LOCAL] No se pudo guardar XML en disco: ${e.message}`);
    return null;
  }
}

/**
 * Verifica si un XML ya existe en disco.
 * Útil para evitar reescribir o para futuras rutas de descarga local.
 */
export async function existeXmlLocal(
  carpeta: string,
  claveAcceso: string,
): Promise<boolean> {
  try {
    const fs: FsModule = await import("fs");
    const path: PathModule = await import("path");
    const filePath = path.join(path.resolve(process.cwd(), "xml"), carpeta, `${claveAcceso}.xml`);
    await fs.promises.access(filePath);
    return true;
  } catch {
    return false;
  }
}
