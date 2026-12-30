/** Una Wikipedia, una Wikidata y una Commons de mentira para los tests: contestan con la forma de las de verdad. */

interface FotoDePrueba {
  licencia?: string;
  autor?: string;
  licenciaUrl?: string;
  hayQueNombrar?: boolean;
}

export interface PersonaDePrueba {
  id: string;
  nombre: string;
  alias?: string[];
  instagram?: string;
  nacimiento?: string; // "1994-03-10"; con "1994" o "1994-03" la precisión es de año o de mes
  muerte?: string;
  ocupaciones?: string[]; // ids de OCUPACIONES
  genero?: string;
  foto?: FotoDePrueba;
  /** Las líneas que la describen, en Wikipedia y en Wikidata. Sin valor, una que no dice a qué se dedica. */
  descripcion?: string;
  descripcionEn?: string;
  /** El título de su artículo, si no es su nombre: "Rosalía (cantante)". */
  titulo?: string;
  /** Los otros nombres con los que Wikipedia llega a su artículo. */
  redirecciones?: string[];
  sinArticulo?: boolean;
  enIngles?: boolean; // tiene artículo también en inglés
  lecturas?: number; // de su artículo, en cada Wikipedia que lo devuelve. Sin valor, no vienen: a la de verdad le pasa seguido
  esPersona?: boolean;
}

export const OCUPACIONES: Record<string, { es?: string; en: string }> = {
  Q177220: { es: 'cantante', en: 'singer' },
  Q2252262: { es: 'rapero', en: 'rapper' },
  Q33999: { es: 'actor', en: 'actor' },
  Q10798782: { es: 'actor de televisión', en: 'television actor' },
  Q10800557: { es: 'actor de cine', en: 'film actor' },
  Q183945: { es: 'productor discográfico', en: 'record producer' },
  Q937857: { es: 'futbolista', en: 'association football player' },
  Q3665646: { en: 'basketball player' },
  Q4610556: { es: 'modelo', en: 'model' },
  Q3501317: { es: 'diseñador de moda', en: 'fashion designer' },
  Q82955: { es: 'político', en: 'politician' },
  Q189290: { es: 'oficial militar', en: 'military officer' },
  Q131512: { es: 'productor agropecuario', en: 'farmer' },
  Q1639239: { es: 'modelador', en: 'model maker' },
  Q488111: { es: 'actor pornográfico', en: 'pornographic film actor' },
};

export const afirmacion = (value: unknown, rank = 'normal') => ({ rank, mainsnak: { snaktype: 'value', datavalue: { value } } });
export const entidad = (id: string, rank?: string) => afirmacion({ id }, rank);

/** "1994-03-10" → la fecha como la escribe Wikidata. */
export function fecha(texto: string, rank?: string) {
  const [anio, mes = '00', dia = '00'] = texto.split('-');
  const precision = dia !== '00' ? 11 : mes !== '00' ? 10 : 9;
  return afirmacion({ time: `+${anio}-${mes}-${dia}T00:00:00Z`, precision }, rank);
}

const tituloDe = ({ titulo, nombre }: PersonaDePrueba) => titulo ?? nombre;
const archivoDe = (persona: PersonaDePrueba) => `${persona.nombre} foto.jpg`;

function toDescripciones({ nombre, descripcion, descripcionEn }: PersonaDePrueba) {
  const en = descripcionEn === undefined ? {} : { en: { language: 'en', value: descripcionEn } };
  // Como la de verdad: sin una en español, ahí va la de inglés y dice en qué idioma está.
  if (descripcion === undefined && descripcionEn !== undefined) return { es: { language: 'en', value: descripcionEn }, ...en };
  return { es: { language: 'es', value: descripcion ?? `descripción de ${nombre}` }, ...en };
}

function toEntidad(persona: PersonaDePrueba) {
  return {
    id: persona.id,
    labels: { es: { language: 'es', value: persona.nombre }, en: { language: 'en', value: persona.nombre } },
    aliases: { es: (persona.alias ?? []).map((value) => ({ language: 'es', value })) },
    descriptions: toDescripciones(persona),
    sitelinks: {
      ...(persona.sinArticulo ? {} : { eswiki: { site: 'eswiki', title: tituloDe(persona) } }),
      ...(persona.enIngles ? { enwiki: { site: 'enwiki', title: tituloDe(persona) } } : {}),
    },
    claims: {
      P31: [entidad(persona.esPersona === false ? 'Q482994' : 'Q5')],
      P21: [entidad(persona.genero ?? 'Q6581097')],
      ...(persona.nacimiento ? { P569: [fecha(persona.nacimiento)] } : {}),
      ...(persona.muerte ? { P570: [fecha(persona.muerte)] } : {}),
      P106: (persona.ocupaciones ?? ['Q177220']).map((id) => entidad(id)),
      ...(persona.foto ? { P18: [afirmacion(archivoDe(persona))] } : {}),
      ...(persona.instagram ? { P2003: [afirmacion(persona.instagram)] } : {}),
    },
  };
}

function toImagen(persona: PersonaDePrueba) {
  const { licencia, autor, licenciaUrl, hayQueNombrar = true } = persona.foto!;
  const archivo = archivoDe(persona).replace(/ /g, '_');
  const meta = (value: string | undefined) => (value === undefined ? undefined : { value });
  return {
    title: `File:${archivoDe(persona)}`,
    imageinfo: [
      {
        mime: 'image/jpeg',
        url: `https://upload.wikimedia.org/wikipedia/commons/0/00/${archivo}?utm_source=commons`,
        thumburl: `https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/${archivo}/500px-${archivo}?utm_source=commons`,
        descriptionurl: `https://commons.wikimedia.org/wiki/File:${archivo}`,
        extmetadata: {
          Artist: meta(autor),
          LicenseShortName: meta(licencia),
          LicenseUrl: meta(licenciaUrl),
          AttributionRequired: { value: String(hayQueNombrar) },
        },
      },
    ],
  };
}

