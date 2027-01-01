import type { GarmentCategory } from '../../domain/entities/Garment';
import { esLaMisma, espejar, girar, hayQueDarVuelta, SIN_CAMBIOS, type Orientacion, type Punta } from '../../domain/services/orientacion';

export const AVISO_DE_VUELTA = 'La dimos vuelta para que coincida con las demás';

/** Cómo quiere ver la foto la persona, o cómo la acomodó la app. El archivo no se toca hasta guardar. */
export interface OrientacionDeLaFoto {
  orientacion: Orientacion; // respecto del archivo del que parte la edición
  seDioVueltaSola: boolean; // la espejó la app y todavía se puede deshacer: está el aviso
  laMovio: boolean; // la persona tocó Espejar, Girar o Deshacer en esta foto: la app ya no la da vuelta
  seMiro: boolean; // la IA buscó hacia dónde apunta el calzado
  dijoQueNo: boolean; // deshizo: no se vuelve a espejar nunca, tampoco otra foto
}

export const COMO_ESTABA: OrientacionDeLaFoto = {
  orientacion: SIN_CAMBIOS,
  seDioVueltaSola: false,
  laMovio: false,
  seMiro: false,
  dijoQueNo: false,
};

/** Se eligió otra foto, o esta se guardó con los cambios puestos. El "no" de la persona sigue valiendo. */
export const empezarDeNuevo = ({ dijoQueNo }: OrientacionDeLaFoto): OrientacionDeLaFoto => ({ ...COMO_ESTABA, dijoQueNo });

/** La IA miró un calzado. `yaDecidida` = de antes: la persona había dicho que no, o esa misma foto ya estaba acomodada. */
export function acomodarSola(foto: OrientacionDeLaFoto, punta: Punta | null, yaDecidida: boolean): OrientacionDeLaFoto {
  const mirada = { ...foto, seMiro: true };
  if (!hayQueDarVuelta(punta) || foto.seDioVueltaSola || foto.laMovio || foto.dijoQueNo || yaDecidida) return mirada;
  return { ...mirada, orientacion: espejar(foto.orientacion), seDioVueltaSola: true };
}

/** Sin el aviso no hace nada: el segundo de dos toques seguidos no la vuelve a dar vuelta. */
export function deshacerVuelta(foto: OrientacionDeLaFoto): OrientacionDeLaFoto {
  if (!foto.seDioVueltaSola) return foto;
  return { ...foto, orientacion: espejar(foto.orientacion), seDioVueltaSola: false, laMovio: true, dijoQueNo: true };
}

/** Con el aviso a la vista es lo mismo que "Deshacer". */
export const espejarAMano = (foto: OrientacionDeLaFoto): OrientacionDeLaFoto =>
  foto.seDioVueltaSola ? deshacerVuelta(foto) : { ...foto, orientacion: espejar(foto.orientacion), laMovio: true };

export const girarAMano = (foto: OrientacionDeLaFoto): OrientacionDeLaFoto => ({
  ...foto,
  orientacion: girar(foto.orientacion),
  seDioVueltaSola: false,
  laMovio: true,
});

/** Una foto como está en la pantalla. */
export interface FotoALaVista {
  uri: string;
  orientacion: Orientacion;
}

/** La foto de una prenda guardada con la ficha abierta. */
export interface FotoGuardada {
  archivo: string; // de acá parten las próximas ediciones
  /** Se ve igual que `archivo`, pero puede ser el de antes con los cambios puestos: cambiarlo al guardar haría parpadear la pantalla. */
  aLaVista: FotoALaVista;
}

/** La foto como está en su archivo. */
export const talCual = (uri: string): FotoGuardada => ({ archivo: uri, aLaVista: { uri, orientacion: SIN_CAMBIOS } });

/** Una foto que ya se ve con `primero`, vista además con `despues`. */
function sumar(primero: Orientacion, despues: Orientacion): Orientacion {
  let suma = despues.espejada ? espejar(primero) : primero;
  for (let i = 0; i < despues.giros; i++) suma = girar(suma);
  return suma;
}

/** La foto para mostrar: la `nueva` (o su recorte), o la que ya tiene la prenda, con los cambios sin guardar. */
export function fotoParaMostrar(nueva: string | null, guardada: FotoGuardada | null, orientacion: Orientacion): FotoALaVista | null {
  if (nueva !== null) return { uri: nueva, orientacion };
  return guardada && { uri: guardada.aLaVista.uri, orientacion: sumar(guardada.aLaVista.orientacion, orientacion) };
}

/**
 * Qué se anota al guardar la prenda: que no se espeje nunca, o que esta foto ya está como va. null = de esta foto no se sabe nada, y
 * "Acomodar mi calzado" la va a ofrecer.
 */
export function queAnotar({ dijoQueNo, seMiro, laMovio }: OrientacionDeLaFoto, category: GarmentCategory): 'no' | 'acomodada' | null {
  if (dijoQueNo) return 'no';
  return category === 'calzado' && (seMiro || laMovio) ? 'acomodada' : null;
}

/** Lo que dice VoiceOver cuando cambia. Es distinto en cada paso: con el mismo texto dos veces, la segunda no se lee. */
export function fotoEnVoz({ orientacion, seDioVueltaSola, laMovio }: OrientacionDeLaFoto): string | null {
  if (seDioVueltaSola) return `${AVISO_DE_VUELTA}. Podés tocar Deshacer.`;
  if (!laMovio) return null;
  if (esLaMisma(orientacion, SIN_CAMBIOS)) return 'Foto como estaba';
  const partes = [orientacion.espejada ? 'espejada' : null, orientacion.giros > 0 ? `girada ${orientacion.giros * 90} grados` : null];
  return `Foto ${partes.filter((parte) => parte !== null).join(' y ')}`;
}
