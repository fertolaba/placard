import type { Garment } from '../../domain/entities/Garment';
import { hayCambios } from '../../domain/services/orientacion';
import type { CompletarDatosDePrendas } from '../../domain/usecases/CompletarDatosDePrendas';
import type { OrientacionDelCalzado } from '../../domain/usecases/OrientacionDelCalzado';
import type { OrigenDelNombre } from '../../domain/usecases/ReconocerCalzado';
import type { OrientarFoto } from '../../domain/usecases/OrientarFoto';
import type { GarmentFormValues } from './garmentDraft';
import { queAnotar, type OrientacionDeLaFoto } from './orientacionDeLaFoto';

export interface FichaAGuardar {
  values: GarmentFormValues;
  archivo: string | null; // el de la foto que se ve, sin los cambios de orientación: la nueva, el recorte o la ya guardada
  foto: OrientacionDeLaFoto;
  refGuardada: string | null; // la de la foto que ya tiene la prenda, si es la que se ve; null si va una nueva o su recorte
  archivoEspejado: boolean; // ese archivo ya está al revés de como se sacó la foto
  origenDelNombre: OrigenDelNombre;
}

interface Herramientas {
  orientarFoto: Pick<OrientarFoto, 'execute'>;
  orientacionDelCalzado: Pick<OrientacionDelCalzado, 'anotarAcomodada' | 'anotarQueNo'>;
  completarDatosDePrendas: Pick<CompletarDatosDePrendas, 'fotoOrientada'>;
}

/**
 * Guarda la prenda con la foto como se ve. Los cambios se aplican acá, una sola vez y siempre desde el archivo sin tocar: si algo falla y
 * se prueba de nuevo, no se suman. `fotoNueva` es el archivo que quedó en la prenda, o null si conserva el que tenía.
 */
export async function guardarConFoto(
  { values, archivo, foto, refGuardada, archivoEspejado }: FichaAGuardar,
  escribir: (values: GarmentFormValues) => Promise<Garment>,
  { orientarFoto, orientacionDelCalzado, completarDatosDePrendas }: Herramientas,
): Promise<{ prenda: Garment; fotoNueva: string | null }> {
  const fotoNueva = archivo !== null && hayCambios(foto.orientacion) ? await orientarFoto.execute(archivo, foto.orientacion) : values.newPhotoUri;
  const prenda = await escribir({ ...values, newPhotoUri: fotoNueva, espejada: archivoEspejado !== foto.orientacion.espejada });
  const nota = queAnotar(foto, prenda.category);
  if (nota === 'no') await orientacionDelCalzado.anotarQueNo(prenda.id);
  if (nota === 'acomodada') await orientacionDelCalzado.anotarAcomodada(prenda);
  if (refGuardada !== null && fotoNueva !== null) await completarDatosDePrendas.fotoOrientada(prenda, refGuardada);
  return { prenda, fotoNueva };
}
