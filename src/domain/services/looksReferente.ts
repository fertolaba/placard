import type { FichaEstilo } from '../entities/FichaEstilo';
import { LOOKS_A_LA_VISTA } from '../entities/Referente';
import { parseFichaEstilo, type AnalisisReferente } from './fichaReferente';

/** Cuánto de la persona entra en la foto. La IA elige solo entre las de ENCUADRES_QUE_SIRVEN. */
export const ENCUADRES_LOOK = ['entero', 'rodilla', 'recortado', 'retrato', 'ninguno'] as const;
export type EncuadreLook = (typeof ENCUADRES_LOOK)[number];

/** El mejor primero: así se ordenan. */
const ENCUADRES_QUE_SIRVEN: readonly EncuadreLook[] = ['entero', 'rodilla'];

/** Qué puede decir la IA de cada foto antes de elegir. Solo elige las que anotó como 'sirve'. */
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

/**
 * Con estos una foto todavía puede completar los looks si la IA eligió pocos, las mejores primero: se ve la ropa de la persona,
 * aunque no sea una gran foto. Con los demás no entra nunca: es de otro, es un collage o no hay nadie.
 */
const RESULTADOS_PARA_COMPLETAR: readonly ResultadoLook[] = ['sirve', 'repetida', 'mala_calidad', 'uniforme'];
/** Lo mismo con el encuadre: falta solo 'ninguno'. */
const ENCUADRES_PARA_COMPLETAR: readonly EncuadreLook[] = ['entero', 'rodilla', 'recortado', 'retrato'];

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
  /** El lugar de cada foto en la lista que se mandó, desde 0: las que eligió la IA y las que completan. */
  elegidas: number[];
  /** Sale solo de las que eligió la IA. */
  ficha: FichaEstilo | null;
}

/** La confianza de una ficha que sale de las fotos no la decide la IA: depende de cuántos looks distintos miró. */
export const confianzaSegunLooks = (distintos: number): FichaEstilo['confianza'] => (distintos >= LOOKS_A_LA_VISTA ? 'alta' : 'media');

interface TopesDeLooks {
  cantidad: number; // cuántas fotos se mandaron
  maximo: number;
  minimoParaFicha: number;
  /** Los lugares (desde 0) de las fotos que nadie dice de quién son. Completan después que las demás. */
  sinNombre?: ReadonlySet<number>;
}

const camposDeLook = <T>(value: unknown): Partial<Record<keyof T, unknown>> => (typeof value === 'object' && value !== null ? value : {});

interface LookAnotado {
  foto: number;
  encuadre: number; // su lugar en ENCUADRES_PARA_COMPLETAR; -1 = no está
  resultado: number; // su lugar en RESULTADOS_PARA_COMPLETAR; -1 = no está
  sesion: string;
}

/** 0 = la IA la puede elegir; 1 = solo sirve para completar; 2 = no entra nunca. */
function gravedadDe({ encuadre, resultado }: LookAnotado): 0 | 1 | 2 {
  if (encuadre < 0 || resultado < 0) return 2;
  return RESULTADOS_PARA_COMPLETAR[resultado] === 'sirve' && ENCUADRES_QUE_SIRVEN.includes(ENCUADRES_PARA_COMPLETAR[encuadre]) ? 0 : 1;
}

function notasPorFoto(revision: unknown[], esFoto: (value: unknown) => value is number): Map<number, LookAnotado> {
  const notas = new Map<number, LookAnotado>();
  for (const item of revision) {
    const { foto, encuadre, sesion, resultado } = camposDeLook<NotaDeLook>(item);
    if (!esFoto(foto)) continue;
    const nota: LookAnotado = {
      foto,
      encuadre: ENCUADRES_PARA_COMPLETAR.indexOf(encuadre as EncuadreLook),
      resultado: RESULTADOS_PARA_COMPLETAR.indexOf(resultado as ResultadoLook),
      sesion: typeof sesion === 'number' ? `sesion ${sesion}` : `foto ${foto}`, // sin un número, cuenta como una aparte
    };
    // Anotada dos veces: gana la que la descarta.
    const anterior = notas.get(foto);
    if (!anterior || gravedadDe(nota) > gravedadDe(anterior)) notas.set(foto, nota);
  }
  return notas;
}

/** La primera foto de cada sesión que no esté en `yaVistas`, y las que repiten una. */
function porSesion(looks: readonly LookAnotado[], yaVistas: readonly LookAnotado[] = []): { nuevas: LookAnotado[]; repetidas: LookAnotado[] } {
  const sesiones = new Set(yaVistas.map(({ sesion }) => sesion));
  const nuevas: LookAnotado[] = [];
  const repetidas: LookAnotado[] = [];
  for (const look of looks) {
    (sesiones.has(look.sesion) ? repetidas : nuevas).push(look);
    sesiones.add(look.sesion);
  }
  return { nuevas, repetidas };
}

