import type { Garment } from '../../domain/entities/Garment';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import {
  claveDeCombinacion,
  FILAS,
  leerCombinacion,
  mezclar,
  SIN_REPETIR,
  type Combinacion,
  type Fila,
  type FilasDeRopa,
} from '../../domain/services/armarOutfit';
import type { OutfitPreferences } from '../../domain/services/outfitPreferences';
import { nombreDeOutfit } from '../../domain/services/outfitsPropios';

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
  /** Si hizo algo desde que abrió la pantalla. */
  cambio: boolean;
}

export type AccionDeArmado =
  | { tipo: 'elegir'; fila: Fila; id: string | null }
  | { tipo: 'candado'; fila: Fila }
  | { tipo: 'mezcla'; combinacion: Combinacion }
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
  cambio: false,
});

/** Uno nuevo abre con una idea que combina. La base va sin calzado: así, si hay, la idea lo suma. */
export function empezarNuevo(filas: FilasDeRopa, azar: Azar = {}): Armado {
  return empezarCon(conIdea({ arriba: filas.arriba[0], abajo: filas.abajo[0], calzado: null }, [], filas, azar), null);
}

/**
 * Abre un outfit propio con sus prendas. Si le falta la de arriba o la de abajo (se borró, o ya no está en su fila), arranca con las
 * que quedan y una que vaya con ellas. Si le falta el calzado, queda "Sin calzado".
 */
export function empezarDePropio(propio: SavedOutfit, filas: FilasDeRopa, azar: Azar = {}): Armado {
  const suyas = new Set(propio.garmentIds);
  const arriba = filas.arriba.find(({ id }) => suyas.has(id));
  const abajo = filas.abajo.find(({ id }) => suyas.has(id));
  const calzado = filas.calzado.find((garment) => garment !== null && suyas.has(garment.id)) ?? null;
  const base: Combinacion = { arriba: arriba ?? filas.arriba[0], abajo: abajo ?? filas.abajo[0], calzado };
  if (!arriba || !abajo) {
    const quedan: Fila[] = [...(arriba ? ['arriba' as const] : []), ...(abajo ? ['abajo' as const] : []), 'calzado'];
    return empezarCon(conIdea(base, quedan, filas, azar), propio.title ?? null);
  }
  // Con el nombre que le puso la app, nunca lo tocó: si cambia la combinación, el nombre sigue al título.
  const puestoPorLaApp = propio.title === nombreDeOutfit(leerCombinacion(base).titulo);
  return empezarCon(base, puestoPorLaApp ? null : (propio.title ?? null));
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
