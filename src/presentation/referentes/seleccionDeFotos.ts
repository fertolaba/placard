import { MAX_FOTOS_VERSION, type FotoCandidata } from '../../domain/entities/VersionReferente';
import { proporcionDe } from './grillaDeFotos';
import { primeraVersion, versionQueSigue, type Medidas, type VersionDeLook } from './lugaresDeLooks';

export interface FotoParaElegir {
  foto: FotoCandidata;
  version: VersionDeLook; // qué imagen se está usando: cada una entra recién cuando la anterior no sirve
  proporcion: number | null; // la de su imagen, cuando ya se vio que sirve; null = todavía no cargó
  lenta: boolean; // tarda en cargar: las que siguen no la esperan
}

export type FotoCargada = FotoParaElegir & { proporcion: number };

/** Lo que pasa en "Elegir fotos". Cada cambio devuelve otra, o la misma si no cambió nada. */
export interface SeleccionDeFotos {
  fotos: readonly FotoParaElegir[]; // en orden; en la grilla están las primeras (ver puestas)
  elegidas: readonly string[]; // sus ids, en el orden en que se tocaron
  caidas: readonly FotoCandidata[]; // no cargaron, o no sirven: ya no están en `fotos`
}

export const SIN_FOTOS: SeleccionDeFotos = { fotos: [], elegidas: [], caidas: [] };

const A_LA_VEZ = 4; // las originales pesan varios megas
const CON_LAS_LENTAS = 8; // las lentas siguen bajando sin ocuparle el lugar a las próximas: cuatro colgadas no frenan la grilla

const sinCargar = (foto: FotoCandidata): FotoParaElegir => ({ foto, version: primeraVersion(foto), proporcion: null, lenta: false });
const estaCargada = (una: FotoParaElegir): una is FotoCargada => una.proporcion !== null;

/** `marcadas`: las direcciones de las que ya estaban elegidas, en su orden. Se marcan las que siguen siendo candidatas. */
export function empezar(candidatas: readonly FotoCandidata[], marcadas: readonly string[]): SeleccionDeFotos {
  const elegidas = marcadas.flatMap((url) => candidatas.find((foto) => foto.url === url)?.id ?? []);
  return { fotos: candidatas.map(sinCargar), elegidas: elegidas.slice(0, MAX_FOTOS_VERSION), caidas: [] };
}

export const estaLlena = ({ elegidas }: SeleccionDeFotos) => elegidas.length >= MAX_FOTOS_VERSION;

/** La marca, al final, o la desmarca y las que siguen bajan un número. Una que no cargó no se puede marcar. */
export function tocar(seleccion: SeleccionDeFotos, id: string): SeleccionDeFotos {
  const { fotos, elegidas } = seleccion;
  if (elegidas.includes(id)) return { ...seleccion, elegidas: elegidas.filter((elegida) => elegida !== id) };
  if (!fotos.some((una) => una.foto.id === id && estaCargada(una))) return seleccion;
  return estaLlena(seleccion) ? seleccion : { ...seleccion, elegidas: [...elegidas, id] };
}

/** Las que ya tienen su lugar en la grilla: hasta la primera sin cargar, para que en pantalla queden en el orden de la lista. */
export function puestas({ fotos }: SeleccionDeFotos): FotoCargada[] {
  const falta = fotos.findIndex((una) => !estaCargada(una));
  return (falta === -1 ? fotos : fotos.slice(0, falta)).filter(estaCargada);
}

/**
 * Hasta la primera que recién empieza a cargar, las lentas quedan detrás de las que ya cargaron: una sola no puede trabar a las
 * demás. Las puestas no se mueven, y la lenta sigue siendo de las próximas: no pierde lo que ya bajó.
 */
function sinTrabar(fotos: readonly FotoParaElegir[]): FotoParaElegir[] {
  const recienEmpieza = fotos.findIndex((una) => !estaCargada(una) && !una.lenta);
  const corte = recienEmpieza === -1 ? fotos.length : recienEmpieza;
  const antes = fotos.slice(0, corte);
  return [...antes.filter(estaCargada), ...antes.filter((una) => !estaCargada(una)), ...fotos.slice(corte)];
}

