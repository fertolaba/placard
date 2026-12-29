import { BuscadorDeFotosError } from './buscadorDeFotos';
import { createSerpApi } from './serpApi';

const CLAVE = 'c1a7e5ec2e7a';
const CONSULTA = { texto: '"Bad Bunny" outfit', soloVerticales: true };

const FOTO = {
  position: 1,
  title: ' Bad Bunny outfit ',
  link: 'https://www.pinterest.com/pin/1/',
  source: 'Pinterest',
  original: 'https://i.pinimg.com/originals/año 1.jpg',
  thumbnail: 'https://serpapi.com/searches/abc/images/1.jpeg',
  original_width: 1000,
  original_height: 1500,
  is_product: false,
};
const exito = (images_results: unknown) => ({ search_metadata: { status: 'Success' }, images_results });

type Contestacion = { status?: number; body: unknown } | Error;

/** Un SerpApi de mentira. Un Error es que `fetch` falló. */
function preparar(contestacion: Contestacion, apiKey = CLAVE) {
  const pedidos: { url: URL; init?: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    pedidos.push({ url: new URL(url), init });
    if (contestacion instanceof Error) throw contestacion;
    const { status = 200, body } = contestacion;
    return { ok: status === 200, status, json: async () => (body === undefined ? Promise.reject(new SyntaxError('no es JSON')) : body) };
  }) as unknown as typeof fetch;
  return { buscador: createSerpApi({ apiKey, fetchImpl }), pedidos };
}

const fallar = (contestacion: Contestacion): Promise<BuscadorDeFotosError> =>
  preparar(contestacion)
    .buscador.buscar(CONSULTA)
    .then(
      () => Promise.reject(new Error('Tenía que fallar.')),
      (error: BuscadorDeFotosError) => error,
    );

describe('buscar', () => {
  it('pide una sola vez, a SerpApi y sin seguir redirecciones, con fotos verticales solo si se lo piden', async () => {
    const { buscador, pedidos } = preparar({ body: exito([]) }, ` ${CLAVE}\n`);
    await buscador.buscar(CONSULTA);
    await buscador.buscar({ texto: 'badbunny outfit site:instagram.com', soloVerticales: false });
    expect(pedidos.map(({ url }) => `${url.origin}${url.pathname}`)).toEqual(['https://serpapi.com/search', 'https://serpapi.com/search']);
    expect(Object.fromEntries(pedidos[0].url.searchParams)).toEqual({
      engine: 'google_images',
      q: '"Bad Bunny" outfit',
      safe: 'active',
      image_type: 'photo',
      imgar: 't',
      api_key: CLAVE,
    });
    expect(pedidos[1].url.searchParams.has('imgar')).toBe(false);
    expect(pedidos[1].url.searchParams.get('safe')).toBe('active');
    expect(pedidos[0].init?.redirect).toBe('error');
  });

  it('trae las fotos en orden, con las direcciones bien escritas; lo que falta queda vacío', async () => {
    const { buscador } = preparar({ body: exito([FOTO, { title: 7, original: 'no es una dirección', is_product: true }, null]) });
    expect(await buscador.buscar(CONSULTA)).toEqual([
      {
        titulo: 'Bad Bunny outfit',
        paginaUrl: 'https://www.pinterest.com/pin/1/',
        sitio: 'Pinterest',
        url: 'https://i.pinimg.com/originals/a%C3%B1o%201.jpg',
        miniatura: 'https://serpapi.com/searches/abc/images/1.jpeg',
        ancho: 1000,
        alto: 1500,
        esProducto: false,
      },
      { titulo: '', paginaUrl: '', sitio: '', url: '', miniatura: '', ancho: 0, alto: 0, esProducto: true },
    ]);
  });

  it('que no haya resultados no es una falla', async () => {
    const body = { search_metadata: { status: 'Success' }, error: "Google hasn't returned any results for this query." };
    await expect(preparar({ body }).buscador.buscar(CONSULTA)).resolves.toEqual([]);
  });

  it.each<[string, Contestacion, string]>([
    ['la clave es inválida', { status: 401, body: { error: 'Invalid API key.' } }, 'clave'],
    ['no queda cupo', { status: 429, body: { error: 'Your account has run out of searches.' } }, 'sin_cupo'],
    ['falla el buscador', { status: 503, body: { error: "We couldn't get valid results for this search." } }, 'proveedor'],
    ['la búsqueda terminó mal', { body: { search_metadata: { status: 'Error' }, error: 'Timeout', images_results: [FOTO] } }, 'proveedor'],
    ['contesta algo raro', { body: { search_metadata: { status: 'Success' }, error: 'Otra cosa.' } }, 'proveedor'],
    ['no contesta JSON', { body: undefined }, 'proveedor'],
    ['se cae la red', new TypeError('fetch failed'), 'red'],
  ])('si %s, avisa con su motivo', async (_, contestacion, motivo) => {
    const error = await fallar(contestacion);
    expect(error).toBeInstanceOf(BuscadorDeFotosError);
    expect(error.code).toBe(motivo);
  });

  it('la clave nunca aparece en un error, tampoco si la cita quien falló', async () => {
    const url = `https://serpapi.com/search?engine=google_images&api_key=${CLAVE}`;
    const fallas: Contestacion[] = [
      new TypeError(`error sending request for url (${url})`, { cause: new Error(url) }),
      { status: 401, body: { error: `Invalid API key: ${CLAVE}` } },
      { status: 429, body: { error: `Account ${CLAVE} has run out of searches.` } },
      { status: 500, body: { error: url } },
      { body: { error: url } },
    ];
    for (const falla of fallas) {
      const error = await fallar(falla);
      expect(error).toBeInstanceOf(BuscadorDeFotosError);
      expect(error.cause).toBeUndefined();
      expect(`${error.message} ${error.stack} ${JSON.stringify(error)}`).not.toContain(CLAVE);
      expect(error.message).not.toContain('http');
    }
  });

  it('una búsqueda que se cuelga se corta a los 12 segundos', async () => {
    jest.useFakeTimers();
    try {
      const colgado = ((_: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
      const error = createSerpApi({ apiKey: CLAVE, fetchImpl: colgado })
        .buscar(CONSULTA)
        .catch((motivo: BuscadorDeFotosError) => motivo);
      await jest.advanceTimersByTimeAsync(12_000);
      expect(await error).toMatchObject({ code: 'red' });
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('esMiniaturaPropia', () => {
  const { buscador } = preparar({ body: null });

  it.each([
    'https://serpapi.com/searches/abc/images/1.jpeg',
    'https://cdn.serpapi.com/1.jpeg',
    'https://encrypted-tbn0.gstatic.com/images?q=tbn:abc',
  ])('sí: %s', (url) => expect(buscador.esMiniaturaPropia(url)).toBe(true));

  it.each([
    'http://serpapi.com/1.jpeg',
    'https://serpapi.com.otro.com/1.jpeg',
    'https://otro.com/serpapi.com/1.jpeg',
    'https://otroserpapi.com/1.jpeg',
    'https://gstatic.com.otro.com/1.jpeg',
    'https://otrogstatic.com/1.jpeg',
    'https://serpapi.com@otro.com/1.jpeg',
    'https://serpapi.com:8443/1.jpeg',
    'data:image/jpeg;base64,AAAA',
    '',
  ])('no: %s', (url) => expect(buscador.esMiniaturaPropia(url)).toBe(false));
});
