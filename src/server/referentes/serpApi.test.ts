import { MAX_LARGO_URL_LOOK } from '../../domain/entities/Referente';
import { BuscadorDeFotosError, type ConsultaDeFotos } from './buscadorDeFotos';
import { createSerpApi, esMiniaturaDeSerpApi } from './serpApi';

const CLAVE = 'c1a7e5ec2e7a';
const EN_PINTEREST = { en: 'pinterest', texto: 'Bad Bunny outfits' } as const;
const EN_GOOGLE = { en: 'google', texto: '"Bad Bunny" outfit' } as const;

const PIN = {
  pin_id: '1',
  pin_link: 'https://www.pinterest.com/pin/1/',
  title: ' Bad Bunny outfit ',
  description: 'En Puerto Rico',
  alt_text: 'a man in a red jacket',
  link: 'https://www.gq.com/story/bad-bunny',
  source: 'gq.com',
  thumbnail: 'https://i.pinimg.com/236x/ab/cd/ef/1.jpg',
  original: 'https://i.pinimg.com/originals/ab/cd/ef/año 1.jpg',
  original_width: 1000,
  original_height: 1500,
  pinner: { name: 'Ana', username: 'ana' },
  board: { board_id: '9', name: 'Bad Bunny looks', link: 'https://www.pinterest.com/ana/looks/', pins: 40 },
};
const RESULTADO = {
  position: 1,
  title: 'Bad Bunny outfit',
  link: 'https://www.gq.com/story/1',
  source: 'GQ',
  original: 'https://media.gq.com/1.jpg',
  thumbnail: 'https://serpapi.com/searches/abc/images/1.jpeg',
  original_width: 1000,
  original_height: 1500,
  is_product: false,
};
const EXITO = { search_metadata: { status: 'Success' } };
const conPins = (...pins: unknown[]) => ({ body: { ...EXITO, pins } });

type Contestacion = { status?: number; body: unknown } | Error;

/** Un SerpApi de mentira. Un Error es que `fetch` falló; un cuerpo que es un texto va tal cual. */
function preparar(contestacion: Contestacion, apiKey = CLAVE) {
  const pedidos: { url: URL; init?: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    pedidos.push({ url: new URL(url), init });
    if (contestacion instanceof Error) throw contestacion;
    const { status = 200, body } = contestacion;
    return { ok: status === 200, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
  }) as unknown as typeof fetch;
  return { buscador: createSerpApi({ apiKey, fetchImpl }), pedidos };
}

const buscar = (contestacion: Contestacion, consulta: ConsultaDeFotos = EN_PINTEREST) => preparar(contestacion).buscador.buscar(consulta);
const unPin = async (cambios: object) => (await buscar(conPins({ ...PIN, ...cambios }))).fotos[0];
const fallar = (contestacion: Contestacion, consulta: ConsultaDeFotos): Promise<BuscadorDeFotosError> =>
  buscar(contestacion, consulta).then(
    () => Promise.reject(new Error('Tenía que fallar.')),
    (error: BuscadorDeFotosError) => error,
  );

describe('lo que se pide', () => {
  const parametros = async (consulta: ConsultaDeFotos) => {
    const { buscador, pedidos } = preparar({ body: { ...EXITO, pins: [], images_results: [] } }, ` ${CLAVE}\n`);
    await buscador.buscar(consulta);
    expect(pedidos).toHaveLength(1);
    const [{ url, init }] = pedidos;
    expect(`${url.origin}${url.pathname}`).toBe('https://serpapi.com/search');
    expect(init?.redirect).toBe('error');
    return Object.fromEntries(url.searchParams);
  };

  it('Pinterest: pines, sin los de IA; la página 2 repite todo y suma lo que devolvió la primera', async () => {
    const primera = { engine: 'pinterest', q: 'Bad Bunny outfits', type: 'pins', less_ai: 'true', api_key: CLAVE };
    expect(await parametros(EN_PINTEREST)).toEqual(primera);
    expect(await parametros({ ...EN_PINTEREST, siguiente: 'Y2JV+/==' })).toEqual({ ...primera, next_page_token: 'Y2JV+/==' });
  });

  it('Google: con el filtro de contenido y solo fotos verticales', async () => {
    expect(await parametros(EN_GOOGLE)).toEqual({
      engine: 'google_images',
      q: '"Bad Bunny" outfit',
      safe: 'active',
      image_type: 'photo',
      imgar: 't',
      api_key: CLAVE,
    });
  });
});

