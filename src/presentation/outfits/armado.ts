import { CATEGORY_ZONE, type Garment, type LugarDeAccesorio } from '../../domain/entities/Garment';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import type { Sex } from '../../domain/entities/Sex';
import { lugarDeAccesorio, unoPorLugar, type AccesoriosElegidos } from '../../domain/services/accesoriosDelLook';
import {
  claveDeCombinacion,
  FILAS,
  filasDeRopa,
  leerCombinacion,
  mezclar,
  SIN_REPETIR,
  type Combinacion,
  type Fila,
  type FilasDeRopa,
} from '../../domain/services/armarOutfit';
import type { OutfitPreferences } from '../../domain/services/outfitPreferences';
import { outfitKey } from '../../domain/services/outfitPreferences';
import { nombreDeOutfit } from '../../domain/services/outfitsPropios';
import { textoDeRuta } from '../referentes/fotosDeLaFicha';

/** Una prenda que abre con el candado puesto: viene de "¿Con qué la combino?". */
export interface PrendaFijada {
  id: string;
  /** Los ids del outfit con el que abre. Vacío = una idea de "Mezclar" que la respete. */
  outfit: readonly string[];
}

/** Con qué abre "Armá tu outfit": uno nuevo, el propio que se edita, una prenda fijada o lo mismo que un guardado. */
export interface PedidoDeArmar {
  propioId: string | null;
  fijada: PrendaFijada | null;
  /** "Cambiar algo" en un guardado que no armó la persona: abre con lo suyo, pero no lo edita. */
  desdeId?: string;
}

/** Los parámetros de /armar-outfit para abrir con esa prenda fijada: con ese outfit ("Cambiar algo") o con una idea ("Armarlo a mano"). */
export const paramsConFijada = (prendaId: string, outfit: readonly Garment[] = []): { fija: string; prendas?: string } => ({
  fija: prendaId,
  ...(outfit.length > 0 ? { prendas: outfit.map(({ id }) => id).join(',') } : {}),
});

/** Los parámetros de /armar-outfit, como llegan. */
export function pedidoDeArmar({ id, desde, fija, prendas }: { id?: unknown; desde?: unknown; fija?: unknown; prendas?: unknown }): PedidoDeArmar {
  const [propioId, desdeId, prendaId, lista] = [id, desde, fija, prendas].map(textoDeRuta);
  if (propioId) return { propioId, fijada: null };
  if (desdeId) return { propioId: null, fijada: null, desdeId };
  return { propioId: null, fijada: prendaId ? { id: prendaId, outfit: lista.split(',').filter((prenda) => prenda !== '') } : null };
}

/**
 * Las filas del perfil. Con una prenda fijada, además van ella y las del outfit con el que abre aunque el perfil no ofrezca su
 * categoría (un top o una pollera en uno masculino): si no, abriría con otras. Lo mismo con las del guardado de "Cambiar algo".
 */
export function filasParaArmar(
  garments: readonly Garment[],
  sex: Sex | null,
  fijada: PrendaFijada | null,
  delGuardado: readonly string[] = [],
): FilasDeRopa {
  const filas = filasDeRopa(garments, sex);
  if (!fijada && delGuardado.length === 0) return filas;
  const pedidas = new Set([...(fijada ? [fijada.id, ...fijada.outfit] : []), ...delGuardado]);
  const todas = filasDeRopa(garments, null);
  const van = (deLaFila: readonly Garment[], enLaZona: readonly Garment[]) =>
    enLaZona.filter((garment) => deLaFila.includes(garment) || pedidas.has(garment.id));
  return { arriba: van(filas.arriba, todas.arriba), abajo: van(filas.abajo, todas.abajo), calzado: todas.calzado };
}

/** Qué prenda se ve en cada fila. Por id y no por lugar: el placard se vuelve a leer y los lugares cambian. */
export interface Eleccion {
  arriba: string;
  abajo: string;
  calzado: string | null; // null = "Sin calzado"
}

