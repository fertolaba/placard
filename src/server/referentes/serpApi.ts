/**
 * Pinterest y, de respaldo, Google Imágenes: las dos por SerpApi. La clave viaja en la dirección del pedido, y el `fetch` de
 * Deno escribe la dirección entera en el mensaje de sus errores: acá ningún error original se deja pasar, se encadena ni se
 * anota. Cada falla se escribe de nuevo, sin citar tampoco lo que contestó SerpApi.
 */
import { MAX_LARGO_URL_LOOK } from '../../domain/entities/Referente';
import { BuscadorDeFotosError, type BuscadorDeFotos, type ConsultaDeFotos, type FotoEncontrada } from './buscadorDeFotos';
import { buscoOtroNombre } from './busquedasDeLooks';

const DIRECCION_SERPAPI = 'https://serpapi.com/search';
/** Por búsqueda, y sin reintentos: cada una cuenta en el cupo del mes. Van en fila: si una se cuelga, tiene que entrar otra. */
const TIEMPO_POR_BUSQUEDA_MS = 8_000;
/** Lo que dice un pedido que salió bien pero no encontró nada. */
const SIN_RESULTADOS_SERPAPI = /hasn.t returned any results/i;
/** Lo que sirve para pedir otra página viaja en la dirección: más largo que esto no entraría. También se guarda. */
const MAX_LARGO_SIGUIENTE = 6_000;
/** El único servidor de Pinterest que tiene las imágenes. */
const IMAGENES_DE_PINTEREST = 'i.pinimg.com';

interface RespuestaSerpApi {
  error?: unknown;
  search_metadata?: { status?: unknown };
  search_information?: { showing_results_for?: unknown }; // lo que buscó, si corrigió la consulta
  pins?: unknown; // de Pinterest. Los carruseles de productos y de tableros vienen aparte y no se miran
  images_results?: unknown; // de Google
  serpapi_pagination?: { next_page_token?: unknown }; // también trae una dirección para pedirla: esa no se usa
}

