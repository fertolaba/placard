/**
 * Los pedidos a Wikipedia, Wikidata y Commons: buscar personas y traer lo que hace falta para armar la ficha de una.
 * Quién puede tener ficha lo decide personas.ts; a quién muestra el buscador, rubros.ts; qué foto se puede mostrar,
 * fotoCommons.ts.
 *
 * Una búsqueda son como mucho tres pasos seguidos: las Wikipedias en español y en inglés a la vez, Wikidata y, también a
 * la vez, las fotos con los nombres de las ocupaciones que falten.
 */
import type { FotoReferente, ResultadoReferente } from '../../domain/entities/Referente';
import type { BusquedaDeReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { enPalabras, esElMismoNombre, nombreCoincide } from '../../domain/services/nombreCoincide';
import { MAX_PERSONAS_POR_BUSQUEDA, type PersonaPublica } from './contract';
import { atarA } from './cortes';
import { crearCronometro, type Cronometro } from './cronometro';
import { fotoDeCommons, type ImagenCommons } from './fotoCommons';
import { crearMemoria } from './memoria';
import { archivoDeFoto, idsDeOcupacion, personaPublica, puedeAparecer, type EntidadWikidata, type PersonaRevisada } from './personas';
import { esRubro, leerDescripcion, OCUPACIONES_CONOCIDAS, type LoQueDice, type NombresDeOcupacion } from './rubros';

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

const TIEMPO_POR_PEDIDO_MS = 8_000;
const PAUSA_ANTES_DE_REINTENTAR_MS = 700;
/** Lo que se espera si Wikimedia frena los pedidos (429) sin decir cuánto. Si pide más que esto, no se espera: se avisa. */
const PAUSA_SI_FRENA_MS = 5_000;
/** Los artículos pesan poco; de los que quedan, a Wikidata se le piden solo MAX_PERSONAS_POR_BUSQUEDA. */
const ARTICULOS_POR_BUSQUEDA = 15;
/** Lo que se espera a una Wikipedia si la otra ya encontró a alguien. */
export const ESPERA_OTRA_WIKI_MS = 1_000;
/** En la lista la foto es un extra: si no llegó para entonces, se contesta con los nombres. */
export const ESPERA_FOTOS_MS = 800;
const IDS_POR_PEDIDO = 50; // el tope de Wikidata
const ANCHO_FOTO = 500;
/** De cuántos días se cuentan las lecturas de cada artículo. */
const DIAS_DE_LECTURAS = 30;
const LARGO_RESUMEN = 1200;
// Lo ya buscado se recuerda un rato mientras la función siga viva: borrar una letra o tocar un resultado no repite pedidos.
const RECORDAR_MS = 10 * 60 * 1000;

const WIKIS = ['es', 'en'] as const; // en este orden: si las dos hablan de la misma persona, vale lo que dice la de español
type Wiki = (typeof WIKIS)[number];

export interface OpcionesDeBusqueda {
  /** Al cortarse no sale ningún pedido más, y buscarPersonas falla con el código 'cancelada'. */
  signal?: AbortSignal;
  cronometro?: Cronometro;
}

export interface Wikimedia {
  /**
   * Cantantes y músicos, modelos y actores que se llaman como lo escrito; si no hay ninguno, los de nombre parecido. Son
   * mayores de edad y como mucho MAX_PERSONAS_POR_BUSQUEDA.
   */
  buscarPersonas(texto: string, opciones?: OpcionesDeBusqueda): Promise<BusquedaDeReferentes>;
  /** Una persona por su id, revisada de nuevo; null si no puede tener ficha. Acá entran todas, también los deportistas. */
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
      description?: string;
      extract?: string;
      pageprops?: { wikibase_item?: string };
      pageviews?: Record<string, number | null>; // por día; no viene si Wikipedia no llegó a contarlas
      imageinfo?: ImagenCommons[];
    }[];
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
  };
}

type Fotos = ReadonlyMap<string, FotoReferente | null>;