/** Lo que la persona lleva hecho en "Armá tu outfit". */
export interface Armado {
  eleccion: Eleccion;
  fijas: readonly Fila[];
  /** Las últimas combinaciones que se vieron, de la más vieja a la más nueva, que es la de ahora: "Mezclar" no las repite. */
  vistas: readonly string[];
  /** El nombre que escribió la persona. null = no lo tocó: sigue al título. */
  nombre: string | null;
  /** Los que sumó a mano, uno por lugar: "Mezclar" no los cambia. */
  accesorios: AccesoriosElegidos;
  /** Si hizo algo desde que abrió la pantalla. */
  cambio: boolean;
}

export type AccionDeArmado =
  | { tipo: 'elegir'; fila: Fila; id: string | null }
  | { tipo: 'candado'; fila: Fila }
  | { tipo: 'mezcla'; combinacion: Combinacion }
  | { tipo: 'accesorio'; lugar: LugarDeAccesorio; id: string | null }
  | { tipo: 'nombre'; nombre: string | null };

export const idDe = (garment: Garment | null): string | null => garment?.id ?? null;

/** Hace falta al menos una prenda de arriba y una de abajo. */
export const sePuedeArmar = (filas: FilasDeRopa): boolean => filas.arriba.length > 0 && filas.abajo.length > 0;

/** Las prendas elegidas. La que ya no está en su fila se reemplaza por la primera; un calzado que no está queda "Sin calzado". */
export function combinacionDe(eleccion: Eleccion, filas: FilasDeRopa): Combinacion {
  return {
    arriba: filas.arriba.find(({ id }) => id === eleccion.arriba) ?? filas.arriba[0],
    abajo: filas.abajo.find(({ id }) => id === eleccion.abajo) ?? filas.abajo[0],
    calzado: filas.calzado.find((garment) => idDe(garment) === eleccion.calzado) ?? null,
  };
}

const eleccionDe = ({ arriba, abajo, calzado }: Combinacion): Eleccion => ({ arriba: arriba.id, abajo: abajo.id, calzado: idDe(calzado) });

/** Los ids de lo que se guarda, en orden: arriba, abajo y, si lleva, calzado. */
export const prendasDe = ({ arriba, abajo, calzado }: Combinacion): string[] => [arriba.id, abajo.id, ...(calzado ? [calzado.id] : [])];

/** El placard cambió: lo que ya no está se reemplaza, y su fila se suelta (la prenda que se había fijado no existe más). */
export function ponerAlDia(armado: Armado, filas: FilasDeRopa): Armado {
  const eleccion = eleccionDe(combinacionDe(armado.eleccion, filas));
  const perdidas = FILAS.filter((fila) => eleccion[fila] !== armado.eleccion[fila]);
  if (perdidas.length === 0) return armado;
  return { ...armado, eleccion, fijas: armado.fijas.filter((fila) => !perdidas.includes(fila)) };
}

/** Pasa a otra combinación y la anota como vista. Si es la misma, no cambia nada. */
function pasarA(armado: Armado, eleccion: Eleccion, filas: FilasDeRopa): Armado {
  if (FILAS.every((fila) => eleccion[fila] === armado.eleccion[fila])) return armado;
  const clave = claveDeCombinacion(combinacionDe(eleccion, filas));
  // Una más de las que no se repiten: la última es la que se está viendo.
  const vistas = [...armado.vistas.filter((vista) => vista !== clave), clave].slice(-(SIN_REPETIR + 1));
  return { ...armado, eleccion, vistas, cambio: true };
}

