/**
 * Los pedidos a Wikipedia, Wikidata y Commons: buscar personas y traer lo que hace falta para armar la ficha de una.
 * Quién puede aparecer lo decide personas.ts; qué foto se puede mostrar, fotoCommons.ts.
 */
import type { FotoReferente, ResultadoReferente } from '../../domain/entities/Referente';
import { MAX_RESULTADOS, type PersonaPublica } from './contract';
import { fotoDeCommons, type ImagenCommons } from './fotoCommons';
import {
  idsDeOcupacion,
  personaPublica,
  puedeAparecer,
  type EntidadWikidata,
  type NombresDeOcupacion,
  type PersonaRevisada,
} from './personas';

const DIRECCION_O_EMAIL = /^(?:https:\/\/[!-~]+|[!-~]+@[!-~]+\.[!-~]+)$/;

/**
 * Cómo se presenta la app ante Wikimedia. A quien deja un contacto (una página o un email) le permite unos 200 pedidos
 * por minuto; a quien no, 10, y con eso el buscador se corta enseguida. El contacto lo elige quien publica la función
 * (secreto WIKIMEDIA_CONTACTO): acá no hay ninguno escrito. Uno que no parece un contacto se ignora.
 */
export function agenteWikimedia(contacto = ''): string {
  const limpio = contacto.trim();
  const valido = DIRECCION_O_EMAIL.test(limpio) && !/[()]/.test(limpio);
  return `Pilchapp/1.0 (${valido ? limpio : 'app de guardarropa'}) Supabase-Edge-Function`;
}

/** Con estas personas en la Wikipedia en español ya no hace falta la Wikipedia en inglés, aunque ninguna coincida del todo. */
const MINIMO_EN_ESPANOL = 3;

const TIEMPO_POR_PEDIDO_MS = 8_000;
const PAUSA_ANTES_DE_REINTENTAR_MS = 700;
/** Lo que se espera si Wikimedia frena los pedidos (429) sin decir cuánto. Si pide más que esto, no se espera: se avisa. */
const PAUSA_SI_FRENA_MS = 5_000;
const ARTICULOS_POR_BUSQUEDA = 15; // cada persona de Wikidata pesa unos 140 KB: no conviene pedir más por tanda
const IDS_POR_PEDIDO = 50; // el tope de Wikidata
const ANCHO_FOTO = 500;
const LARGO_RESUMEN = 1200;
// Lo ya buscado se recuerda un rato mientras la función siga viva: borrar una letra o tocar un resultado no repite pedidos.
const RECORDAR_MS = 10 * 60 * 1000;
const MAX_RECORDADOS = 300;

type Wiki = 'es' | 'en';

export interface Wikimedia {
  /** Personas públicas y mayores de edad que coinciden con lo escrito, como mucho MAX_RESULTADOS. */
  buscarPersonas(texto: string): Promise<ResultadoReferente[]>;
  /** Una persona por su id, revisada de nuevo; null si no es alguien que el buscador muestre. */
  getPersona(id: string): Promise<{ persona: PersonaPublica; foto: FotoReferente | null } | null>;
}

export class WikimediaError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    /** Falló enseguida y por algo del momento: cuánto esperar para probar una vez más. null = no vale la pena. */
    public readonly reintentarEnMs: number | null = null,
  ) {
    super(message);
    this.name = 'WikimediaError';
  }
}

interface RespuestaWikimedia {
  error?: { code?: string; info?: string };
  entities?: Record<string, EntidadWikidata>;
  query?: {
    pages?: {
      title?: string;
      index?: number;
      extract?: string;
      pageprops?: { wikibase_item?: string };
      imageinfo?: ImagenCommons[];
    }[];
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
  };
}

/** Una memoria chica que se vence. Al llenarse, olvida lo más viejo. */
function crearMemoria<T>(ahora: () => Date) {
  const recordados = new Map<string, { valor: T; vence: number }>();
  return {
    leer(clave: string): T | undefined {
      const recordado = recordados.get(clave);
      return recordado && recordado.vence > ahora().getTime() ? recordado.valor : undefined;
    },
    guardar(clave: string, valor: T): void {
      recordados.delete(clave);
      recordados.set(clave, { valor, vence: ahora().getTime() + RECORDAR_MS });
      const [masViejo] = recordados.keys();
      if (recordados.size > MAX_RECORDADOS) recordados.delete(masViejo);
    },
  };
}