/**
 * Primero una foto de cada sesión, después la segunda de cada una, y así: en los primeros lugares no se repite un look
 * mientras quede otro distinto. Adentro de cada vuelta, las de cuerpo entero van antes; si empatan, manda el orden que traen.
 */
function ordenarLooks(looks: readonly LookAnotado[]): LookAnotado[] {
  const { nuevas, repetidas } = porSesion([...looks].sort((a, b) => a.encuadre - b.encuadre));
  return repetidas.length === 0 ? nuevas : [...nuevas, ...ordenarLooks(repetidas)];
}

const esRetrato = ({ encuadre }: LookAnotado) => ENCUADRES_PARA_COMPLETAR[encuadre] === 'retrato';

/**
 * Suma fotos hasta llegar a LOOKS_A_LA_VISTA. Una de otra sesión va antes que las elegidas que repiten: en los primeros lugares
 * es mejor un look distinto. Las que también repiten, y los retratos, que casi no muestran ropa, solo si no se llega.
 * `paraCompletar` viene con las mejores primero.
 */
function completarLooks(elegidas: readonly LookAnotado[], paraCompletar: readonly LookAnotado[]): LookAnotado[] {
  const { nuevas, repetidas } = porSesion(elegidas);
  const conRopa = porSesion(paraCompletar.filter((look) => !esRetrato(look)), nuevas);
  const looks = [...nuevas, ...conRopa.nuevas.slice(0, Math.max(0, LOOKS_A_LA_VISTA - nuevas.length)), ...repetidas];
  const ultimoRecurso = [...conRopa.repetidas, ...paraCompletar.filter(esRetrato)];
  return [...looks, ...ultimoRecurso.slice(0, Math.max(0, LOOKS_A_LA_VISTA - looks.length))];
}

/**
 * Revisa qué fotos eligió la IA y la ficha que armó con ellas. Una foto que ella misma anotó como retrato, tapa, grupo, etc. no
 * cuenta como elegida, y tampoco una que no anotó; los números que no existen o se repiten se descartan. La confianza de la
 * ficha no la decide la IA: depende de cuántos looks distintos eligió.
 *
 * Si eligió menos que los que se ven, se completa con las que nombran a la persona y no descartó por algo grave, y después con
 * las de `sinNombre` que anotó como buenas y no eligió. La ficha no cuenta a ninguna de esas. Las demás de `sinNombre` entran
 * solo si no quedó otra: es mejor que dejar los looks vacíos.
 *
 * null = la respuesta no se entiende: no anotó ninguna foto, o eligió algo y no anotó ninguna de esas.
 */
export function parseLooksYFicha(raw: unknown, { cantidad, maximo, minimoParaFicha, sinNombre }: TopesDeLooks): LooksRevisados | null {
  const { revision, elegidas, ficha } = camposDeLook<AnalisisLooks>(raw);
  if (!Array.isArray(revision) || !Array.isArray(elegidas)) return null;

  const esFoto = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= cantidad;
  const notas = notasPorFoto(revision, esFoto);
  const anotadas = [...new Set(elegidas.filter(esFoto))].flatMap((foto) => notas.get(foto) ?? []);
  if (notas.size === 0 || (elegidas.length > 0 && anotadas.length === 0)) return null;

  const buenas = ordenarLooks(anotadas.filter((look) => gravedadDe(look) === 0)).slice(0, maximo);
  const distintos = new Set(buenas.map(({ sesion }) => sesion)).size;
  const resultado = buenas.length >= minimoParaFicha ? parseFichaEstilo({ ...camposDeLook(ficha), confianza: confianzaSegunLooks(distintos) }) : null;

  const paraCompletar = [...notas.values()]
    .filter((look) => gravedadDe(look) < 2 && !buenas.includes(look))
    .sort((a, b) => a.resultado - b.resultado || a.encuadre - b.encuadre);
  const nadieLaNombra = ({ foto }: LookAnotado) => sinNombre?.has(foto - 1) ?? false;
  const conNombre = paraCompletar.filter((look) => !nadieLaNombra(look));
  const anonimas = paraCompletar.filter(nadieLaNombra);
  const completos = completarLooks(buenas, [...conNombre, ...anonimas.filter((look) => gravedadDe(look) === 0)]);
  const looks = completos.length > 0 ? completos : completarLooks([], anonimas);
  return { elegidas: looks.slice(0, maximo).map(({ foto }) => foto - 1), ficha: resultado?.tipo === 'ficha' ? resultado.ficha : null };
}