/** `filas` tiene que ser el placard de ahora, y `armado` estar al día con él (ver ponerAlDia). */
export function reducirArmado(armado: Armado, accion: AccionDeArmado, filas: FilasDeRopa): Armado {
  switch (accion.tipo) {
    case 'elegir': {
      const { fila, id } = accion;
      if (armado.fijas.includes(fila) || !filas[fila].some((garment) => idDe(garment) === id)) return armado;
      return pasarA(armado, { ...armado.eleccion, [fila]: id }, filas);
    }
    case 'candado': {
      const { fila } = accion;
      const fijas = armado.fijas.includes(fila) ? armado.fijas.filter((otra) => otra !== fila) : [...armado.fijas, fila];
      return { ...armado, fijas, cambio: true };
    }
    case 'mezcla': {
      const nueva = eleccionDe(accion.combinacion);
      const queda = <F extends Fila>(fila: F): Eleccion[F] => (armado.fijas.includes(fila) ? armado.eleccion[fila] : nueva[fila]);
      return pasarA(armado, { arriba: queda('arriba'), abajo: queda('abajo'), calzado: queda('calzado') }, filas);
    }
    case 'accesorio': {
      const { lugar, id } = accion;
      if ((armado.accesorios[lugar] ?? null) === id) return armado;
      return { ...armado, accesorios: { ...armado.accesorios, [lugar]: id ?? undefined }, cambio: true };
    }
    case 'nombre':
      return accion.nombre === armado.nombre ? armado : { ...armado, nombre: accion.nombre, cambio: true };
  }
}

/** Lo que sigue como estaba al volver a entrar. Al editar, sin cambios no hay nada para recordar: se abre lo guardado. */
export const seRecuerda = (armado: Armado | null, editando: boolean): boolean => armado !== null && (armado.cambio || !editando);

/** Queda alguna fila libre con más de una opción. */
export const sePuedeMezclar = (fijas: readonly Fila[], filas: FilasDeRopa): boolean =>
  FILAS.some((fila) => !fijas.includes(fila) && filas[fila].length > 1);

interface Azar {
  preferencias?: OutfitPreferences;
  random?: () => number;
}

/** Una idea de "Mezclar", salvo que la de base combine y la idea no. */
function conIdea(base: Combinacion, fijas: readonly Fila[], filas: FilasDeRopa, azar: Azar): Combinacion {
  const idea = mezclar({ filas, actual: base, fijas: new Set(fijas), ultimas: [], ...azar });
  if (!idea) return base;
  return leerCombinacion(idea).aviso !== null && leerCombinacion(base).aviso === null ? base : idea;
}

const empezarCon = (combinacion: Combinacion, nombre: string | null): Armado => ({
  eleccion: eleccionDe(combinacion),
  fijas: [],
  vistas: [claveDeCombinacion(combinacion)],
  nombre,
  accesorios: {},
  cambio: false,
});

/** Uno nuevo abre con una idea que combina. La base va sin calzado: así, si hay, la idea lo suma. */
export function empezarNuevo(filas: FilasDeRopa, azar: Azar = {}): Armado {
  return empezarCon(conIdea({ arriba: filas.arriba[0], abajo: filas.abajo[0], calzado: null }, [], filas, azar), null);
}

/**
 * La combinación de esas prendas. Si falta la de arriba o la de abajo (se borró, o ya no está en su fila), arranca con las que quedan
 * y una que vaya con ellas. Si falta el calzado, queda "Sin calzado".
 */
function conEstasPrendas(ids: readonly string[], filas: FilasDeRopa, azar: Azar): { combinacion: Combinacion; completa: boolean } {
  const suyas = new Set(ids);
  const arriba = filas.arriba.find(({ id }) => suyas.has(id));
  const abajo = filas.abajo.find(({ id }) => suyas.has(id));
  const calzado = filas.calzado.find((garment) => garment !== null && suyas.has(garment.id)) ?? null;
  const base: Combinacion = { arriba: arriba ?? filas.arriba[0], abajo: abajo ?? filas.abajo[0], calzado };
  if (arriba && abajo) return { combinacion: base, completa: true };
  const quedan: Fila[] = [...(arriba ? ['arriba' as const] : []), ...(abajo ? ['abajo' as const] : []), 'calzado'];
  return { combinacion: conIdea(base, quedan, filas, azar), completa: false };
}

/** Abre un outfit propio con sus prendas (ver conEstasPrendas) y sus accesorios, que salen de `placard`. */
export function empezarDePropio(propio: SavedOutfit, filas: FilasDeRopa, azar: Azar = {}, placard: readonly Garment[] = []): Armado {
  const { combinacion, completa } = conEstasPrendas(propio.garmentIds, filas, azar);
  // Con el nombre que le puso la app, nunca lo tocó: si cambia la combinación, el nombre sigue al título.
  const puestoPorLaApp = completa && propio.title === nombreDeOutfit(leerCombinacion(combinacion).titulo);
  return { ...empezarCon(combinacion, puestoPorLaApp ? null : (propio.title ?? null)), accesorios: accesoriosDe(propio, placard) };
}