describe('los pines', () => {
  it('vienen en orden, con todos sus textos y las direcciones bien escritas; lo que falta queda vacío', async () => {
    const { fotos } = await buscar(conPins(PIN, { title: null, original: 'no es una dirección', board: null }, null, 'x'));
    expect(fotos).toEqual([
      {
        titulo: 'Bad Bunny outfit',
        descripcion: 'En Puerto Rico',
        alternativo: 'a man in a red jacket',
        tablero: 'Bad Bunny looks',
        paginaUrl: 'https://www.pinterest.com/pin/1/',
        sitio: 'Pinterest',
        url: 'https://i.pinimg.com/originals/ab/cd/ef/a%C3%B1o%201.jpg',
        miniatura: 'https://i.pinimg.com/236x/ab/cd/ef/1.jpg',
        ancho: 1000,
        alto: 1500,
        esProducto: false,
        esVideo: false,
      },
      {
        titulo: '',
        descripcion: '',
        alternativo: '',
        tablero: '',
        paginaUrl: '',
        sitio: 'Pinterest',
        url: '',
        miniatura: '',
        ancho: 0,
        alto: 0,
        esProducto: false,
        esVideo: false,
      },
    ]);
  });

  it.each<[string, object, string]>([
    ['el pin', {}, PIN.pin_link],
    ['si falta, la página a la que lleva', { pin_link: undefined }, PIN.link],
    ['si no es segura, la que sigue', { pin_link: 'http://www.pinterest.com/pin/1/' }, PIN.link],
    ['si no hay ninguna, el tablero donde está', { pin_link: undefined, link: undefined }, PIN.board.link],
    ['si tampoco hay tablero, la foto', { pin_link: '', link: 'http://blog.com/1', board: null }, 'https://i.pinimg.com/originals/ab/cd/ef/a%C3%B1o%201.jpg'],
    ['si es larguísima, tampoco', { pin_link: null, link: `https://blog.com/${'a'.repeat(MAX_LARGO_URL_LOOK)}`, board: {} }, 'https://i.pinimg.com/originals/ab/cd/ef/a%C3%B1o%201.jpg'],
  ])('"Ver original" abre %s', async (_, cambios, paginaUrl) => {
    expect(await unPin(cambios)).toMatchObject({ paginaUrl, sitio: 'Pinterest' });
  });

  it('se sabe cuáles tienen precio y cuáles son videos', async () => {
    expect(await unPin({ price: '$249.99', extracted_price: 249.99 })).toMatchObject({ esProducto: true, esVideo: false });
    expect(await unPin({ extracted_price: 249.99 })).toMatchObject({ esProducto: true });
    expect(await unPin({ price: '', extracted_price: null, video: null })).toMatchObject({ esProducto: false, esVideo: false });
    expect(await unPin({ video: { link: 'https://v.pinimg.com/1.m3u8', duration: '0:54' } })).toMatchObject({ esProducto: false, esVideo: true });
  });

  it('solo cuentan los pines: ni los productos en venta ni los tableros', async () => {
    const body = { ...EXITO, pins: [PIN], shopping_results: [PIN, PIN], featured_boards: [{ name: 'x' }], images_results: [RESULTADO] };
    expect((await buscar({ body })).fotos).toHaveLength(1);
  });

  it('dicen con qué se pide la página siguiente; vacío, nulo, ausente, raro o larguísimo = no hay más', async () => {
    const siguienteCon = async (serpapi_pagination: unknown, pins: unknown[] = [PIN]) => (await buscar({ body: { ...EXITO, pins, serpapi_pagination } })).siguiente;
    expect(await siguienteCon({ next_page_token: 'Y2JV', next: 'https://serpapi.com/search.json?x' })).toBe('Y2JV');
    for (const nada of [undefined, null, {}, 'x', { next_page_token: '' }, { next_page_token: null }, { next_page_token: 7 }, { next_page_token: 'x'.repeat(6_001) }]) {
      expect(await siguienteCon(nada)).toBeNull();
    }
    expect(await siguienteCon({ next_page_token: 'Y2JV' }, [])).toBeNull(); // después de una vacía no hay nada
  });

  it.each<[string, unknown, boolean]>([
    ['cambió el nombre', 'bad bunnies outfits', true],
    ['le sacó una parte', 'bad outfits', true],
    ['es el mismo nombre', 'bad  búnny Outfit', false],
    ['no lo dice', undefined, false],
    ['es algo raro', { q: 1 }, false],
  ])('avisan si Pinterest buscó otra cosa: %s', async (_, showing_results_for, corregida) => {
    const pagina = await buscar({ body: { ...EXITO, search_information: { showing_results_for }, pins: [PIN] } });
    expect(pagina).toMatchObject({ corregida, fotos: [{ titulo: 'Bad Bunny outfit' }] });
  });
});

