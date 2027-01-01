/** Va en el nombre del archivo: la foto y el dato no se pueden separar, y no hace falta otra columna. */
const MARCA = '-espejada';

/** Lo que se le suma al nombre del archivo, antes de la extensión. */
export const marcaDeFoto = (espejada: boolean): string => (espejada ? MARCA : '');

/** Si esa foto se guardó al revés de como se sacó. Las guardadas antes de tener la marca cuentan como en su sentido original. */
export const esEspejada = (photoRef: string | null): boolean => photoRef !== null && /-espejada\.[a-z0-9]+$/i.test(photoRef);