/** Cambia una que todavía no cargó. Las demás quedan iguales: sus tarjetas no se dibujan de nuevo. */
function cambiar(seleccion: SeleccionDeFotos, cual: FotoParaElegir, cambio: Partial<FotoParaElegir>): SeleccionDeFotos {
  return { ...seleccion, fotos: sinTrabar(seleccion.fotos.map((una) => (una === cual ? { ...una, ...cambio } : una))) };
}

const sinCargarTodavia = ({ fotos }: SeleccionDeFotos, id: string) => fotos.find((una) => una.foto.id === id && !estaCargada(una));

/** Su imagen cargó y se va a ver en "Looks". `imagen`: lo que mide. */
export function cargo(seleccion: SeleccionDeFotos, id: string, version: VersionDeLook, imagen: Medidas): SeleccionDeFotos {
  const esa = sinCargarTodavia(seleccion, id);
  return esa?.version === version ? cambiar(seleccion, esa, { proporcion: proporcionDe(imagen) }) : seleccion;
}

/** Lleva un rato cargando. */
export function tardo(seleccion: SeleccionDeFotos, id: string): SeleccionDeFotos {
  const esa = sinCargarTodavia(seleccion, id);
  return esa && !esa.lenta ? cambiar(seleccion, esa, { lenta: true }) : seleccion;
}

/**
 * Su imagen no cargó, o no se vería en "Looks": se prueba la que sigue y, si no queda otra, sale de la lista y de la selección.
 * Como todavía no estaba en la grilla, no deja un hueco.
 */
export function cayo(seleccion: SeleccionDeFotos, id: string, version: VersionDeLook): SeleccionDeFotos {
  const esa = sinCargarTodavia(seleccion, id);
  if (esa?.version !== version) return seleccion;
  const siguiente = versionQueSigue(esa.foto, version);
  if (siguiente) return cambiar(seleccion, esa, { version: siguiente });
  return {
    fotos: sinTrabar(seleccion.fotos.filter((una) => una !== esa)),
    elegidas: seleccion.elegidas.filter((elegida) => elegida !== id),
    caidas: [...seleccion.caidas, esa.foto],
  };
}

/** Las que no conocía van al final. Las que ya no son candidatas salen, también de la selección: no se podrían mandar. */
export function sumar(seleccion: SeleccionDeFotos, candidatas: readonly FotoCandidata[]): SeleccionDeFotos {
  const sigue = (id: string) => candidatas.some((foto) => foto.id === id);
  return {
    fotos: [...seleccion.fotos.filter(({ foto }) => sigue(foto.id)), ...nuevas(seleccion, candidatas).map(sinCargar)],
    elegidas: seleccion.elegidas.filter(sigue),
    caidas: seleccion.caidas.filter(({ id }) => sigue(id)),
  };
}

export function nuevas({ fotos, caidas }: SeleccionDeFotos, candidatas: readonly FotoCandidata[]): FotoCandidata[] {
  const conocidas = new Set([...fotos.map(({ foto }) => foto.id), ...caidas.map(({ id }) => id)]);
  return candidatas.filter(({ id }) => !conocidas.has(id));
}

/** Las direcciones de las elegidas, en orden: para volver a marcarlas si hay que traer las fotos de nuevo. */
export function direccionesElegidas({ fotos, elegidas }: SeleccionDeFotos): string[] {
  return elegidas.flatMap((id) => fotos.find(({ foto }) => foto.id === id)?.foto.url ?? []);
}

/**
 * Las que hay que ir cargando, de a pocas. Primero las que venían marcadas, aunque estén lejos: sin eso no se puede armar la
 * versión. De las demás, solo las que estén entre las primeras `cerca` de la lista.
 */
export function porCargar({ fotos, elegidas }: SeleccionDeFotos, cerca: number): FotoParaElegir[] {
  const marcada = ({ foto }: FotoParaElegir) => elegidas.includes(foto.id);
  const siguen = [...fotos.filter(marcada), ...fotos.slice(0, cerca).filter((una) => !marcada(una))];
  const faltan = siguen.filter((una) => !estaCargada(una));
  const lentas = faltan.filter(({ lenta }) => lenta).slice(0, CON_LAS_LENTAS);
  return [...lentas, ...faltan.filter(({ lenta }) => !lenta).slice(0, Math.min(A_LA_VEZ, CON_LAS_LENTAS - lentas.length))];
}

export const cargaronLasElegidas = ({ fotos, elegidas }: SeleccionDeFotos): boolean =>
  fotos.every((una) => estaCargada(una) || !elegidas.includes(una.foto.id));