export interface OpcionesSerpApi {
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

const textoDeSerpApi = (valor: unknown): string => (typeof valor === 'string' ? valor.trim() : '');
const pixelesDeSerpApi = (valor: unknown): number => (typeof valor === 'number' && valor > 0 ? valor : 0);

/** La dirección bien escrita (un espacio o una "ñ" quedan codificados); vacía si no es una dirección. */
function direccionDeSerpApi(valor: unknown): string {
  try {
    return new URL(textoDeSerpApi(valor)).href;
  } catch {
    return '';
  }
}

const sePuedeAbrir = (direccion: string): boolean => direccion.startsWith('https://') && direccion.length <= MAX_LARGO_URL_LOOK;

type ResultadoDeSerpApi = Record<string, unknown>;

const imagenDeSerpApi = (resultado: ResultadoDeSerpApi) => ({
  titulo: textoDeSerpApi(resultado.title),
  url: direccionDeSerpApi(resultado.original),
  miniatura: direccionDeSerpApi(resultado.thumbnail),
  ancho: pixelesDeSerpApi(resultado.original_width),
  alto: pixelesDeSerpApi(resultado.original_height),
});

function deUnPin(pin: ResultadoDeSerpApi): FotoEncontrada {
  const imagen = imagenDeSerpApi(pin);
  const tablero = pin.board as { name?: unknown; link?: unknown } | null | undefined;
  return {
    ...imagen,
    descripcion: textoDeSerpApi(pin.description),
    alternativo: textoDeSerpApi(pin.alt_text),
    tablero: textoDeSerpApi(tablero?.name),
    // La mayoría no trae la dirección del pin. `link` es la página a la que lleva; si tampoco está, el tablero o la foto misma.
    paginaUrl: [pin.pin_link, pin.link, tablero?.link].map(direccionDeSerpApi).find(sePuedeAbrir) ?? imagen.url,
    sitio: 'Pinterest', // `source` es el dominio de `link`
    esProducto: Boolean(pin.price || pin.extracted_price),
    esVideo: Boolean(pin.video),
  };
}

const deGoogle = (resultado: ResultadoDeSerpApi): FotoEncontrada => ({
  ...imagenDeSerpApi(resultado),
  descripcion: '',
  alternativo: '',
  tablero: '',
  paginaUrl: direccionDeSerpApi(resultado.link),
  sitio: textoDeSerpApi(resultado.source),
  esProducto: resultado.is_product === true,
  esVideo: false,
});

/** Si una miniatura está en sus servidores o en el de Pinterest. Con el servidor exacto y sin otro puerto: "serpapi.com.otro.com" o "otro.com/serpapi.com" no son de ellos. */
export function esMiniaturaDeSerpApi(direccion: string): boolean {
  try {
    const { protocol, host } = new URL(direccion);
    const esDelBuscador = host === 'serpapi.com' || host.endsWith('.serpapi.com') || host.endsWith('.gstatic.com');
    return protocol === 'https:' && (esDelBuscador || host === IMAGENES_DE_PINTEREST);
  } catch {
    return false;
  }
}

function errorDeEstado(status: number): BuscadorDeFotosError {
  if (status === 401) return new BuscadorDeFotosError('clave', 'SerpApi no aceptó la clave.');
  if (status === 429) return new BuscadorDeFotosError('sin_cupo', 'Se acabaron las búsquedas de SerpApi del mes o de la hora.');
  return new BuscadorDeFotosError(status >= 500 ? 'red' : 'proveedor', `SerpApi respondió ${status}.`);
}

/** La página siguiente se pide con lo mismo que la primera, más lo que devolvió esa. */
const parametrosDe = (consulta: ConsultaDeFotos): Record<string, string> =>
  consulta.en === 'pinterest'
    ? {
        engine: 'pinterest',
        q: consulta.texto,
        type: 'pins',
        less_ai: 'true',
        ...(consulta.siguiente ? { next_page_token: consulta.siguiente } : {}),
      }
    : { engine: 'google_images', q: consulta.texto, safe: 'active', image_type: 'photo', imgar: 't' };

/** null = no es JSON. Si la respuesta cita la clave, se la saca antes de leerla: no puede llegar a un texto ni a una dirección. */
function leerSinLaClave(texto: string, clave: string): RespuestaSerpApi | null {
  try {
    return JSON.parse(texto.replaceAll(clave, '')) as RespuestaSerpApi | null;
  } catch {
    return null;
  }
}

/** null = no hay más. */
function siguienteDe(respuesta: RespuestaSerpApi | null): string | null {
  const siguiente = textoDeSerpApi(respuesta?.serpapi_pagination?.next_page_token);
  return siguiente !== '' && siguiente.length <= MAX_LARGO_SIGUIENTE ? siguiente : null;
}

function corrigio(respuesta: RespuestaSerpApi | null, pedido: string): boolean {
  const buscado = textoDeSerpApi(respuesta?.search_information?.showing_results_for);
  return buscado !== '' && buscoOtroNombre(pedido, buscado);
}

export function createSerpApi({ apiKey, fetchImpl = fetch, timeoutMs = TIEMPO_POR_BUSQUEDA_MS }: OpcionesSerpApi): BuscadorDeFotos {
  const clave = apiKey.trim();

  async function pedir(consulta: ConsultaDeFotos): Promise<RespuestaSerpApi | null> {
    const parametros = new URLSearchParams({ ...parametrosDe(consulta), api_key: clave });
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), timeoutMs);
    let status: number;
    let cuerpo: RespuestaSerpApi | null = null;
    try {
      const respuesta = await fetchImpl(`${DIRECCION_SERPAPI}?${parametros}`, { redirect: 'error', signal: corte.signal });
      status = respuesta.status;
      if (respuesta.ok) cuerpo = leerSinLaClave(await respuesta.text(), clave);
    } catch {
      // Sin leer el error: su mensaje puede tener la dirección, con la clave.
      status = 0;
    } finally {
      clearTimeout(reloj);
    }
    if (corte.signal.aborted) throw new BuscadorDeFotosError('red', 'SerpApi tardó demasiado.');
    if (status === 0) throw new BuscadorDeFotosError('red', 'No se pudo hablar con SerpApi.');
    if (status < 200 || status > 299) throw errorDeEstado(status);
    return cuerpo;
  }

  return {
    async buscar(consulta) {
      const esDePinterest = consulta.en === 'pinterest';
      const respuesta = await pedir(consulta);
      const estado = respuesta?.search_metadata?.status;
      if (estado === 'Error') throw new BuscadorDeFotosError('proveedor', 'SerpApi no pudo hacer la búsqueda.');
      const lista = esDePinterest ? respuesta?.pins : respuesta?.images_results;
      if (Array.isArray(lista)) {
        const resultados = lista.filter((uno): uno is ResultadoDeSerpApi => typeof uno === 'object' && uno !== null);
        const fotos = resultados.map(esDePinterest ? deUnPin : deGoogle);
        return {
          fotos,
          siguiente: esDePinterest && fotos.length > 0 ? siguienteDe(respuesta) : null,
          corregida: esDePinterest && corrigio(respuesta, consulta.texto),
        };
      }
      const error = respuesta?.error;
      // Sin resultados, Pinterest puede no traer la lista ni decir nada.
      const noHayPines = esDePinterest && estado === 'Success' && !lista && !error;
      if (noHayPines || SIN_RESULTADOS_SERPAPI.test(textoDeSerpApi(error))) return { fotos: [], siguiente: null, corregida: false };
      throw new BuscadorDeFotosError('proveedor', 'SerpApi contestó algo que no se entiende.');
    },
  };
}