/** Un artículo que devolvió la búsqueda, con lo que se sabe antes de ir a Wikidata. */
interface Candidato {
  id: string;
  titulos: string[]; // uno por Wikipedia, sin la aclaración: "Rosalía", no "Rosalía (cantante)"
  redirecciones: string[]; // los otros nombres por los que se llegó: un apodo, el nombre de nacimiento
  dice: LoQueDice | null; // su descripción
  lecturas: number | null; // cuánta gente leyó su artículo, sumando las Wikipedias; null = falta el dato de alguna
}

/** Sin un texto en español, Wikidata pone ahí el de otro idioma y dice cuál. */
const enEspanol = (texto: { value?: string; language?: string } | undefined) => (texto?.language?.startsWith('es') ? (texto.value ?? '') : '');

const sinAclaracion = (titulo: string) => titulo.replace(/\s*\([^()]*\)\s*$/, '');
const nombresDe = ({ titulos, redirecciones }: Candidato) => [...titulos, ...redirecciones];
const seLlamaAsi = (nombres: readonly string[], texto: string) => nombres.some((nombre) => nombreCoincide(nombre, texto));
const seLlamaJustoAsi = (nombres: readonly string[], texto: string) => nombres.some((nombre) => esElMismoNombre(nombre, texto));

/** Ordena por el primer criterio que los distinga; si no los distingue ninguno, quedan como estaban. */
function ordenarPor<T>(lista: readonly T[], criterios: (uno: T) => number[]): T[] {
  const comparar = (a: number[], b: number[]) => a.map((valor, i) => valor - b[i]).find((resta) => resta !== 0) ?? 0;
  return [...lista].sort((a, b) => comparar(criterios(a), criterios(b)));
}

/**
 * El criterio para poner antes a los más leídos. Wikipedia a veces manda las lecturas de algunos artículos y no de otros: ahí
 * no se puede comparar, y quedan todos como estaban.
 */
function masLeidos(candidatos: readonly Candidato[]): (uno: Candidato) => number {
  const seSabe = candidatos.every(({ lecturas }) => lecturas !== null);
  return ({ lecturas }) => (seSabe ? -(lecturas ?? 0) : 0);
}

/** Una sola lista, sin repetir a nadie. Los de las dos Wikipedias se intercalan: el primero de cada una va antes que el segundo. */
function juntar(listas: readonly Candidato[][]): Candidato[] {
  const juntos = new Map<string, { candidato: Candidato; lugar: number }>();
  for (const lista of listas) {
    lista.forEach((nuevo, i) => {
      const visto = juntos.get(nuevo.id);
      const candidato = visto && {
        id: nuevo.id,
        titulos: [...visto.candidato.titulos, ...nuevo.titulos],
        redirecciones: [...visto.candidato.redirecciones, ...nuevo.redirecciones],
        dice: visto.candidato.dice ?? nuevo.dice, // si la de español alcanza para saber quién es, vale esa
        lecturas: visto.candidato.lecturas === null || nuevo.lecturas === null ? null : visto.candidato.lecturas + nuevo.lecturas,
      };
      juntos.set(nuevo.id, { candidato: candidato ?? nuevo, lugar: Math.min(visto?.lugar ?? i, i) });
    });
  }
  return ordenarPor([...juntos.values()], ({ lugar }) => [lugar]).map(({ candidato }) => candidato);
}

/**
 * A quiénes pedirle todo a Wikidata, que es lo que más tarda: a los menos posibles. Primero los que se llaman exactamente
 * así, después los que coinciden en parte y al final los parecidos, que son solo para cuando no coincide nadie.
 */
