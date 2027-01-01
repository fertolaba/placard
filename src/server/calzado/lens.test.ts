import { createLens, LensError } from './lens';

const CLAVE = 'c1a7e5ec2e7a';
const LINK = 'https://nube.supabase.co/storage/v1/object/sign/garment-photos/ana/1.jpg?token=firma';
const EXITO = { search_metadata: { status: 'Success' } };

/** Un SerpApi de mentira. Un Error es que `fetch` falló; un texto va tal cual. */
function preparar(contestacion: { status?: number; body?: unknown } | Error) {
  const pedidos: { url: URL; init?: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    pedidos.push({ url: new URL(url), init });
    if (contestacion instanceof Error) throw contestacion;
    const { status = 200, body } = contestacion;
    return { ok: status === 200, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
  }) as unknown as typeof fetch;
  return { lens: createLens({ apiKey: ` ${CLAVE}\n`, fetchImpl }), pedidos };
}

const buscar = (body: unknown) => preparar({ body }).lens.buscar(LINK, 1_000);
const falla = (tarea: Promise<unknown>): Promise<LensError> =>
  tarea.then(
    () => Promise.reject(new Error('Tenía que fallar.')),
    (error: LensError) => error,
  );

describe('buscar una foto', () => {
  it('pide las coincidencias visuales, en inglés y sin seguir redirecciones', async () => {
    const { lens, pedidos } = preparar({ body: { ...EXITO, visual_matches: [] } });
    await expect(lens.buscar(LINK, 1_000)).resolves.toEqual([]);
    const [{ url, init }] = pedidos;
    expect(`${url.origin}${url.pathname}`).toBe('https://serpapi.com/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      engine: 'google_lens',
      type: 'visual_matches',
      url: LINK,
      hl: 'en',
      country: 'us',
      api_key: CLAVE,
    });
    expect(init?.redirect).toBe('error');
  });

  it('de cada una quedan el título y el sitio; las que no los tienen no cuentan', async () => {
    const visual_matches = [
      { position: 1, title: ' Nike SB Dunk Low Rodeo ', link: 'https://www.stockx.com/a', source: 'StockX', price: { value: '$200' } },
      { title: 'Sin dirección', link: 'nada' },
      { link: 'https://goat.com/b' },
      null,
      'x',
    ];
    await expect(buscar({ ...EXITO, visual_matches })).resolves.toEqual([{ titulo: 'Nike SB Dunk Low Rodeo', sitio: 'www.stockx.com' }]);
  });

  it.each([
    EXITO,
    { ...EXITO, error: "Google hasn't returned any results for this query." },
    { error: 'Google hasn’t returned any results for this query.' },
  ])('sin resultados (%j) no es una falla', async (body) => {
    await expect(buscar(body)).resolves.toEqual([]);
  });
});

describe('el cupo', () => {
  it('sale de la cuenta, sin gastar una búsqueda, y solo se mira ese número', async () => {
    const { lens, pedidos } = preparar({ body: { account_email: 'x@y.z', api_key: CLAVE, plan_searches_left: 9, total_searches_left: 120 } });
    await expect(lens.quedan(1_000)).resolves.toBe(120);
    expect(`${pedidos[0].url.origin}${pedidos[0].url.pathname}`).toBe('https://serpapi.com/account.json');
    expect(pedidos[0].init?.redirect).toBe('error');
  });

  const SIN_NUMERO = [{}, { total_searches_left: '120' }, { total_searches_left: null }, null, 'x'];
  it.each(SIN_NUMERO)('si contesta %j no se sabe, y es una falla', async (body) => {
    expect(await falla(preparar({ body }).lens.quedan(1_000))).toMatchObject({ code: 'ilegible' });
  });
});

describe('cuando falla', () => {
  it.each([
    [401, 'clave'],
    [429, 'sin_cupo'],
    [400, 'rechazada'],
    [500, 'servidor'],
    [503, 'servidor'],
  ])('un %i es "%s" y no gastó nada', async (status, code) => {
    expect(await falla(preparar({ status, body: {} }).lens.buscar(LINK, 1_000))).toMatchObject({ name: 'LensError', code, pudoGastar: false });
  });

  it('una búsqueda que SerpApi no pudo hacer no se cobra; una respuesta que no se entiende, puede ser', async () => {
    expect(await falla(buscar({ search_metadata: { status: 'Error' }, error: 'x' }))).toMatchObject({ code: 'rechazada', pudoGastar: false });
    expect(await falla(buscar({ ...EXITO, error: 'otra cosa' }))).toMatchObject({ code: 'ilegible', pudoGastar: true });
    expect(await falla(buscar('<html>'))).toMatchObject({ code: 'ilegible', pudoGastar: true });
  });

  it('si tarda más que lo que hay, se corta: pudo haberse gastado', async () => {
    const colgado = ((_url: string, { signal }: RequestInit) =>
      new Promise((_, rechazar) => signal!.addEventListener('abort', () => rechazar(new Error('aborted'))))) as unknown as typeof fetch;
    expect(await falla(createLens({ apiKey: CLAVE, fetchImpl: colgado }).buscar(LINK, 5))).toMatchObject({ code: 'tiempo', pudoGastar: true });
  });

  it('el error de fetch trae la clave y el link en la dirección: no queda nada de él', async () => {
    const original = new TypeError(`error sending request for url (https://serpapi.com/search?url=${LINK}&api_key=${CLAVE})`);
    const { lens } = preparar(original);
    for (const error of [await falla(lens.buscar(LINK, 1_000)), await falla(lens.quedan(1_000))]) {
      expect(error).toMatchObject({ code: 'red', pudoGastar: true });
      expect(error.cause).toBeUndefined();
      expect(`${error.message} ${error.stack} ${JSON.stringify(error)}`).not.toMatch(/c1a7e5ec2e7a|firma|supabase/);
    }
  });

  it('una clave citada en un título no llega a ningún lado', async () => {
    const [coincidencia] = await buscar({ ...EXITO, visual_matches: [{ title: `Nike ${CLAVE}`, link: 'https://goat.com' }] });
    expect(coincidencia.titulo).toBe('Nike');
  });
});
