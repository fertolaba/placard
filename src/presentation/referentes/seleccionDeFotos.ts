import { MAX_FOTOS_VERSION, type FotoCandidata } from '../../domain/entities/VersionReferente';
import { primeraVersion, versionQueSigue, type VersionDeLook } from './lugaresDeLooks';

export interface FotoParaElegir {
  foto: FotoCandidata;
  version: VersionDeLook; // qué imagen se está usando: cada una entra recién cuando la anterior no sirve
  cargada: boolean; // ya se vio que sirve: se puede tocar, y desde ahí no se saca ni cambia de lugar
}

/** Lo que pasa en "Elegir fotos". Cada cambio devuelve otra, o la misma si no cambió nada. */
export interface SeleccionDeFotos {
  fotos: readonly FotoParaElegir[]; // la grilla, en orden
  elegidas: readonly string[]; // sus ids, en el orden en que se tocaron
  caidas: readonly FotoCandidata[]; // no cargaron, o no sirven: no están en la grilla
}

export const SIN_FOTOS: SeleccionDeFotos = { fotos: [], elegidas: [], caidas: [] };

const sinCargar = (foto: FotoCandidata): FotoParaElegir => ({ foto, version: primeraVersion(foto), cargada: false });

/** `marcadas`: las direcciones de las que ya estaban elegidas, en su orden. Se marcan las que siguen siendo candidatas. */
export function empezar(candidatas: readonly FotoCandidata[], marcadas: readonly string[]): SeleccionDeFotos {
  const elegidas = marcadas.flatMap((url) => candidatas.find((foto) => foto.url === url)?.id ?? []);
  return { fotos: candidatas.map(sinCargar), elegidas: elegidas.slice(0, MAX_FOTOS_VERSION), caidas: [] };
}

export const estaLlena = ({ elegidas }: SeleccionDeFotos) => elegidas.length >= MAX_FOTOS_VERSION;

/**
 * La marca, al final, o la desmarca y las que siguen bajan un número. Una que no cargó no se puede marcar, pero una que ya
 * venía marcada se puede sacar siempre.
 */
export function tocar(seleccion: SeleccionDeFotos, id: string): SeleccionDeFotos {
  const { fotos, elegidas } = seleccion;
  if (elegidas.includes(id)) return { ...seleccion, elegidas: elegidas.filter((elegida) => elegida !== id) };
  if (!fotos.some(({ foto, cargada }) => cargada && foto.id === id)) return seleccion;
  return estaLlena(seleccion) ? seleccion : { ...seleccion, elegidas: [...elegidas, id] };
}

/** Su imagen cargó y se va a ver en "Looks". */
export function cargo(seleccion: SeleccionDeFotos, id: string, version: VersionDeLook): SeleccionDeFotos {
  const esa = (una: FotoParaElegir) => una.foto.id === id && una.version === version && !una.cargada;
  if (!seleccion.fotos.some(esa)) return seleccion;
  return { ...seleccion, fotos: seleccion.fotos.map((una) => (esa(una) ? { ...una, cargada: true } : una)) };
}

/**
 * Su imagen no cargó, o no se vería en "Looks": se prueba la que sigue y, si no queda otra, sale de la grilla y de la
 * selección. Si ya había cargado no pasa nada: la lista la vuelve a pedir cada vez que se pasa por ahí.
 */
export function cayo(seleccion: SeleccionDeFotos, id: string, version: VersionDeLook): SeleccionDeFotos {
  const { fotos, elegidas, caidas } = seleccion;
  const lugar = fotos.findIndex(({ foto }) => foto.id === id);
  const caida = fotos[lugar];
  if (!caida || caida.cargada || caida.version !== version) return seleccion;
  const siguiente = versionQueSigue(caida.foto, version);
  if (siguiente) return { ...seleccion, fotos: fotos.map((una) => (una === caida ? { ...una, version: siguiente } : una)) };
  return {
    fotos: sinHueco(fotos, lugar),
    elegidas: elegidas.filter((elegida) => elegida !== id),
    caidas: [...caidas, caida.foto],
  };
}

/**
 * La grilla sin la de ese lugar. Se corren las que todavía no cargaron y las que ya se ven se quedan donde están, para que
 * nadie toque una por otra. Solo las que estén después de la última sin cargar tienen que correrse también.
 */
function sinHueco(fotos: readonly FotoParaElegir[], lugar: number): FotoParaElegir[] {
  const siguientes = [...fotos];
  let hueco = lugar;
  for (let i = lugar + 1; i < siguientes.length; i += 1) {
    const una = siguientes[i];
    if (!una || una.cargada) continue;
    siguientes[hueco] = una;
    hueco = i;
  }
  siguientes.splice(hueco, 1);
  return siguientes;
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

/** La primera elegida que todavía no se sabe si carga: las que venían marcadas pueden estar lejos, sin dibujar. */
export function porComprobar({ fotos, elegidas }: SeleccionDeFotos): FotoParaElegir | undefined {
  return fotos.find(({ foto, cargada }) => !cargada && elegidas.includes(foto.id));
}