it('las fotos de Google vienen con su sitio y sin los textos de un pin; no tienen página siguiente', async () => {
  const body = { ...EXITO, images_results: [RESULTADO, { title: 7, is_product: true }, null], pins: [PIN], serpapi_pagination: { next_page_token: 'x' } };
  expect(await buscar({ body }, EN_GOOGLE)).toEqual({
    fotos: [
      {
        titulo: 'Bad Bunny outfit',
        descripcion: '',
        alternativo: '',
        tablero: '',
        paginaUrl: 'https://www.gq.com/story/1',
        sitio: 'GQ',
        url: 'https://media.gq.com/1.jpg',
        miniatura: 'https://serpapi.com/searches/abc/images/1.jpeg',
        ancho: 1000,
        alto: 1500,
        esProducto: false,
        esVideo: false,
      },
      expect.objectContaining({ titulo: '', url: '', paginaUrl: '', esProducto: true }),
    ],
    siguiente: null,
    corregida: false,
  });
});

describe('que no haya resultados no es una falla', () => {
  it.each<[string, ConsultaDeFotos, object]>([
    ['Google lo dice', EN_GOOGLE, { ...EXITO, error: "Google hasn't returned any results for this query." }],
    ['Pinterest lo dice', EN_PINTEREST, { ...EXITO, error: "Pinterest hasn't returned any results for this query." }],
    ['Pinterest no trae la lista', EN_PINTEREST, { ...EXITO, search_information: { results_state: 'Fully empty' } }],
    ['Pinterest la trae vacía', EN_PINTEREST, { ...EXITO, pins: [] }],
  ])('%s', async (_, consulta, body) => {
    await expect(buscar({ body }, consulta)).resolves.toEqual({ fotos: [], siguiente: null, corregida: false });
  });
});

