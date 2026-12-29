/**
 * Google Imágenes por SerpApi. La clave viaja en la dirección del pedido, y el `fetch` de Deno escribe la dirección entera
 * en el mensaje de sus errores: acá ningún error original se deja pasar, se encadena ni se anota. Cada falla se escribe de
 * nuevo, sin citar tampoco lo que contestó SerpApi.
 */
import { BuscadorDeFotosError, type BuscadorDeFotos, type ConsultaDeFotos, type FotoEncontrada } from './buscadorDeFotos';

const DIRECCION_SERPAPI = 'https://serpapi.com/search';
/** Por búsqueda, y sin reintentos: cada una cuenta en el cupo del mes. */
const TIEMPO_POR_BUSQUEDA_MS = 12_000;
/** Lo que dice un pedido que salió bien pero no encontró nada. */
const SIN_RESULTADOS_SERPAPI = /hasn.t returned any results/i;

interface RespuestaSerpApi {
  error?: unknown;
  search_metadata?: { status?: unknown };
  images_results?: unknown;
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

function aFotoEncontrada(raw: unknown): FotoEncontrada[] {
  if (typeof raw !== 'object' || raw === null) return [];
  const foto = raw as Record<string, unknown>;
  return [
    {
      titulo: textoDeSerpApi(foto.title),
      paginaUrl: direccionDeSerpApi(foto.link),
      sitio: textoDeSerpApi(foto.source),
      url: direccionDeSerpApi(foto.original),
      miniatura: direccionDeSerpApi(foto.thumbnail),
      ancho: pixelesDeSerpApi(foto.original_width),
      alto: pixelesDeSerpApi(foto.original_height),
      esProducto: foto.is_product === true,
    },
  ];
}

/** Con el servidor exacto y sin otro puerto: "serpapi.com.otro.com" o "otro.com/serpapi.com" no son de ellos. */
function esMiniaturaDeSerpApi(direccion: string): boolean {
  try {
    const { protocol, host } = new URL(direccion);
    return protocol === 'https:' && (host === 'serpapi.com' || host.endsWith('.serpapi.com') || host.endsWith('.gstatic.com'));
  } catch {
    return false;
  }
}

function errorDeEstado(status: number): BuscadorDeFotosError {
  if (status === 401) return new BuscadorDeFotosError('clave', 'SerpApi no aceptó la clave.');
  if (status === 429) return new BuscadorDeFotosError('sin_cupo', 'Se acabaron las búsquedas de SerpApi del mes o de la hora.');
  return new BuscadorDeFotosError('proveedor', `SerpApi respondió ${status}.`);
}

export function createSerpApi({ apiKey, fetchImpl = fetch, timeoutMs = TIEMPO_POR_BUSQUEDA_MS }: OpcionesSerpApi): BuscadorDeFotos {
  async function pedir({ texto, soloVerticales }: ConsultaDeFotos): Promise<RespuestaSerpApi | null> {
    const consulta = new URLSearchParams({
      engine: 'google_images',
      q: texto,
      safe: 'active',
      image_type: 'photo',
      ...(soloVerticales ? { imgar: 't' } : {}),
      api_key: apiKey.trim(),
    });
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), timeoutMs);
    let status: number;
    let cuerpo: RespuestaSerpApi | null = null;
    try {
      const respuesta = await fetchImpl(`${DIRECCION_SERPAPI}?${consulta}`, { redirect: 'error', signal: corte.signal });
      status = respuesta.status;
      if (respuesta.ok) cuerpo = (await respuesta.json().catch(() => null)) as RespuestaSerpApi | null;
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
      const respuesta = await pedir(consulta);
      if (respuesta?.search_metadata?.status === 'Error') throw new BuscadorDeFotosError('proveedor', 'SerpApi no pudo hacer la búsqueda.');
      if (Array.isArray(respuesta?.images_results)) return respuesta.images_results.flatMap(aFotoEncontrada);
      if (SIN_RESULTADOS_SERPAPI.test(textoDeSerpApi(respuesta?.error))) return [];
      throw new BuscadorDeFotosError('proveedor', 'SerpApi contestó algo que no se entiende.');
    },
    esMiniaturaPropia: esMiniaturaDeSerpApi,
  };
}