function accesoriosDe({ accesorioIds }: SavedOutfit, placard: readonly Garment[]): AccesoriosElegidos {
  const suyos = unoPorLugar(placard.filter(({ id }) => accesorioIds?.includes(id)));
  return Object.fromEntries(suyos.map((garment) => [lugarDeAccesorio(garment), garment.id]));
}

/** Una por fila, la que Guardados muestra primero: el look de una foto puede tener dos capas arriba, y acá entra una sola. */
function unaPorFila({ garmentIds }: SavedOutfit, placard: readonly Garment[]): string[] {
  const suyas = garmentIds.flatMap((id) => placard.find((garment) => garment.id === id) ?? []);
  return suyas.filter((garment, i) => suyas.findIndex(({ category }) => CATEGORY_ZONE[category] === CATEGORY_ZONE[garment.category]) === i).map(({ id }) => id);
}

/** "Cambiar algo" en un guardado: la misma ropa y los mismos accesorios, sin candados, y con el nombre siguiendo al título. */
export function empezarDesde(guardado: SavedOutfit, filas: FilasDeRopa, azar: Azar = {}, placard: readonly Garment[] = []): Armado {
  const { combinacion } = conEstasPrendas(unaPorFila(guardado, placard), filas, azar);
  return { ...empezarCon(combinacion, null), accesorios: accesoriosDe(guardado, placard) };
}

/**
 * Los ids de lo que se guarda. Si la ropa es la del guardado con el que se abrió, son todos los suyos, con las capas que acá no se ven:
 * cambiarle un accesorio no lo convierte en otro. Si le falta una prenda que se borró, ya no es la misma.
 */
export function prendasParaGuardar(combinacion: Combinacion, desde: SavedOutfit | null, placard: readonly Garment[]): string[] {
  const ids = prendasDe(combinacion);
  if (!desde || !desde.garmentIds.every((id) => placard.some((garment) => garment.id === id))) return ids;
  return outfitKey(unaPorFila(desde, placard)) === outfitKey(ids) ? [...desde.garmentIds] : ids;
}

/**
 * Abre con esa prenda en su fila y el candado puesto. Con un outfit, el mismo que se estaba viendo; sin él, una idea para las otras
 * filas, aunque choque. Si la prenda ya no está, abre con lo que queda y sin candado.
 */
export function empezarConFijada({ id, outfit }: PrendaFijada, filas: FilasDeRopa, azar: Azar = {}): Armado {
  const fila = FILAS.find((una) => filas[una].some((garment) => idDe(garment) === id));
  if (outfit.length > 0) {
    const { combinacion } = conEstasPrendas([id, ...outfit], filas, azar);
    return { ...empezarCon(combinacion, null), fijas: fila ? [fila] : [] };
  }
  if (!fila) return empezarNuevo(filas, azar);
  const base = combinacionDe({ arriba: '', abajo: '', calzado: null, [fila]: id }, filas);
  return { ...empezarCon(conIdea(base, [fila], filas, azar), null), fijas: [fila] };
}

/** Lo que se ve en el campo "Nombre": lo que escribió la persona, aunque lo esté borrando, o el título. */
export const nombreALaVista = (armado: Armado, titulo: string): string => armado.nombre ?? nombreDeOutfit(titulo);

/** El nombre que se guarda: nunca vacío. */
export const nombreParaGuardar = (armado: Armado, titulo: string): string => nombreDeOutfit(armado.nombre ?? '') || nombreDeOutfit(titulo);

/** El texto del campo mientras se escribe: se pueden poner espacios al final, pero no pasarse del largo. */
export function nombreMientrasSeEscribe(texto: string): string {
  const cabe = nombreDeOutfit(texto);
  return cabe === texto.replace(/\s+/g, ' ').trim() ? texto : cabe;
}
