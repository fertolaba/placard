/**
 * Las búsquedas de fotos, una después de otra: cada una depende de cómo salió la anterior. Todas gastan cupo: cuándo se puede
 * lo dice tandas.ts.
 */
import { BuscadorDeFotosError, type BuscadorDeFotos, type ConsultaDeFotos, type PaginaDeFotos } from './buscadorDeFotos';
import {
  looksEnGoogle,
  looksEnPinterest,
  masLooksEnPinterest,
  MIN_FOTOS_SIN_RESPALDO,
  type OrigenDeFotos,
  type ResultadoDeBusqueda,
} from './busquedasDeLooks';
import { prepararCandidatas } from './candidatasLooks';
import type { CandidataLook, PersonaPublica } from './contract';
import { faltaCupo, type LoQueFalta } from './esperas';
import { registrar } from './respuestas';
import { siHayTiempo, TiempoAgotado } from './tiempos';

/** Un buscador solo falla con sus propios errores. Cualquier otro puede traer la dirección, con la clave: no se lee. */
const fallaDelBuscador = (error: unknown): Error =>
  error instanceof BuscadorDeFotosError || error instanceof TiempoAgotado
    ? error
    : new BuscadorDeFotosError('proveedor', 'El buscador de fotos falló sin decir por qué.');

/** Lo que hace falta para buscar. `quedan` = cuánto tiempo hay para contestar, en milisegundos. */
export interface ParaBuscar {
  buscador: BuscadorDeFotos;
  persona: PersonaPublica;
  quedan: () => number;
}

export interface FotosNuevas {
  nuevas: CandidataLook[]; // las de las búsquedas que salieron bien, ya filtradas
  fallas: Error[];
}

/** Nunca falla: devuelve el error, ya anotado. */
async function pedirPagina({ buscador, quedan }: ParaBuscar, origen: string, consulta: ConsultaDeFotos): Promise<PaginaDeFotos | Error> {
  try {
    return await siHayTiempo(() => buscador.buscar(consulta), quedan());
  } catch (error) {
    const falla = fallaDelBuscador(error);
    registrar(`búsqueda de fotos (${origen})`, falla);
    return falla;
  }
}

/**
 * Lo que falta de una tanda: las dos páginas de Pinterest y, si con las de `yaEstan` siguen siendo pocas, el respaldo. Nunca
 * falla: que una búsqueda salga mal no tira las fotos de las otras. `falta` dice qué queda para la próxima.
 */
export async function buscarCandidatas(
  para: ParaBuscar,
  falta: LoQueFalta,
  yaEstan: readonly CandidataLook[],
): Promise<FotosNuevas & { falta: LoQueFalta }> {
  const { persona } = para;
  const resultados: ResultadoDeBusqueda[] = [];
  const faltan: OrigenDeFotos[] = [];
  const fallas: Error[] = [];
  const nuevas = () => prepararCandidatas(persona, resultados, yaEstan);

  /** null = falló. Queda para repetir, salvo que no valga la pena. */
  async function pedir(origen: OrigenDeFotos, consulta: ConsultaDeFotos, seRepite: (falla: Error) => boolean = () => true): Promise<PaginaDeFotos | null> {
    const pagina = await pedirPagina(para, origen, consulta);
    if (!(pagina instanceof Error)) {
      resultados.push({ origen, fotos: pagina.fotos, corregida: pagina.corregida });
      return pagina;
    }
    if (seRepite(pagina)) {
      faltan.push(origen);
      fallas.push(pagina);
    }
    return null;
  }

  const desdeElPrincipio = falta.faltan.includes('pinterest');
  const siguiente = desdeElPrincipio ? (await pedir('pinterest', looksEnPinterest(persona)))?.siguiente : falta.siguiente;
  if (siguiente) {
    // El que quedó guardado de otro día puede haber vencido: si SerpApi lo rechaza, pedirlo de nuevo solo gastaría cupo.
    const vencio = (falla: Error) => !desdeElPrincipio && falla instanceof BuscadorDeFotosError && falla.code === 'proveedor';
    await pedir('pinterest_2', looksEnPinterest(persona, siguiente), (falla) => !vencio(falla));
  }

  let { respaldoUsado } = falta;
  const sonPocas = yaEstan.length + nuevas().length < MIN_FOTOS_SIN_RESPALDO;
  // Es la misma clave: si Pinterest falló por el cupo o por ella, Google también.
  if (sonPocas && !respaldoUsado && !fallas.some(faltaCupo) && (await pedir('google', looksEnGoogle(persona)))) respaldoUsado = true;

  return {
    nuevas: nuevas(),
    fallas,
    falta: {
      faltan,
      ...(siguiente && faltan.includes('pinterest_2') ? { siguiente } : {}),
      ...(respaldoUsado && faltan.length > 0 ? { respaldoUsado } : {}),
    },
  };
}

/** Las de "Buscar más fotos": una sola página, sin respaldo. */
export async function buscarMas(para: ParaBuscar, yaEstan: readonly CandidataLook[]): Promise<FotosNuevas> {
  const pagina = await pedirPagina(para, 'más fotos', masLooksEnPinterest(para.persona));
  if (pagina instanceof Error) return { nuevas: [], fallas: [pagina] };
  return { nuevas: prepararCandidatas(para.persona, [{ origen: 'pinterest', fotos: pagina.fotos, corregida: pagina.corregida }], yaEstan), fallas: [] };
}
