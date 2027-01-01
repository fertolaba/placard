import { marcaDeFoto } from '../../domain/services/fotoEspejada';
import type { PhotoStorage } from '../../domain/services/PhotoStorage';

/** Fotos guardadas en el propio teléfono: la dirección para mostrarlas se calcula al instante desde la referencia. */
export interface LocalPhotoStorage extends PhotoStorage {
  resolve(ref: string): string;
}

/** Extensión del archivo de una dirección (sin parámetros); si no se reconoce, "jpg". */
export function extensionOf(uri: string): string {
  const clean = uri.split('?')[0].split('#')[0];
  const match = /\.([a-zA-Z0-9]{2,5})$/.exec(clean);
  return match ? match[1].toLowerCase() : 'jpg';
}

/** Arma una referencia única como "garments/m1abc-x7k2pq.jpg", o "garments/m1abc-x7k2pq-espejada.jpg". */
export function buildPhotoRef(directory: string, sourceUri: string, espejada = false): string {
  const unica = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${directory}/${unica}${marcaDeFoto(espejada)}.${extensionOf(sourceUri)}`;
}