const enPalabras = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((palabra) => palabra !== '');

/** Si cada palabra escrita es el comienzo de alguna del nombre: "bad bun" y "bunny" van con "Bad Bunny". */
export function nombreCoincide(nombre: string, texto: string): boolean {
  const delNombre = enPalabras(nombre);
  return enPalabras(texto).every((escrita) => delNombre.some((palabra) => palabra.startsWith(escrita)));
}

export interface OpcionesWikimedia {
  /** Una página o un email para que Wikimedia pueda avisar si algo anda mal (ver agenteWikimedia). */
  contacto?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export function createWikimedia(opciones: OpcionesWikimedia = {}): Wikimedia {
  const pedir = opciones.fetchImpl ?? fetch;
  const ahora = opciones.now ?? (() => new Date());
  const esperar = opciones.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  // Los nombres de las ocupaciones casi no cambian: se guardan mientras la función siga viva.
  const ocupaciones = new Map<string, NombresDeOcupacion>();
  const busquedas = crearMemoria<ResultadoReferente[]>(ahora);
  const conocidas = crearMemoria<{ revisada: PersonaRevisada; foto: FotoReferente | null }>(ahora);
  const agente = agenteWikimedia(opciones.contacto);
  let frenadoHasta = 0; // mientras Wikimedia pide esperar, no se le pide nada más

  function alFrenar(sitio: string, respuesta: Response): WikimediaError {
    const segundos = Number(respuesta.headers?.get?.('retry-after') || NaN);
    const espera = segundos >= 0 ? segundos * 1000 : PAUSA_SI_FRENA_MS;
    frenadoHasta = Math.max(frenadoHasta, ahora().getTime() + espera);
    return new WikimediaError('http_429', `${sitio} pide esperar ${espera / 1000} s.`, espera <= PAUSA_SI_FRENA_MS ? espera : null);
  }

  async function pedirUnaVez(sitio: string, parametros: Record<string, string>): Promise<RespuestaWikimedia> {
    const consulta = new URLSearchParams({ format: 'json', formatversion: '2', ...parametros });
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), opciones.timeoutMs ?? TIEMPO_POR_PEDIDO_MS);
    try {
      const respuesta = await pedir(`https://${sitio}/w/api.php?${consulta}`, {
        headers: { 'User-Agent': agente, Accept: 'application/json' },
        signal: corte.signal,
      });
      if (respuesta.status === 429) throw alFrenar(sitio, respuesta);
      if (!respuesta.ok) {
        const reintentar = respuesta.status >= 500 ? PAUSA_ANTES_DE_REINTENTAR_MS : null;
        throw new WikimediaError(`http_${respuesta.status}`, `${sitio} respondió ${respuesta.status}.`, reintentar);
      }
      const json = (await respuesta.json()) as RespuestaWikimedia;
      if (json.error) throw new WikimediaError(json.error.code ?? 'api', `${sitio} rechazó el pedido.`);
      return json;
    } catch (error) {
      if (error instanceof WikimediaError) throw error;
      if (corte.signal.aborted) throw new WikimediaError('red', `${sitio} tardó demasiado.`);
      throw new WikimediaError('red', `No se pudo leer ${sitio}.`, PAUSA_ANTES_DE_REINTENTAR_MS);
    } finally {
      clearTimeout(reloj);
    }
  }

  /** Si falla enseguida se prueba una vez más; si tardó demasiado o Wikimedia pide esperar mucho, no. */
  async function consultar(sitio: string, parametros: Record<string, string>): Promise<RespuestaWikimedia> {
    const falta = frenadoHasta - ahora().getTime();
    if (falta > PAUSA_SI_FRENA_MS) throw new WikimediaError('http_429', `Wikimedia pidió esperar ${Math.ceil(falta / 1000)} s más.`);
    if (falta > 0) await esperar(falta);
    try {
      return await pedirUnaVez(sitio, parametros);
    } catch (error) {
      if (!(error instanceof WikimediaError) || error.reintentarEnMs === null) throw error;
      await esperar(error.reintentarEnMs);
      return pedirUnaVez(sitio, parametros);
    }
  }

  /** Los ids de Wikidata de los artículos que empiezan con lo escrito, del más al menos relevante. */
  async function idsPorPrefijo(wiki: Wiki, texto: string): Promise<string[]> {
    const { query } = await consultar(`${wiki}.wikipedia.org`, {
      action: 'query',
      generator: 'prefixsearch',
      gpssearch: texto,
      gpslimit: String(ARTICULOS_POR_BUSQUEDA),
      gpsnamespace: '0',
      redirects: '1',
      prop: 'pageprops',
      ppprop: 'wikibase_item',
    });
    const ids = [...(query?.pages ?? [])]
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .flatMap((pagina) => pagina.pageprops?.wikibase_item ?? []);
    return [...new Set(ids)];
  }

  async function traerEntidades(ids: string[]): Promise<EntidadWikidata[]> {
    if (ids.length === 0) return [];
    const { entities } = await consultar('www.wikidata.org', {
      action: 'wbgetentities',
      ids: ids.join('|'),
      props: 'claims|labels|aliases|descriptions|sitelinks',
      languages: 'es|en',
      languagefallback: '1',
      sitefilter: 'eswiki|enwiki',
    });
    // El id pedido, aunque Wikidata lo haya unido con otro: es el que guarda la app.
    return ids.flatMap((id) => (entities?.[id] ? [{ ...entities[id], id }] : []));
  }

  /** Deja en memoria los nombres de estas ocupaciones, en español y en inglés. */
  async function traerOcupaciones(ids: string[]): Promise<void> {
    const faltan = [...new Set(ids)].filter((id) => !ocupaciones.has(id));
    for (let desde = 0; desde < faltan.length; desde += IDS_POR_PEDIDO) {
      const tanda = faltan.slice(desde, desde + IDS_POR_PEDIDO);
      const { entities } = await consultar('www.wikidata.org', {
        action: 'wbgetentities',
        ids: tanda.join('|'),
        props: 'labels',
        languages: 'es|en',
        languagefallback: '1',
      });
      for (const id of tanda) {
        const { es, en } = entities?.[id]?.labels ?? {};
        // Sin nombre en español, Wikidata pone ahí el de otro idioma.
        ocupaciones.set(id, { es: es?.language?.startsWith('es') ? (es.value ?? '') : '', en: en?.value ?? '' });
      }
    }
  }

  async function traerPersonas(ids: string[]): Promise<PersonaRevisada[]> {
    const hoy = ahora();
    const entidades = (await traerEntidades(ids)).filter((entidad) => puedeAparecer(entidad, hoy));
    await traerOcupaciones(entidades.flatMap(idsDeOcupacion));
    return entidades.flatMap((entidad) => personaPublica(entidad, ocupaciones, hoy) ?? []);
  }

  /** Las fotos de varias personas en un solo pedido, por nombre de archivo. */
  async function traerFotos(personas: PersonaRevisada[]): Promise<Map<string, FotoReferente>> {
    const archivos = [...new Set(personas.flatMap((persona) => persona.archivoFoto ?? []))];
    const fotos = new Map<string, FotoReferente>();
    if (archivos.length === 0) return fotos;
    const { query } = await consultar('commons.wikimedia.org', {
      action: 'query',
      titles: archivos.map((archivo) => `File:${archivo}`).join('|'),
      redirects: '1',
      prop: 'imageinfo',
      iiprop: 'url|extmetadata|mime',
      iiurlwidth: String(ANCHO_FOTO),
      iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|License|AttributionRequired',
    });
    // Commons contesta con sus propios títulos: hay que seguir los cambios (guiones bajos, archivos renombrados).
    const cambios = new Map([...(query?.normalized ?? []), ...(query?.redirects ?? [])].map(({ from, to }) => [from, to]));
    const imagenes = new Map((query?.pages ?? []).map((pagina) => [pagina.title, pagina.imageinfo?.[0]]));
    for (const archivo of archivos) {
      const pedido = `File:${archivo}`;
      const normalizado = cambios.get(pedido) ?? pedido;
      const foto = fotoDeCommons(imagenes.get(cambios.get(normalizado) ?? normalizado));
      if (foto) fotos.set(archivo, foto);
    }
    return fotos;
  }

  /**
   * Revisa a una persona y busca su foto; null si no es alguien que el buscador muestre. Si Commons no contesta, falla:
   * la ficha se guarda una sola vez, y sin foto quedaría así para siempre. Todavía no se gastó nada: se puede reintentar.
   */
  async function conocer(id: string): Promise<{ revisada: PersonaRevisada; foto: FotoReferente | null } | null> {
    try {
      const [revisada] = await traerPersonas([id]);
      if (!revisada) return null;
      const fotos = await traerFotos([revisada]);
      const conocida = { revisada, foto: (revisada.archivoFoto !== null && fotos.get(revisada.archivoFoto)) || null };
      conocidas.guardar(id, conocida);
      return conocida;
    } catch (error) {
      if (error instanceof WikimediaError && error.code === 'no-such-entity') return null;
      throw error;
    }
  }

  /** El comienzo de su artículo; si Wikipedia no contesta, la línea que lo describe en Wikidata. */
  async function traerResumen({ articulo, descripcion }: PersonaRevisada): Promise<string> {
    try {
      const { query } = await consultar(`${articulo.wiki}.wikipedia.org`, {
        action: 'query',
        prop: 'extracts',
        exintro: '1',
        explaintext: '1',
        exchars: String(LARGO_RESUMEN),
        redirects: '1',
        titles: articulo.titulo,
      });
      return query?.pages?.[0]?.extract?.trim() || descripcion;
    } catch {
      return descripcion;
    }
  }

  return {
    async buscarPersonas(texto) {
      const clave = enPalabras(texto).join(' ');
      const yaBuscado = busquedas.leer(clave);
      if (yaBuscado) return yaBuscado;

      const personas: PersonaRevisada[] = [];
      const vistos = new Set<string>();
      let fallo: unknown = null;
      for (const wiki of ['es', 'en'] as const) {
        // El inglés es el respaldo: si en español ya está quien se busca, no se gastan más pedidos.
        if (personas.length >= MINIMO_EN_ESPANOL || personas.some(({ nombre }) => nombreCoincide(nombre, texto))) break;
        try {
          const nuevos = (await idsPorPrefijo(wiki, texto)).filter((id) => !vistos.has(id));
          nuevos.forEach((id) => vistos.add(id));
          personas.push(...(await traerPersonas(nuevos)));
        } catch (error) {
          fallo = error; // con lo que haya dado el otro idioma alcanza
        }
      }
      if (personas.length === 0 && fallo) throw fallo;

      const elegidas = personas.slice(0, MAX_RESULTADOS);
      // En la lista la foto es un extra: si Commons no contesta, van sin foto y no se recuerda, así la próxima se vuelve a probar.
      const fotos = await traerFotos(elegidas).catch(() => null);
      const resultados = elegidas.map((revisada): ResultadoReferente => {
        const foto = (revisada.archivoFoto !== null && fotos?.get(revisada.archivoFoto)) || null;
        if (fotos) conocidas.guardar(revisada.id, { revisada, foto });
        return { id: revisada.id, nombre: revisada.nombre, ocupacion: revisada.ocupacion, fotoUrl: foto?.url ?? null };
      });
      if (fotos && !fallo) busquedas.guardar(clave, resultados);
      return resultados;
    },

    async getPersona(id) {
      const conocida = conocidas.leer(id) ?? (await conocer(id));
      if (!conocida) return null;
      const { revisada, foto } = conocida;
      const { nombre, alias, instagram, ocupacion, genero } = revisada;
      return { persona: { id, nombre, alias, instagram, ocupacion, genero, resumenWikipedia: await traerResumen(revisada) }, foto };
    },
  };
}
