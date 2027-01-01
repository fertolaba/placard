/** Letras, números, punto, guion y guion bajo, como los nombres que arma la app (ver buildPhotoRef): ni otra barra ni un "%2F". */
const ARCHIVO_DE_FOTO = /^[a-z0-9][a-z0-9._-]{0,120}$/i;

/**
 * Si esa ruta es un archivo suelto en la carpeta de esa cuenta. `garments.photo_path` lo escribe la app: alguien podría poner ahí la foto
 * de otra persona, y la clave de servicio firmaría cualquier cosa.
 */
export function esFotoDeLaCuenta(ruta: string, userId: string): boolean {
  const carpeta = `${userId}/`;
  const archivo = ruta.slice(carpeta.length);
  return userId !== '' && ruta.startsWith(carpeta) && ARCHIVO_DE_FOTO.test(archivo) && !archivo.includes('..');
}
