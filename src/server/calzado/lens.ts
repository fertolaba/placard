/**
 * Google Lens, por SerpApi. La clave y el link firmado de la foto viajan en la dirección del pedido, y el `fetch` de Deno escribe la
 * dirección entera en el mensaje de sus errores: acá ningún error original se deja pasar, se encadena ni se anota.
 */
import type { Coincidencia } from './nombreDeTitulos';

const SERPAPI = 'https://serpapi.com';
/** Lo que dice una búsqueda que salió bien pero no encontró nada. */
const LENS_SIN_RESULTADOS = /hasn.t returned any results/i;

export type FallaDeLens = 'tiempo' | 'red' | 'clave' | 'sin_cupo' | 'servidor' | 'rechazada' | 'ilegible';

export class LensError extends Error {
  /** `pudoGastar`: si esa búsqueda puede haber contado en el cupo. SerpApi no cobra las que contesta con un error. */
  constructor(
    readonly code: FallaDeLens,
    readonly pudoGastar: boolean,
  ) {
    super(`No se pudo buscar en Lens: ${code}.`);
    this.name = 'LensError';
  }
}

export interface Lens {
  /** Cuántas búsquedas quedan en la cuenta de SerpApi. Preguntarlo es gratis. Lanza un LensError si no se pudo saber. */
  quedan(timeoutMs: number): Promise<number>;
  /** Las fotos parecidas a la de ese link, en orden; vacía si no hay ninguna. Gasta una búsqueda. Lanza un LensError. */
  buscar(link: string, timeoutMs: number): Promise<Coincidencia[]>;
}

type RespuestaDeLens = Record<string, unknown>;

const textoDeLens = (valor: unknown): string => (typeof valor === 'string' ? valor.trim() : '');

/** El dominio de una página; vacío si no es una dirección. Que "es.tienda.com" y "tienda.com" son el mismo sitio lo sabe elegirNombre. */
function sitioDe(link: unknown): string {
  try {
    return new URL(textoDeLens(link)).hostname;
  } catch {
    return '';
  }
}

function aCoincidencia(uno: unknown): Coincidencia[] {
  const { title, link } = (uno ?? {}) as RespuestaDeLens;
  const coincidencia = { titulo: textoDeLens(title), sitio: sitioDe(link) };
  return coincidencia.titulo !== '' && coincidencia.sitio !== '' ? [coincidencia] : [];
}

function fallaDeEstado(status: number): LensError {
  if (status === 401) return new LensError('clave', false);
  if (status === 429) return new LensError('sin_cupo', false);
  return new LensError(status >= 500 ? 'servidor' : 'rechazada', false);
}

export function createLens({ apiKey, fetchImpl = fetch }: { apiKey: string; fetchImpl?: typeof fetch }): Lens {
  const clave = apiKey.trim();

  async function pedir(ruta: string, parametros: Record<string, string>, timeoutMs: number): Promise<RespuestaDeLens> {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), timeoutMs);
    let status = 0; // 0 = no hubo respuesta
    let texto = '';
    try {
      const direccion = `${SERPAPI}${ruta}?${new URLSearchParams({ ...parametros, api_key: clave })}`;
      const respuesta = await fetchImpl(direccion, { redirect: 'error', signal: corte.signal });
      if (!respuesta.ok) status = respuesta.status;
      else {
        texto = await respuesta.text();
        status = respuesta.status;
      }
    } catch {
      // Sin leer el error: su mensaje puede tener la dirección, con la clave y el link.
    } finally {
      clearTimeout(reloj);
    }
    if (status === 0) throw new LensError(corte.signal.aborted ? 'tiempo' : 'red', true); // pudo llegar a hacerla
    if (status < 200 || status > 299) throw fallaDeEstado(status);
    return leer(texto);
  }

  /** Si la respuesta cita la clave, se la saca antes de leerla: no puede llegar a un título. */
  function leer(texto: string): RespuestaDeLens {
    try {
      return (JSON.parse(texto.replaceAll(clave, '')) ?? {}) as RespuestaDeLens;
    } catch {
      throw new LensError('ilegible', true);
    }
  }

  return {
    async quedan(timeoutMs) {
      // Trae también los datos de la cuenta y la clave: no se mira nada más que el número.
      const { total_searches_left: quedan } = await pedir('/account.json', {}, timeoutMs);
      if (typeof quedan !== 'number' || !Number.isFinite(quedan)) throw new LensError('ilegible', false);
      return quedan;
    },

    async buscar(link, timeoutMs) {
      const parametros = { engine: 'google_lens', type: 'visual_matches', url: link, hl: 'en', country: 'us' };
      const { search_metadata, visual_matches: lista, error } = await pedir('/search', parametros, timeoutMs);
      if (Array.isArray(lista)) return lista.flatMap(aCoincidencia);
      if (LENS_SIN_RESULTADOS.test(textoDeLens(error))) return [];
      const estado = (search_metadata as RespuestaDeLens | undefined)?.status;
      if (estado === 'Success' && !error) return [];
      throw estado === 'Error' ? new LensError('rechazada', false) : new LensError('ilegible', true);
    },
  };
}
