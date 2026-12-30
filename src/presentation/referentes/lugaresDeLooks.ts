import { LOOKS_A_LA_VISTA, type LookReferente } from '../../domain/entities/Referente';

/** Qué imagen de un look se está usando. Cada una entra recién cuando no carga la anterior (ver versionesDe). */
export type VersionDeLook = 'mediana' | 'original' | 'miniatura';

/** Pinterest publica cada imagen en varios tamaños, que cambian solo en esta parte de la dirección. */
const CHICA_DE_PINTEREST = /^https:\/\/i\.pinimg\.com\/236x\//;
const MEDIANA_DE_PINTEREST = 'https://i.pinimg.com/736x/';
const esDePinterest = ({ miniatura }: LookReferente) => CHICA_DE_PINTEREST.test(miniatura);

/** En el orden en que se prueban. La mediana llena la tarjeta y pesa mucho menos que la original; solo la hay en Pinterest. */
const versionesDe = (look: LookReferente): readonly VersionDeLook[] =>
  esDePinterest(look) ? ['mediana', 'original', 'miniatura'] : ['original', 'miniatura'];

export const primeraVersion = (look: LookReferente): VersionDeLook => versionesDe(look)[0];

/** null = no queda otra para probar. */
export function versionQueSigue(look: LookReferente, version: VersionDeLook): VersionDeLook | null {
  const versiones = versionesDe(look);
  return versiones[versiones.indexOf(version) + 1] ?? null;
}

export function direccionDe(look: LookReferente, version: VersionDeLook): string {
  if (version === 'mediana') return look.miniatura.replace(CHICA_DE_PINTEREST, MEDIANA_DE_PINTEREST);
  return version === 'original' ? look.url : look.miniatura;
}

export interface LookEnSuLugar {
  look: LookReferente;
  version: VersionDeLook;
}

/** Lo que pasó con las fotos desde que se abrió la ficha. No se guarda: al volver a entrar se prueban todas de nuevo. */
export interface HistorialDeLooks {
  /** Las que dejaron de mostrarse, en el orden en que salieron: así cada reemplazo queda siempre en el mismo lugar. */
  salieron: readonly { url: string; motivo: 'caida' | 'oculta' }[];
  /** Las imágenes que no cargaron de las que siguen a la vista. */
  descartadas: readonly { url: string; version: VersionDeLook }[];
}

export const SIN_HISTORIAL: HistorialDeLooks = { salieron: [], descartadas: [] };

export interface VistaDeLugares {
  lugares: readonly LookEnSuLugar[];
  /** No queda ninguna para mostrar y al menos una es porque no cargó: vale la pena reintentar. */
  todasCaidas: boolean;
}

/**
 * Las que usa el visor, a pantalla completa: la de la tarjeta, que ya se sabe que carga. Si era la mediana, encima va la
 * original, que ahí sí se nota.
 */
export function imagenesDelVisor(look: LookReferente, version: VersionDeLook): { source: { uri: string }; mientras?: { uri: string } } {
  const laDeLaTarjeta = { uri: direccionDe(look, version) };
  return version === 'mediana' ? { source: { uri: look.url }, mientras: laDeLaTarjeta } : { source: laDeLaTarjeta };
}

/** Qué foto va en cada lugar: las primeras y, donde una salió, la siguiente de la reserva. */
export function lugaresDeLooks(looks: readonly LookReferente[], { salieron, descartadas }: HistorialDeLooks): VistaDeLugares {
  const lugares: (LookReferente | undefined)[] = looks.slice(0, LOOKS_A_LA_VISTA);
  const reserva = looks.slice(LOOKS_A_LA_VISTA);
  for (const { url } of salieron) {
    const lugar = lugares.findIndex((look) => look?.url === url);
    const enReserva = reserva.findIndex((look) => look.url === url);
    if (lugar !== -1) lugares[lugar] = reserva.shift();
    else if (enReserva !== -1) reserva.splice(enReserva, 1);
  }
  const visibles = lugares.flatMap((look) => look ?? []);
  const seDescarto = (look: LookReferente, version: VersionDeLook) => descartadas.some((una) => una.url === look.url && una.version === version);
  return {
    lugares: visibles.map((look) => ({ look, version: versionesDe(look).find((una) => !seDescarto(look, una)) ?? 'miniatura' })),
    // El historial es de la ficha entera: puede haber caídas de la versión personal que no están entre estos, y al revés.
    todasCaidas: visibles.length === 0 && salieron.some(({ url, motivo }) => motivo === 'caida' && looks.some((look) => look.url === url)),
  };
}

/** Una imagen no cargó, o no sirve: se prueba la que sigue y, después de la miniatura, sale. */
export function fallo(historial: HistorialDeLooks, url: string, version: VersionDeLook): HistorialDeLooks {
  const { salieron, descartadas } = historial;
  if (salieron.some((salida) => salida.url === url)) return historial;
  if (version === 'miniatura') return { descartadas, salieron: [...salieron, { url, motivo: 'caida' }] };
  if (descartadas.some((una) => una.url === url && una.version === version)) return historial;
  return { salieron, descartadas: [...descartadas, { url, version }] };
}

export function ocultar(historial: HistorialDeLooks, url: string): HistorialDeLooks {
  return { ...historial, salieron: [...historial.salieron.filter((salida) => salida.url !== url), { url, motivo: 'oculta' }] };
}

/** Lo contrario de ocultar: la foto vuelve a su lugar y la que la reemplazaba, a la reserva. */
export function volverAMostrar(historial: HistorialDeLooks, url: string): HistorialDeLooks {
  return { ...historial, salieron: historial.salieron.filter((salida) => salida.url !== url) };
}

/** Las que no cargaron se prueban otra vez, desde la primera imagen. Las ocultas siguen ocultas. */
export function reintentarCaidas({ salieron }: HistorialDeLooks): HistorialDeLooks {
  return { salieron: salieron.filter(({ motivo }) => motivo === 'oculta'), descartadas: [] };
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
const MINIMO_DE_UNA_FOTO = 1;

/**
 * Si una imagen que cargó se puede mostrar entera en ese cuadro. `imagen` va en píxeles y `cuadro`, en puntos. Alcanza con que
 * no sea diminuta; la miniatura de Google, además, tiene que verse nítida. A la de Pinterest se llega recién cuando fallaron
 * otras dos imágenes: es la foto elegida, y se muestra aunque no sea tan nítida.
 */
export function sirveEnElCuadro(look: LookReferente, version: VersionDeLook, imagen: Medidas, cuadro: Medidas, densidad: number): boolean {
  const pixelesPorPunto = Math.max(imagen.ancho / cuadro.ancho, imagen.alto / cuadro.alto); // el lado que toca el borde
  const tieneQueSerNitida = version === 'miniatura' && !esDePinterest(look);
  return pixelesPorPunto >= (tieneQueSerNitida ? Math.min(densidad, DENSIDAD_NITIDA) * TOLERANCIA : MINIMO_DE_UNA_FOTO);
}