function aQuienesRevisar(candidatos: readonly Candidato[], texto: string): string[] {
  const coincide = (uno: Candidato) => seLlamaAsi(nombresDe(uno), texto);
  const esExacto = (uno: Candidato) => seLlamaJustoAsi(nombresDe(uno), texto);
  // Quien se busca existe, pero es de otro oficio: mostrar parecidos sería contestar otra cosa.
  const esDeOtroOficio = candidatos.some((uno) => (uno.dice === 'deporte' || uno.dice === 'otro') && esExacto(uno));
  const sinParecidos = esDeOtroOficio || candidatos.some((uno) => esRubro(uno.dice) && coincide(uno));
  // Sin una descripción que alcance no se descarta a nadie, pero va después de los que se sabe que sí.
  const quedan = candidatos.filter((uno) => (uno.dice === null || esRubro(uno.dice)) && (!sinParecidos || coincide(uno)));
  const porLecturas = masLeidos(quedan);
  return ordenarPor(quedan, (uno) => [esExacto(uno) ? 0 : coincide(uno) ? 1 : 2, uno.dice === null ? 1 : 0, porLecturas(uno)])
    .slice(0, MAX_PERSONAS_POR_BUSQUEDA)
    .map(({ id }) => id);
}

const ORDEN_DE_RUBROS = ['musica', 'modelo', 'actor'] as const;

/** Todos los nombres con los que se la conoce: también los artísticos y los apodos. */
const todosSusNombres = ({ revisada, candidato }: PersonaEncontrada) => [revisada.nombre, ...revisada.alias, ...nombresDe(candidato)];

/**
 * Nombre exacto (el suyo antes que un apodo) y después los más leídos. Si no se sabe cuánto se lee a todos: música, modelos y
 * actores; a igualdad, quien tiene artículo en los dos idiomas y después quien tiene foto.
 */
function ordenar(personas: readonly PersonaEncontrada[], texto: string): PersonaEncontrada[] {
  const porLecturas = masLeidos(personas.map(({ candidato }) => candidato));
  return ordenarPor(personas, (una) => [
    seLlamaJustoAsi([una.revisada.nombre, ...una.candidato.titulos], texto) ? 0 : seLlamaJustoAsi(todosSusNombres(una), texto) ? 1 : 2,
    porLecturas(una.candidato),
    ORDEN_DE_RUBROS.indexOf(una.busqueda.rubro),
    una.revisada.enDosIdiomas ? 0 : 1,
    una.revisada.archivoFoto === null ? 1 : 0, // si la tiene, aunque hoy no haya llegado: el orden no depende de Commons
  ]);
}

interface PersonaEncontrada {
  revisada: PersonaRevisada;
  busqueda: NonNullable<PersonaRevisada['busqueda']>;
  candidato: Candidato;
}

/** Se cortó la búsqueda porque llegó otra: no es una falla ni vale la pena reintentar. */
export const seCancelo = (error: unknown): boolean => error instanceof WikimediaError && error.code === 'cancelada';