export interface MundoDePrueba {
  personas: PersonaDePrueba[];
  /** Lo que devuelve la búsqueda de cada Wikipedia, por id. Sin valor: en español todas, en inglés ninguna. */
  es?: string[];
  en?: string[];
  /** Los pedidos que fallan, por sitio ("es.wikipedia.org"). */
  caidos?: string[];
  /** Cuánto tarda en contestar cada sitio, en milisegundos. Sin valor, enseguida. */
  demoras?: Record<string, number>;
}

export interface PedidoDePrueba {
  sitio: string;
  parametros: URLSearchParams;
  headers: Record<string, string>;
  /** Cuándo salió y cuándo terminó, en el orden en que pasaron las cosas. Sin fin = no terminó. */
  inicio: number;
  fin?: number;
  cortado?: boolean;
}

/** Cuántos pedidos hubo que esperar uno detrás del otro: la cadena más larga de los que no se superponen. */
export function pasosSeguidos(pedidos: readonly PedidoDePrueba[]): number {
  let pasos = 0;
  let libre = -1;
  for (const { inicio, fin = Infinity } of [...pedidos].sort((a, b) => (a.fin ?? Infinity) - (b.fin ?? Infinity))) {
    if (inicio <= libre) continue;
    pasos += 1;
    libre = fin;
  }
  return pasos;
}

const dormir = (ms: number, signal: AbortSignal | null | undefined) =>
  new Promise<void>((resolve, reject) => {
    const reloj = setTimeout(resolve, ms);
    const cortar = () => {
      clearTimeout(reloj);
      reject(new DOMException('This operation was aborted', 'AbortError'));
    };
    if (signal?.aborted) cortar();
    signal?.addEventListener('abort', cortar);
  });

export function crearWikimediaDePrueba({ personas, es = personas.map(({ id }) => id), en = [], caidos = [], demoras = {} }: MundoDePrueba) {
  const pedidos: PedidoDePrueba[] = [];
  let momento = 0;
  const porId = new Map(personas.map((persona) => [persona.id, persona]));

  const contestar = (sitio: string, parametros: URLSearchParams): unknown => {
    const ids = parametros.get('ids')?.split('|') ?? [];
    if (sitio === 'www.wikidata.org' && parametros.get('props') === 'labels') {
      return {
        entities: Object.fromEntries(
          ids.map((id) => {
            const { es: enEspanol, en: enIngles } = OCUPACIONES[id];
            // Como la de verdad: sin nombre en español, manda el de otro idioma y dice cuál.
            const labels = { es: { language: enEspanol ? 'es' : 'en', value: enEspanol ?? enIngles }, en: { language: 'en', value: enIngles } };
            return [id, { id, labels }];
          }),
        ),
      };
    }
    if (sitio === 'www.wikidata.org') {
      // Como la de verdad: por un solo id que no existe rechaza el pedido entero, y dice cuál es.
      const falta = ids.find((id) => !porId.has(id));
      if (falta) return { error: { code: 'no-such-entity', info: `Could not find an entity with the ID "${falta}".`, id: falta } };
      return { entities: Object.fromEntries(ids.map((id) => [id, toEntidad(porId.get(id)!)])) };
    }
    if (sitio === 'commons.wikimedia.org') {
      const titulos = parametros.get('titles')!.split('|');
      return { query: { pages: personas.filter((una) => una.foto && titulos.includes(`File:${archivoDe(una)}`)).map(toImagen) } };
    }
    if (parametros.get('prop') === 'extracts') return { query: { pages: [{ extract: `Resumen de ${parametros.get('titles')}.` }] } };
    // La búsqueda contesta desordenada: el orden está en "index".
    const enEspanol = sitio.startsWith('es.');
    const encontrados = (enEspanol ? es : en).map((id) => porId.get(id)!);
    const pages = encontrados.map((persona, index) => ({
      title: tituloDe(persona),
      index: index + 1,
      pageprops: { wikibase_item: persona.id },
      description: enEspanol ? persona.descripcion : persona.descripcionEn,
      ...(persona.lecturas === undefined ? {} : { pageviews: { '2026-12-26': persona.lecturas, '2026-12-27': null } }),
    }));
    const redirects = encontrados.flatMap((persona, i) => (persona.redirecciones ?? []).map((from) => ({ index: i + 1, from, to: tituloDe(persona) })));
    if (pages.length === 0) return { batchcomplete: true };
    return { query: { ...(redirects.length > 0 ? { redirects } : {}), pages: pages.reverse() } };
  };

  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const { hostname, searchParams } = new URL(url);
    const pedido: PedidoDePrueba = { sitio: hostname, parametros: searchParams, headers: { ...(init?.headers as Record<string, string>) }, inicio: ++momento };
    pedidos.push(pedido);
    try {
      if (demoras[hostname]) await dormir(demoras[hostname], init?.signal);
      if (caidos.includes(hostname)) throw new TypeError('fetch failed');
    } catch (error) {
      pedido.cortado = init?.signal?.aborted;
      throw error;
    } finally {
      pedido.fin = ++momento;
    }
    return { ok: true, status: 200, json: async () => contestar(hostname, searchParams) };
  }) as unknown as typeof fetch;

  return { fetchImpl, pedidos };
}
