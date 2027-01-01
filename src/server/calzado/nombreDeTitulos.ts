import type { ResultadoDeModelo } from '../../domain/entities/ModeloDeCalzado';
import { recortarPorPalabra } from '../../domain/services/modeloDeCalzado';
import { leerTitulo, nombreDelSitio, type PalabraDeTitulo } from './limpiarTitulo';
import { ALTURAS_DE_CALZADO, NO_ALCANZAN_SOLAS } from './palabrasDeTitulos';

/** Una foto parecida que encontró Google Lens. El título es de un tercero: es un dato, nunca una instrucción. */
export interface Coincidencia {
  titulo: string;
  sitio: string; // el dominio de la página, para contar sitios distintos
}

export interface NombreElegido {
  resultado: ResultadoDeModelo;
  nombre: string | null;
}

/** Con menos sitios que digan lo mismo, no se sabe. */
export const SITIOS_MINIMOS = 3;
/** Desde acá son "muchas coincidencias" y el nombre se puede poner solo. */
export const SITIOS_PARA_ESTAR_SEGURO = 5;
/** Para estar seguro, el nombre tiene que tener por lo menos esta cantidad de veces los sitios de cualquier otro modelo. */
export const VENTAJA_CLARA = 2;
/** Una palabra entra si la dice por lo menos esta parte de los sitios que nombran ese modelo. */
export const PARTE_QUE_LA_DICE = 0.5;

const MAX_TITULOS_LEIDOS = 100;
const NADA_ENCONTRADO: NombreElegido = { resultado: 'nada', nombre: null };

/** Lo que dice un título. Vota el sitio: diez publicaciones de una tienda son un voto. */
interface Voto {
  sitio: string;
  palabras: readonly PalabraDeTitulo[]; // la primera es la marca
  claves: ReadonlySet<string>;
}

function aVoto({ titulo, sitio }: Coincidencia): Voto[] {
  const palabras = leerTitulo(titulo, sitio);
  const tienda = nombreDelSitio(sitio);
  return palabras.length > 0 && tienda !== '' ? [{ sitio: tienda, palabras, claves: new Set(palabras.map(({ clave }) => clave)) }] : [];
}

const diceTodas = ({ claves }: Voto, buscadas: readonly string[]): boolean => buscadas.every((clave) => claves.has(clave));

const sitiosQueDicen = (votos: readonly Voto[], buscadas: readonly string[]): number =>
  new Set(votos.filter((voto) => diceTodas(voto, buscadas)).map(({ sitio }) => sitio)).size;

/** El que más sitios tiene. En un empate, el primero: Lens los da del más parecido al menos. */
function elMasDicho<T>(opciones: Iterable<T>, sitiosDe: (opcion: T) => number): { opcion: T; sitios: number } | null {
  let mejor: { opcion: T; sitios: number } | null = null;
  for (const opcion of opciones) {
    const sitios = sitiosDe(opcion);
    if (sitios > (mejor?.sitios ?? 0)) mejor = { opcion, sitios };
  }
  return mejor;
}

/** Cuántos sitios dicen otra cosa en lugar de `nombre`: la palabra más repetida en los títulos que no lo tienen entero. */
function sitiosDelRival(votos: readonly Voto[], nombre: readonly string[], sinContar: readonly string[] = nombre): number {
  const otros = votos.filter((voto) => !diceTodas(voto, nombre));
  const distinguen = otros.flatMap(({ claves }) => [...claves]).filter((clave) => !NO_ALCANZAN_SOLAS.has(clave) && !sinContar.includes(clave));
  return elMasDicho(new Set(distinguen), (clave) => sitiosQueDicen(otros, [clave]))?.sitios ?? 0;
}

/** La marca y la palabra que más se repiten juntas: "Nike" y "Dunk". Una que no distingue ("Air", "Low") no alcanza. */
function marcaYLinea(votos: readonly Voto[]): string[] | null {
  const pares = new Map<string, string[]>();
  for (const { palabras: [marca, ...modelo] } of votos) {
    for (const { clave } of modelo) {
      if (!NO_ALCANZAN_SOLAS.has(clave) && !ALTURAS_DE_CALZADO.has(clave)) pares.set(`${marca.clave} ${clave}`, [marca.clave, clave]);
    }
  }
  const mejor = elMasDicho(pares.values(), (par) => sitiosQueDicen(votos, par));
  return mejor && mejor.sitios >= SITIOS_MINIMOS ? mejor.opcion : null;
}

/**
 * Le suma al nombre, de a una, las palabras en las que los sitios están de acuerdo. Si unos dicen "Rodeo" y otros tantos "Panda", no entra
 * ninguna: queda la parte común.
 */
function completarNombre(votos: readonly Voto[], inicio: readonly string[]): string[] {
  const delModelo = votos.filter((voto) => diceTodas(voto, inicio));
  const total = sitiosQueDicen(delModelo, inicio);
  const nombre = [...inicio];
  for (;;) {
    const posibles = new Set(delModelo.filter((voto) => diceTodas(voto, nombre)).flatMap(({ claves }) => [...claves]));
    const mejor = elMasDicho(posibles, (clave) => {
      if (nombre.includes(clave)) return 0;
      const laDicen = sitiosQueDicen(delModelo, [clave]);
      const deAcuerdo = laDicen >= total * PARTE_QUE_LA_DICE && laDicen > sitiosDelRival(delModelo, [clave], [...nombre, clave]);
      return deAcuerdo ? sitiosQueDicen(delModelo, [...nombre, clave]) : 0;
    });
    if (!mejor || mejor.sitios < SITIOS_MINIMOS) return nombre;
    nombre.push(mejor.opcion);
  }
}

/** En el orden y con la escritura que más se repiten entre los que dicen el nombre entero. */
function escribirNombre(votos: readonly Voto[], nombre: readonly string[]): string {
  const formas = votos
    .filter((voto) => diceTodas(voto, nombre))
    .map(({ sitio, palabras }) => ({ sitio, texto: palabras.filter(({ clave }) => nombre.includes(clave)).map(({ forma }) => forma).join(' ') }));
  const textos = new Set(formas.map(({ texto }) => texto));
  const mejor = elMasDicho(textos, (texto) => new Set(formas.filter((una) => una.texto === texto).map(({ sitio }) => sitio)).size);
  return recortarPorPalabra(mejor?.opcion ?? '');
}

/** El nombre en el que están de acuerdo los títulos, y cuánto. */
export function elegirNombre(coincidencias: readonly Coincidencia[]): NombreElegido {
  const votos = coincidencias.slice(0, MAX_TITULOS_LEIDOS).flatMap(aVoto);
  const inicio = marcaYLinea(votos);
  if (!inicio) return NADA_ENCONTRADO;
  const claves = completarNombre(votos, inicio);
  const sitios = sitiosQueDicen(votos, claves);
  const segura = sitios >= SITIOS_PARA_ESTAR_SEGURO && sitios >= sitiosDelRival(votos, claves) * VENTAJA_CLARA;
  return { resultado: segura ? 'segura' : 'dudosa', nombre: escribirNombre(votos, claves) };
}
