import { LOOKS_A_LA_VISTA, type LookReferente } from '../../domain/entities/Referente';

/** Qué imagen de un look se está usando: la miniatura entra recién cuando la original no carga. */
export type VersionDeLook = 'original' | 'miniatura';

export interface LookEnSuLugar {
  look: LookReferente;
  version: VersionDeLook;
}

/** Lo que pasó con las fotos desde que se abrió la ficha. No se guarda: al volver a entrar se prueban todas de nuevo. */
export interface HistorialDeLooks {
  /** Las que dejaron de mostrarse, en el orden en que salieron: así cada reemplazo queda siempre en el mismo lugar. */
  salieron: readonly { url: string; motivo: 'caida' | 'oculta' }[];
  /** Las que se quedaron sin su imagen original. */
  sinOriginal: readonly string[];
}

export const SIN_HISTORIAL: HistorialDeLooks = { salieron: [], sinOriginal: [] };

export interface VistaDeLugares {
  lugares: readonly LookEnSuLugar[];
  /** No queda ninguna para mostrar y al menos una es porque no cargó: vale la pena reintentar. */
  todasCaidas: boolean;
}

/** Qué foto va en cada lugar: las primeras y, donde una salió, la siguiente de la reserva. */
export function lugaresDeLooks(looks: readonly LookReferente[], { salieron, sinOriginal }: HistorialDeLooks): VistaDeLugares {
  const lugares: (LookReferente | undefined)[] = looks.slice(0, LOOKS_A_LA_VISTA);
  const reserva = looks.slice(LOOKS_A_LA_VISTA);
  for (const { url } of salieron) {
    const lugar = lugares.findIndex((look) => look?.url === url);
    const enReserva = reserva.findIndex((look) => look.url === url);
    if (lugar !== -1) lugares[lugar] = reserva.shift();
    else if (enReserva !== -1) reserva.splice(enReserva, 1);
  }
  const visibles = lugares.flatMap((look) => look ?? []);
  return {
    lugares: visibles.map((look) => ({ look, version: sinOriginal.includes(look.url) ? 'miniatura' : 'original' })),
    todasCaidas: visibles.length === 0 && salieron.some(({ motivo }) => motivo === 'caida'),
  };
}

/** Una imagen no cargó, o no sirve: después de la original se prueba la miniatura, y después sale. */
export function fallo(historial: HistorialDeLooks, url: string, version: VersionDeLook): HistorialDeLooks {
  const { salieron, sinOriginal } = historial;
  if (salieron.some((salida) => salida.url === url)) return historial;
  if (version === 'original') return sinOriginal.includes(url) ? historial : { salieron, sinOriginal: [...sinOriginal, url] };
  return { sinOriginal, salieron: [...salieron, { url, motivo: 'caida' }] };
}

export function ocultar(historial: HistorialDeLooks, url: string): HistorialDeLooks {
  return { ...historial, salieron: [...historial.salieron.filter((salida) => salida.url !== url), { url, motivo: 'oculta' }] };
}

/** Lo contrario de ocultar: la foto vuelve a su lugar y la que la reemplazaba, a la reserva. */
export function volverAMostrar(historial: HistorialDeLooks, url: string): HistorialDeLooks {
  return { ...historial, salieron: historial.salieron.filter((salida) => salida.url !== url) };
}

/** Las que no cargaron se prueban otra vez, desde la original. Las ocultas siguen ocultas. */
export function reintentarCaidas({ salieron }: HistorialDeLooks): HistorialDeLooks {
  return { salieron: salieron.filter(({ motivo }) => motivo === 'oculta'), sinOriginal: [] };
}

interface Medidas {
  ancho: number;
  alto: number;
}

/** Píxeles por punto a partir de los que una foto ya no se ve mejor, aunque la pantalla tenga más. */
const DENSIDAD_NITIDA = 2;
/** Estirarla hasta un 10 % no se nota. */
const TOLERANCIA = 0.9;
/** Con menos de un píxel por punto no es la foto que se eligió: es un ícono o un "no disponible". */
const MINIMO_DE_UNA_ORIGINAL = 1;

/**
 * Si una imagen que cargó se puede mostrar entera en ese cuadro. `imagen` va en píxeles y `cuadro`, en puntos. A la
 * original le alcanza con no ser diminuta; la miniatura tiene que verse nítida.
 */
export function sirveEnElCuadro(version: VersionDeLook, imagen: Medidas, cuadro: Medidas, densidad: number): boolean {
  const pixelesPorPunto = Math.max(imagen.ancho / cuadro.ancho, imagen.alto / cuadro.alto); // el lado que toca el borde
  return pixelesPorPunto >= (version === 'original' ? MINIMO_DE_UNA_ORIGINAL : Math.min(densidad, DENSIDAD_NITIDA) * TOLERANCIA);
}
