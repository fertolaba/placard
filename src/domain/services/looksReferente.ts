import type { FichaEstilo } from '../entities/FichaEstilo';
import { LOOKS_A_LA_VISTA } from '../entities/Referente';
import { parseFichaEstilo, type AnalisisReferente } from './fichaReferente';

/** Cuánto de la persona entra en la foto. Los looks son solo de ENCUADRES_QUE_SIRVEN. */
export const ENCUADRES_LOOK = ['entero', 'rodilla', 'recortado', 'retrato', 'ninguno'] as const;
export type EncuadreLook = (typeof ENCUADRES_LOOK)[number];

/** El mejor primero: así se ordenan. */
const ENCUADRES_QUE_SIRVEN: readonly EncuadreLook[] = ['entero', 'rodilla'];

/** Qué puede decir la IA de cada foto antes de elegir. Solo 'sirve' va a los looks. */
export const RESULTADOS_LOOK = [
  'sirve',
  'otra_persona',
  'grupo',
  'tapa',
  'texto_o_collage',
  'no_corresponde',
  'uniforme',
  'sin_persona',
  'mala_calidad',
  'repetida',
] as const;
export type ResultadoLook = (typeof RESULTADOS_LOOK)[number];

/** Lo que la IA anota de una foto (los nombres coinciden con el esquema JSON que se le pide). */
export interface NotaDeLook {
  foto: number; // su número en el pedido, desde 1
  ropa: string; // la hace mirar antes de decidir; la app no la usa
  encuadre: string; // uno de ENCUADRES_LOOK
  sesion: number; // el mismo en las fotos del mismo momento, lugar o ropa
  resultado: string; // uno de RESULTADOS_LOOK
}

/** Lo que la IA tiene que devolver al elegir los looks. */
export interface AnalisisLooks {
  revision: NotaDeLook[];
  elegidas: number[]; // números de foto, la mejor primero
  ficha: Omit<AnalisisReferente, 'confianza'> | null; // null = eligió muy pocas
}

export interface LooksRevisados {
  /** El lugar de cada foto en la lista que se mandó, desde 0. */
  elegidas: number[];
  ficha: FichaEstilo | null;
}

interface TopesDeLooks {
  cantidad: number; // cuántas fotos se mandaron
  maximo: number;
  minimoParaFicha: number;
}

const camposDeLook = <T>(value: unknown): Partial<Record<keyof T, unknown>> => (typeof value === 'object' && value !== null ? value : {});

interface LookAnotado {
  encuadre: number; // su lugar en ENCUADRES_QUE_SIRVEN; -1 = no sirve
  sesion: string;
}

function notasPorFoto(revision: unknown[], esFoto: (value: unknown) => value is number): Map<number, LookAnotado> {
  const notas = new Map<number, LookAnotado>();
  for (const item of revision) {
    const { foto, encuadre, sesion, resultado } = camposDeLook<NotaDeLook>(item);
    if (!esFoto(foto)) continue;
    const lugar = resultado === 'sirve' ? ENCUADRES_QUE_SIRVEN.indexOf(encuadre as EncuadreLook) : -1;
    const anterior = notas.get(foto);
    // Anotada dos veces: gana la que la descarta. Sin un número de sesión, cuenta como una aparte.
    if (!anterior || lugar < 0) notas.set(foto, { encuadre: lugar, sesion: typeof sesion === 'number' ? `sesion ${sesion}` : `foto ${foto}` });
  }
  return notas;
}

/**
 * Primero una foto de cada sesión, después la segunda de cada una, y así: en los primeros lugares no se repite un look
 * mientras quede otro distinto. Adentro de cada vuelta, las de cuerpo entero van antes; si empatan, manda el orden de la IA.
 */
function ordenarLooks(fotos: readonly number[], notas: ReadonlyMap<number, LookAnotado>): number[] {
  const encuadreDe = (foto: number) => notas.get(foto)!.encuadre;
  const porEncuadre = [...fotos].sort((a, b) => encuadreDe(a) - encuadreDe(b));
  const vistas = new Map<string, number>();
  const conVuelta = porEncuadre.map((foto) => {
    const { sesion } = notas.get(foto)!;
    const vuelta = vistas.get(sesion) ?? 0;
    vistas.set(sesion, vuelta + 1);
    return { foto, vuelta };
  });
  return conVuelta.sort((a, b) => a.vuelta - b.vuelta).map(({ foto }) => foto);
}

/**
 * Revisa qué fotos eligió la IA y la ficha que armó con ellas. Una foto que ella misma anotó como retrato, tapa, grupo,
 * etc. no entra aunque la haya elegido, y tampoco una que no anotó; los números que no existen o se repiten se descartan.
 * La confianza de la ficha no la decide la IA: depende de cuántos looks distintos quedaron.
 * null = la respuesta no se entiende (tampoco si eligió algo y no anotó ninguna de esas fotos).
 */
export function parseLooksYFicha(raw: unknown, { cantidad, maximo, minimoParaFicha }: TopesDeLooks): LooksRevisados | null {
  const { revision, elegidas, ficha } = camposDeLook<AnalisisLooks>(raw);
  if (!Array.isArray(revision) || !Array.isArray(elegidas)) return null;

  const esFoto = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= cantidad;
  const notas = notasPorFoto(revision, esFoto);
  const anotadas = [...new Set(elegidas.filter(esFoto))].filter((foto) => notas.has(foto));
  if (elegidas.length > 0 && anotadas.length === 0) return null;

  const buenas = ordenarLooks(
    anotadas.filter((foto) => notas.get(foto)!.encuadre >= 0),
    notas,
  ).slice(0, maximo);
  const distintos = new Set(buenas.map((foto) => notas.get(foto)!.sesion)).size;
  const confianza = distintos >= LOOKS_A_LA_VISTA ? 'alta' : 'media';
  const resultado = buenas.length >= minimoParaFicha ? parseFichaEstilo({ ...camposDeLook(ficha), confianza }) : null;
  return { elegidas: buenas.map((foto) => foto - 1), ficha: resultado?.tipo === 'ficha' ? resultado.ficha : null };
}
