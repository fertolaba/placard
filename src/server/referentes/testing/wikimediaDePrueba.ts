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
  sinArticulo?: boolean;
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

const archivoDe = (persona: PersonaDePrueba) => `${persona.nombre} foto.jpg`;

function toEntidad(persona: PersonaDePrueba) {
  return {
    id: persona.id,
    labels: { es: { language: 'es', value: persona.nombre }, en: { language: 'en', value: persona.nombre } },
    aliases: { es: (persona.alias ?? []).map((value) => ({ language: 'es', value })) },
    descriptions: { es: { language: 'es', value: `descripción de ${persona.nombre}` } },
    sitelinks: persona.sinArticulo ? {} : { eswiki: { site: 'eswiki', title: persona.nombre } },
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
}

export interface PedidoDePrueba {
  sitio: string;
  parametros: URLSearchParams;
  headers: Record<string, string>;
}

export function crearWikimediaDePrueba({ personas, es = personas.map(({ id }) => id), en = [], caidos = [] }: MundoDePrueba) {
  const pedidos: PedidoDePrueba[] = [];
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
      const falta = ids.find((id) => !porId.has(id));
      if (falta) return { error: { code: 'no-such-entity', info: `Could not find an entity with the ID "${falta}".` } };
      return { entities: Object.fromEntries(ids.map((id) => [id, toEntidad(porId.get(id)!)])) };
    }
    if (sitio === 'commons.wikimedia.org') {
      const titulos = parametros.get('titles')!.split('|');
      return { query: { pages: personas.filter((una) => una.foto && titulos.includes(`File:${archivoDe(una)}`)).map(toImagen) } };
    }
    if (parametros.get('prop') === 'extracts') return { query: { pages: [{ extract: `Resumen de ${parametros.get('titles')}.` }] } };
    // La búsqueda contesta desordenada: el orden está en "index".
    const encontrados = sitio.startsWith('es.') ? es : en;
    const pages = encontrados.map((id, index) => ({ title: id, index: index + 1, pageprops: { wikibase_item: id } }));
    return pages.length === 0 ? { batchcomplete: true } : { query: { pages: pages.reverse() } };
  };

  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const { hostname, searchParams } = new URL(url);
    pedidos.push({ sitio: hostname, parametros: searchParams, headers: { ...(init?.headers as Record<string, string>) } });
    if (caidos.includes(hostname)) throw new TypeError('fetch failed');
    return { ok: true, status: 200, json: async () => contestar(hostname, searchParams) };
  }) as unknown as typeof fetch;

  return { fetchImpl, pedidos };
}
