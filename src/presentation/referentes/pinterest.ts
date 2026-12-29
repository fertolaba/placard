/** La búsqueda "<nombre> outfit" en Pinterest. Es la dirección de la web: si la app está instalada, el teléfono la abre ahí. */
export function busquedaEnPinterest(nombre: string): string {
  return `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(`${nombre.trim()} outfit`)}`;
}