function siSigueEnPie(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new WikimediaError('cancelada', 'Se canceló la búsqueda.');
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
  const ocupaciones = new Map<string, NombresDeOcupacion>(Object.entries(OCUPACIONES_CONOCIDAS));
  const busquedas = crearMemoria<BusquedaDeReferentes>(ahora, RECORDAR_MS);
  // Cada cosa en su memoria: una búsqueda que no esperó las fotos no puede hacer creer que alguien no tiene.
  const revisadas = crearMemoria<PersonaRevisada | null>(ahora, RECORDAR_MS); // null = se revisó y no puede tener ficha
  const fotosVistas = crearMemoria<FotoReferente | null>(ahora, RECORDAR_MS); // por archivo; null = no se puede mostrar
  const agente = agenteWikimedia(opciones.contacto);
  let frenadoHasta = 0; // mientras Wikimedia pide esperar, no se le pide nada más

  function alFrenar(sitio: string, respuesta: Response): WikimediaError {
    const segundos = Number(respuesta.headers?.get?.('retry-after') || NaN);
    const espera = segundos >= 0 ? segundos * 1000 : PAUSA_SI_FRENA_MS;
    frenadoHasta = Math.max(frenadoHasta, ahora().getTime() + espera);
    return new WikimediaError('http_429', `${sitio} pide esperar ${espera / 1000} s.`, espera <= PAUSA_SI_FRENA_MS ? espera : null);
  }

  /** Una pausa que se corta si se cancela la búsqueda. */
  async function pausar(ms: number, signal: AbortSignal | undefined): Promise<void> {
    siSigueEnPie(signal);
    let soltar = () => {};
    const corte = new Promise<unknown>((resolve) => {
      signal?.addEventListener('abort', resolve);
      soltar = () => signal?.removeEventListener('abort', resolve);
    });
    await Promise.race([esperar(ms), corte]).finally(soltar);
    siSigueEnPie(signal);
  }

  async function pedirUnaVez(sitio: string, parametros: Record<string, string>, signal: AbortSignal | undefined): Promise<RespuestaWikimedia> {
    const consulta = new URLSearchParams({ format: 'json', formatversion: '2', ...parametros });
    const corte = new AbortController();
    const soltar = atarA(signal, corte);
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
      siSigueEnPie(signal);
      if (json.error) throw new WikimediaError(json.error.code ?? 'api', `${sitio} rechazó el pedido.`);
      return json;
    } catch (error) {
      siSigueEnPie(signal);
      if (error instanceof WikimediaError) throw error;
      if (corte.signal.aborted) throw new WikimediaError('red', `${sitio} tardó demasiado.`);
      throw new WikimediaError('red', `No se pudo leer ${sitio}.`, PAUSA_ANTES_DE_REINTENTAR_MS);
    } finally {
      clearTimeout(reloj);
      soltar();
    }
  }

  /**
   * Si falla enseguida se prueba una vez más; si tardó demasiado, Wikimedia pide esperar mucho o se canceló, no.
   * `alReintentar` avisa que falló la primera vez, para quien no quiera esperar la segunda.
   */
  async function consultar(
    sitio: string,
    parametros: Record<string, string>,
    signal?: AbortSignal,
    alReintentar?: (error: WikimediaError) => void,
  ): Promise<RespuestaWikimedia> {
    siSigueEnPie(signal);
    const falta = frenadoHasta - ahora().getTime();
    if (falta > PAUSA_SI_FRENA_MS) throw new WikimediaError('http_429', `Wikimedia pidió esperar ${Math.ceil(falta / 1000)} s más.`);
    if (falta > 0) await pausar(falta, signal);
    try {
      return await pedirUnaVez(sitio, parametros, signal);
    } catch (error) {
      if (!(error instanceof WikimediaError) || error.reintentarEnMs === null) throw error;
      alReintentar?.(error);
      await pausar(error.reintentarEnMs, signal);
      return pedirUnaVez(sitio, parametros, signal);
    }
  }

  /** Los artículos que empiezan con lo escrito, del más al menos relevante. Wikipedia perdona algún error de tipeo. */
  async function buscarEnWikipedia(
    wiki: Wiki,
    texto: string,
    signal: AbortSignal,
    alReintentar: (error: WikimediaError) => void,
  ): Promise<Candidato[]> {
    const parametros = {
      action: 'query',
      generator: 'prefixsearch',
      gpssearch: texto,
      gpslimit: String(ARTICULOS_POR_BUSQUEDA),
      gpsnamespace: '0',
      redirects: '1',
      prop: 'pageprops|description|pageviews',
      ppprop: 'wikibase_item',
      pvipdays: String(DIAS_DE_LECTURAS),
    };
    const { query } = await consultar(`${wiki}.wikipedia.org`, parametros, signal, alReintentar);
    return [...(query?.pages ?? [])]
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .flatMap(({ title = '', description = '', pageprops, pageviews }) => {
        if (!pageprops?.wikibase_item) return [];
        const redirecciones = (query?.redirects ?? []).filter(({ to }) => to === title).map(({ from }) => sinAclaracion(from));
        const lecturas = pageviews ? Object.values(pageviews).reduce<number>((suma, delDia) => suma + (delDia ?? 0), 0) : null;
        return [{ id: pageprops.wikibase_item, titulos: [sinAclaracion(title)], redirecciones, dice: leerDescripcion(description), lecturas }];
      });
  }

  /**
   * Los candidatos de las dos Wikipedias, que se consultan a la vez: hay artistas que están en una sola. Si una falla o
   * tarda más de ESPERA_OTRA_WIKI_MS, se sigue con la otra; pero si esa no encontró a nadie, se espera a las dos.
   * `fallo` = con cuál no se contó y por qué.
   */
  async function buscarCandidatos(
    texto: string,
    { signal, cronometro }: { signal?: AbortSignal; cronometro: Cronometro },
  ): Promise<{ candidatos: Candidato[]; fallo: unknown }> {
    const listas = new Map<Wiki, Candidato[]>();
    const fallos = new Map<Wiki, unknown>();
    const corte = new AbortController();
    const soltar = atarA(signal, corte);
    const candidatos = () => juntar(WIKIS.flatMap((wiki) => (listas.has(wiki) ? [listas.get(wiki)!] : [])));
    let reloj: ReturnType<typeof setTimeout> | undefined;
    await new Promise<void>((seguir) => {
      let terminadas = 0;
      let esTarde = false;
      const mirar = () => {
        const noFaltaNinguna = esTarde || WIKIS.every((wiki) => listas.has(wiki) || fallos.has(wiki));
        if (terminadas === WIKIS.length || (noFaltaNinguna && aQuienesRevisar(candidatos(), texto).length > 0)) seguir();
      };
      reloj = setTimeout(() => {
        esTarde = true;
        mirar();
      }, ESPERA_OTRA_WIKI_MS);
      for (const wiki of WIKIS) {
        const alFallar = (error: unknown) => {
          fallos.set(wiki, error);
          mirar();
        };
        void cronometro
          .medir(`wikipedia-${wiki}`, () => buscarEnWikipedia(wiki, texto, corte.signal, alFallar))
          .then((lista) => void listas.set(wiki, lista), alFallar)
          .then(() => {
            terminadas += 1;
            mirar();
          });
      }
    });
    clearTimeout(reloj);
    soltar();
    siSigueEnPie(signal);
    const encontrados = candidatos();
    const sinContestar = WIKIS.find((wiki) => !listas.has(wiki));
    if (sinContestar === undefined) return { candidatos: encontrados, fallo: null };
    corte.abort(); // ya no se la espera
    if (listas.size > 0) cronometro.anotar('sin una Wikipedia');
    return { candidatos: encontrados, fallo: fallos.get(sinContestar) ?? new WikimediaError('red', `${sinContestar}.wikipedia.org tardó demasiado.`) };
  }

  async function traerEntidades(ids: string[], signal?: AbortSignal): Promise<(EntidadWikidata & { id: string })[]> {
    if (ids.length === 0) return [];
    const parametros = {
      action: 'wbgetentities',
      ids: ids.join('|'),
      props: 'claims|labels|aliases|descriptions|sitelinks',
      languages: 'es|en',
      languagefallback: '1',
      sitefilter: 'eswiki|enwiki',
    };
    const { entities } = await consultar('www.wikidata.org', parametros, signal);
    // El id pedido, aunque Wikidata lo haya unido con otro: es el que guarda la app.
    return ids.flatMap((id) => (entities?.[id] ? [{ ...entities[id], id }] : []));
  }

  const faltanOcupaciones = (ids: string[]) => [...new Set(ids)].filter((id) => !ocupaciones.has(id));

  /** Deja en memoria los nombres de estas ocupaciones, en español y en inglés. */
  async function traerOcupaciones(ids: string[], signal?: AbortSignal): Promise<void> {
    const faltan = faltanOcupaciones(ids);
    for (let desde = 0; desde < faltan.length; desde += IDS_POR_PEDIDO) {
      const tanda = faltan.slice(desde, desde + IDS_POR_PEDIDO);
      const parametros = { action: 'wbgetentities', ids: tanda.join('|'), props: 'labels', languages: 'es|en', languagefallback: '1' };
      const { entities } = await consultar('www.wikidata.org', parametros, signal);
      for (const id of tanda) {
        const { es, en } = entities?.[id]?.labels ?? {};
        ocupaciones.set(id, { es: enEspanol(es), en: en?.value ?? '' });
      }
    }
  }

  /** Las fotos de estos archivos en un solo pedido, sin las que ya se vieron. null = no se puede mostrar. */
  async function traerFotos(archivos: string[], signal?: AbortSignal): Promise<Fotos> {
    const fotos = new Map<string, FotoReferente | null>();
    const faltan: string[] = [];
    for (const archivo of new Set(archivos)) {
      const vista = fotosVistas.leer(archivo);
      if (vista === undefined) faltan.push(archivo);
      else fotos.set(archivo, vista);
    }
    if (faltan.length === 0) return fotos;
    const parametros = {
      action: 'query',
      titles: faltan.map((archivo) => `File:${archivo}`).join('|'),
      redirects: '1',
      prop: 'imageinfo',
      iiprop: 'url|extmetadata|mime',
      iiurlwidth: String(ANCHO_FOTO),
      iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|License|AttributionRequired',
    };
    const { query } = await consultar('commons.wikimedia.org', parametros, signal);
    // Commons contesta con sus propios títulos: hay que seguir los cambios (guiones bajos, archivos renombrados).
    const cambios = new Map([...(query?.normalized ?? []), ...(query?.redirects ?? [])].map(({ from, to }) => [from, to]));
    const imagenes = new Map((query?.pages ?? []).map((pagina) => [pagina.title, pagina.imageinfo?.[0]]));
    for (const archivo of faltan) {
      const pedido = `File:${archivo}`;
      const normalizado = cambios.get(pedido) ?? pedido;
      const foto = fotoDeCommons(imagenes.get(cambios.get(normalizado) ?? normalizado));
      fotosVistas.guardar(archivo, foto);
      fotos.set(archivo, foto);
    }
    return fotos;
  }

  /**
   * Las fotos de una lista, que se esperan hasta ESPERA_FOTOS_MS. `espera` nunca falla. Si no llegaron, el pedido sigue
   * solo, ya sin depender de la búsqueda, y quedan en memoria para la próxima.
   */
  function pedirFotosSinDemorar(archivos: string[], signal: AbortSignal | undefined): { espera: Promise<void>; llegaron: () => Fotos | null } {
    let fotos: Fotos | null = null;
    const corte = new AbortController();
    const soltar = atarA(signal, corte);
    const pedido = traerFotos(archivos, corte.signal).then(
      (traidas) => void (fotos = traidas),
      () => undefined, // Commons no contestó: van sin foto
    );
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const tope = new Promise<void>((resolve) => (reloj = setTimeout(resolve, ESPERA_FOTOS_MS)));
    const espera = Promise.race([pedido, tope]).finally(() => {
      clearTimeout(reloj);
      soltar();
    });
    return { espera, llegaron: () => fotos };
  }

  /**
   * Lo que se sabe de cada una, por id; null = no puede tener ficha. A las que ya se revisaron no se las vuelve a pedir:
   * al escribir otra letra suelen ser casi las mismas. `mientras` recibe los archivos de sus fotos, y lo que tarde va a la
   * vez que los nombres de las ocupaciones.
   */
  async function revisar(
    ids: string[],
    { signal, cronometro = crearCronometro() }: OpcionesDeBusqueda = {},
    mientras: (archivos: string[]) => Promise<void> = async () => undefined,
  ): Promise<Map<string, PersonaRevisada | null>> {
    const hoy = ahora();
    const personas = new Map<string, PersonaRevisada | null>();
    for (const id of ids) {
      const conocida = revisadas.leer(id);
      if (conocida !== undefined) personas.set(id, conocida);
    }
    const nuevas = ids.filter((id) => !personas.has(id));
    const entidades = nuevas.length === 0 ? [] : await cronometro.medir('wikidata', () => traerEntidades(nuevas, signal));
    const posibles = entidades.filter((entidad) => puedeAparecer(entidad, hoy));
    const suyas = posibles.flatMap(idsDeOcupacion);
    const archivos = [...personas.values()].map((conocida) => conocida?.archivoFoto).concat(posibles.map(archivoDeFoto));
    await Promise.all([
      faltanOcupaciones(suyas).length === 0 ? undefined : cronometro.medir('ocupaciones', () => traerOcupaciones(suyas, signal)),
      mientras(archivos.flatMap((archivo) => archivo ?? [])),
    ]);
    siSigueEnPie(signal);
    for (const entidad of entidades) {
      const revisada = posibles.includes(entidad) ? personaPublica(entidad, ocupaciones, hoy) : null;
      personas.set(entidad.id, revisada);
      revisadas.guardar(entidad.id, revisada);
    }
    return personas;
  }

  /**
   * Revisa a una persona y busca su foto; null si no puede tener ficha. Si Commons no contesta, falla: la ficha se guarda
   * una sola vez, y sin foto quedaría así para siempre. Todavía no se gastó nada: se puede reintentar.
   */
  async function conocer(id: string): Promise<{ revisada: PersonaRevisada; foto: FotoReferente | null } | null> {
    try {
      const revisada = (await revisar([id])).get(id);
      if (!revisada) return null;
      const { archivoFoto } = revisada;
      return { revisada, foto: archivoFoto === null ? null : ((await traerFotos([archivoFoto])).get(archivoFoto) ?? null) };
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
    async buscarPersonas(texto, { signal, cronometro = crearCronometro() } = {}) {
      siSigueEnPie(signal);
      const clave = enPalabras(texto).join(' ') || texto;
      const yaBuscado = busquedas.leer(clave);
      if (yaBuscado) return yaBuscado;

      const { candidatos, fallo } = await buscarCandidatos(texto, { signal, cronometro });
      let fotos: () => Fotos | null = () => null;
      const revisadas = await revisar(aQuienesRevisar(candidatos, texto), { signal, cronometro }, async (archivos) => {
        if (archivos.length === 0) return void (fotos = () => new Map());
        const pedido = pedirFotosSinDemorar(archivos, signal);
        fotos = pedido.llegaron;
        await cronometro.medir('fotos', () => pedido.espera);
      });

      const encontradas = candidatos.flatMap((candidato): PersonaEncontrada[] => {
        const revisada = revisadas.get(candidato.id);
        return revisada?.busqueda ? [{ revisada, busqueda: revisada.busqueda, candidato }] : [];
      });
      // Se mira de nuevo: recién ahora se saben su nombre y sus alias de Wikidata.
      const coinciden = encontradas.filter((una) => seLlamaAsi(todosSusNombres(una), texto));
      const elegidas = ordenar(coinciden.length > 0 ? coinciden : encontradas, texto);
      if (elegidas.length === 0 && fallo) throw fallo;

      const llegaron = fotos();
      if (!llegaron) cronometro.anotar('sin todas las fotos');
      const resultados = elegidas.map(({ revisada: { id, nombre, archivoFoto }, busqueda: { ocupacion } }): ResultadoReferente => {
        const foto = archivoFoto === null ? null : llegaron?.get(archivoFoto);
        return { id, nombre, ocupacion, fotoUrl: foto?.url ?? null };
      });
      const exactos = elegidas.filter((una) => seLlamaJustoAsi(todosSusNombres(una), texto)).map(({ revisada: { id } }) => id);
      const busqueda = { resultados, exactos, parecidas: coinciden.length === 0 && resultados.length > 0 };
      // A medias no se recuerda: así la próxima vez se prueba de nuevo.
      if (llegaron && !fallo) busquedas.guardar(clave, busqueda);
      return busqueda;
    },

    async getPersona(id) {
      const conocida = await conocer(id);
      if (!conocida) return null;
      const { revisada, foto } = conocida;
      const { nombre, alias, instagram, ocupacion, genero } = revisada;
      return { persona: { id, nombre, alias, instagram, ocupacion, genero, resumenWikipedia: await traerResumen(revisada) }, foto };
    },
  };
}