describe.each<[string, ConsultaDeFotos, string]>([
  ['Pinterest', EN_PINTEREST, 'pins'],
  ['Google', EN_GOOGLE, 'images_results'],
])('si falla %s', (_, consulta, lista) => {
  it.each<[string, Contestacion, string]>([
    ['la clave es inválida', { status: 401, body: { error: 'Invalid API key.' } }, 'clave'],
    ['no queda cupo', { status: 429, body: { error: 'Your account has run out of searches.' } }, 'sin_cupo'],
    ['no acepta lo que se le pidió', { status: 400, body: { error: 'Unsupported token.' } }, 'proveedor'],
    ['tiene un problema suyo', { status: 503, body: { error: "We couldn't get valid results for this search." } }, 'red'],
    ['la búsqueda terminó mal', { body: { search_metadata: { status: 'Error' }, error: 'Timeout', [lista]: [PIN] } }, 'proveedor'],
    ['trae otro error', { body: { ...EXITO, error: 'Otra cosa.' } }, 'proveedor'],
    ['contesta algo raro', { body: { ...EXITO, [lista]: { raro: true } } }, 'proveedor'],
    ['no dice cómo salió', { body: {} }, 'proveedor'],
    ['contesta null', { body: null }, 'proveedor'],
    ['no contesta JSON', { body: '<html>' }, 'proveedor'],
    ['se cae la red', new TypeError('fetch failed'), 'red'],
  ])('porque %s, avisa con su motivo', async (_caso, contestacion, motivo) => {
    const error = await fallar(contestacion, consulta);
    expect(error).toBeInstanceOf(BuscadorDeFotosError);
    expect(error.code).toBe(motivo);
  });

  it('la clave nunca aparece en el error, tampoco si la cita quien falló', async () => {
    const url = `https://serpapi.com/search?engine=pinterest&api_key=${CLAVE}`;
    const fallas: Contestacion[] = [
      new TypeError(`error sending request for url (${url})`, { cause: new Error(url) }),
      { status: 401, body: { error: `Invalid API key: ${CLAVE}` } },
      { status: 429, body: { error: `Account ${CLAVE} has run out of searches.` } },
      { status: 500, body: { error: url } },
      { body: { error: url } },
      { body: `<html>${url}` },
    ];
    for (const falla of fallas) {
      const error = await fallar(falla, consulta);
      expect(error).toBeInstanceOf(BuscadorDeFotosError);
      expect(error.cause).toBeUndefined();
      expect(`${error.message} ${error.stack} ${JSON.stringify(error)}`).not.toContain(CLAVE);
      expect(error.message).not.toContain('http');
    }
  });

  it('si contesta bien pero cita la clave, no pasa de acá', async () => {
    const url = `https://serpapi.com/search.json?api_key=${CLAVE}&q=x`;
    const conClave = { ...PIN, title: url, description: CLAVE, alt_text: CLAVE, board: { name: CLAVE }, pin_link: url, link: url, source: url, thumbnail: url, original: url };
    const body = { ...EXITO, search_metadata: { status: 'Success', json_endpoint: url }, [lista]: [conClave], serpapi_pagination: { next: url, next_page_token: `a${CLAVE}b` } };
    const pagina = await buscar({ body }, consulta);
    expect(pagina.fotos).toHaveLength(1);
    expect(JSON.stringify(pagina)).not.toContain(CLAVE);
  });

  it('porque se cuelga, se corta a los 8 segundos: tiene que quedar tiempo para otra', async () => {
    jest.useFakeTimers();
    try {
      const colgado = ((_url: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
      const error = createSerpApi({ apiKey: CLAVE, fetchImpl: colgado })
        .buscar(consulta)
        .catch((motivo: BuscadorDeFotosError) => motivo);
      await jest.advanceTimersByTimeAsync(8_000);
      expect(await error).toMatchObject({ code: 'red' });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('esMiniaturaDeSerpApi', () => {
  it.each([
    'https://serpapi.com/searches/abc/images/1.jpeg',
    'https://cdn.serpapi.com/1.jpeg',
    'https://encrypted-tbn0.gstatic.com/images?q=tbn:abc',
    'https://i.pinimg.com/236x/ab/cd/ef/1.jpg',
  ])('sí: %s', (url) => expect(esMiniaturaDeSerpApi(url)).toBe(true));

  it.each([
    'http://serpapi.com/1.jpeg',
    'https://serpapi.com.otro.com/1.jpeg',
    'https://otro.com/serpapi.com/1.jpeg',
    'https://otroserpapi.com/1.jpeg',
    'https://gstatic.com.otro.com/1.jpeg',
    'https://otrogstatic.com/1.jpeg',
    'https://serpapi.com@otro.com/1.jpeg',
    'https://serpapi.com:8443/1.jpeg',
    'http://i.pinimg.com/236x/1.jpg',
    'https://i.pinimg.com.otro.com/236x/1.jpg',
    'https://otro.com/i.pinimg.com/1.jpg',
    'https://i.pinimg.com@otro.com/1.jpg',
    'https://i.pinimg.com:8443/1.jpg',
    'https://a.i.pinimg.com/1.jpg',
    'https://xi.pinimg.com/1.jpg',
    'https://v.pinimg.com/1.jpg',
    'https://pinimg.com/1.jpg',
    'https://www.pinterest.com/1.jpg',
    'data:image/jpeg;base64,AAAA',
    '',
  ])('no: %s', (url) => expect(esMiniaturaDeSerpApi(url)).toBe(false));
});
