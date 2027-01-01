import { rutaDeLaCopia } from '../../domain/services/CopiaParaBuscar';
import { StoreError } from '../referentes/store';
import { createManejadorDeCalzado } from './handler';
import { createLens } from './lens';
import { elegirNombre } from './nombreDeTitulos';
import { calzadoEnMemoria } from './testing/storeDeCalzado';

// Cómo se elige el nombre tiene sus propios tests.
jest.mock('./nombreDeTitulos', () => ({ elegirNombre: jest.fn() }));
const elegir = jest.mocked(elegirNombre);

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';
const id = (numero: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(numero).padStart(12, '0')}`;
const CLAVE = 'c1a7e5ec2e7a';
const RODEO = 'Nike SB Dunk Low Rodeo';
const SEGURA = { resultado: 'segura', nombre: RODEO, respuesta: null } as const;
const NADA = { resultado: 'nada', nombre: null, respuesta: null } as const;

const ZAPA = id(1);
const ESPEJADA = id(2);
const DE_BETO = id(3);
const FOTO = `${ANA}/zapa.jpg`;
const COPIA = rutaDeLaCopia(ANA, ESPEJADA);
const calzado = (photo_path: string | null, userId = ANA) => ({ userId, category: 'calzado', photo_path });

type Contestar = (url: URL, init: RequestInit) => unknown;
const COINCIDENCIAS = { search_metadata: { status: 'Success' }, visual_matches: [{ title: 'Nike SB Dunk Low Rodeo', link: 'https://stockx.com/1' }] };
const conEstado = (status: number) => ({ ok: false, status, text: async () => `api_key=${CLAVE}` });
/** Lo que hace el `fetch` de Deno: escribe la dirección entera en el mensaje. */
const caido: Contestar = (url) => {
  throw new TypeError(`error sending request for url (${url.href})`);
};
/** No contesta nunca, hasta que lo cortan. */
const colgado: Contestar = (url, { signal }) =>
  new Promise((_, rechazar) => signal!.addEventListener('abort', () => rechazar(new Error(`aborted ${url.href}`))));

interface Caso {
  lens?: Contestar; // lo que contesta la búsqueda
  cupo?: Contestar;
  conClave?: boolean;
}

function montar({ lens = () => COINCIDENCIAS, cupo = () => ({ total_searches_left: 200, api_key: CLAVE }), conClave = true }: Caso = {}) {
  const base = calzadoEnMemoria(
    {
      [ZAPA]: calzado(FOTO),
      [ESPEJADA]: calzado(`${ANA}/zapa-espejada.jpg`),
      [DE_BETO]: calzado(`${BETO}/zapa.jpg`, BETO),
    },
    [FOTO, `${ANA}/zapa-espejada.jpg`, COPIA, `${BETO}/zapa.jpg`],
  );
  const pedidos: URL[] = [];
  const fetchImpl = (async (direccion: string, init: RequestInit) => {
    const url = new URL(direccion);
    pedidos.push(url);
    const contestado = (await (url.pathname === '/account.json' ? cupo : lens)(url, init)) as { status?: number };
    return typeof contestado.status === 'number' ? contestado : { ok: true, status: 200, text: async () => JSON.stringify(contestado) };
  }) as unknown as typeof fetch;
  const manejar = createManejadorDeCalzado({
    autenticar: async (token) => ({ 'token-de-ana': ANA, 'token-de-beto': BETO })[token] ?? null,
    store: base.store,
    lens: conClave ? createLens({ apiKey: CLAVE, fetchImpl }) : null,
  });
  const pedir = (garmentId: unknown, token: string | null = 'token-de-ana') => manejar({ token, body: { id: garmentId } });
  const enLens = () => pedidos.filter(({ pathname }) => pathname === '/search');
  const estados = () => base.busquedas.map(({ estado }) => estado);
  return { ...base, manejar, pedir, pedidos, enLens, estados };
}

let registro: jest.SpyInstance;
beforeEach(() => {
  elegir.mockReset().mockReturnValue({ resultado: 'segura', nombre: RODEO });
  registro = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  // Vale para todos los tests: nada de esto puede quedar en el registro.
  expect(JSON.stringify(registro.mock.calls)).not.toMatch(/c1a7e5ec2e7a|token|https?:|Rodeo|[0-9a-f]{8}-[0-9a-f]{4}-/i);
  registro.mockRestore();
  jest.useRealTimers();
});

describe('una prenda nueva', () => {
  it('busca su foto con un link que vence en 5 minutos, guarda el resultado y lo contesta', async () => {
    const { pedir, firmadas, enLens, modelos, estados } = montar();
    await expect(pedir(ZAPA)).resolves.toEqual({ status: 200, body: { modelo: SEGURA } });
    expect(firmadas).toEqual([{ ruta: FOTO, segundos: 300 }]);
    expect(enLens().map(({ searchParams }) => searchParams.get('url'))).toEqual([`https://nube.supabase.co/sign/${FOTO}?token=token-del-link`]);
    expect(elegir).toHaveBeenCalledWith([{ titulo: 'Nike SB Dunk Low Rodeo', sitio: 'stockx.com' }]);
    expect(modelos.get(ZAPA)).toEqual(SEGURA);
    expect(estados()).toEqual(['guardada']);
  });

  it('la segunda vez contesta lo guardado, con lo que dijo la persona, sin preguntar ni el cupo', async () => {
    const { pedir, modelos, pedidos } = montar();
    await pedir(ZAPA);
    modelos.set(ZAPA, { ...SEGURA, respuesta: 'no' });
    pedidos.length = 0;
    await expect(pedir(ZAPA)).resolves.toEqual({ status: 200, body: { modelo: { ...SEGURA, respuesta: 'no' } } });
    expect(pedidos).toEqual([]);
  });

  it('que no haya nada también se guarda, y no se repite', async () => {
    elegir.mockReturnValue({ resultado: 'nada', nombre: null });
    const { pedir, enLens, estados } = montar({ lens: () => ({ error: "Google hasn't returned any results for this query." }) });
    for (let vez = 0; vez < 2; vez++) await expect(pedir(ZAPA)).resolves.toEqual({ status: 200, body: { modelo: NADA } });
    expect(enLens()).toHaveLength(1);
    expect(estados()).toEqual(['guardada']);
  });
});

describe('de quién es', () => {
  it('la prenda de otra cuenta contesta lo mismo que una que no existe, y no se toca nada', async () => {
    const { pedir, pedidos, firmadas, busquedas, bucket } = montar();
    const inexistente = await pedir(id(99));
    expect(await pedir(DE_BETO)).toEqual(inexistente);
    expect(inexistente).toEqual({ status: 422, body: { error: 'no_encontrada' } });
    expect([pedidos, firmadas, busquedas]).toEqual([[], [], []]);
    expect(bucket.has(`${BETO}/zapa.jpg`)).toBe(true);
  });

  it.each([
    `${BETO}/zapa.jpg`,
    `${ANA}/../${BETO}/zapa.jpg`,
    `${ANA}/..`,
    `${ANA}/otra/zapa.jpg`,
    `${ANA}//zapa.jpg`,
    `/${ANA}/zapa.jpg`,
    `${ANA}/%2e%2e%2f${BETO}%2fzapa.jpg`,
    `${ANA}/..\\${BETO}\\zapa.jpg`,
    `${ANA}/zapa.jpg?x=1`,
    `${ANA}/zapa.jpg\n`,
    `${ANA}`,
    `${ANA}/`,
    `${ANA.toUpperCase()}x/zapa.jpg`,
    'https://otro.com/zapa.jpg',
    '',
  ])('una prenda propia con la foto en %j no se firma ni se busca', async (ruta) => {
    const { pedir, prendas, bucket, firmadas, pedidos } = montar();
    prendas[ZAPA] = calzado(ruta);
    bucket.add(ruta); // existe: si se pidiera, se firmaría
    await expect(pedir(ZAPA)).resolves.toEqual({ status: 422, body: { error: 'no_se_busca' } });
    expect([firmadas, pedidos]).toEqual([[], []]);
  });

  it.each([null, 'vencido'])('sin una cuenta (token %j) no hace nada', async (token) => {
    const { pedir, pedidos, bucket } = montar();
    await expect(pedir(ESPEJADA, token)).resolves.toEqual({ status: 401, body: { error: 'no_autorizado' } });
    expect(pedidos).toEqual([]);
    expect(bucket.has(COPIA)).toBe(true);
  });

  const SIN_ID = [null, 'hola', {}, { id: 'zapa' }, { id: `${ZAPA}/../x` }, { id: 7 }, { url: 'https://otro.com/foto.jpg' }];
  it.each(SIN_ID)('sin un id (%j) es un pedido inválido', async (body) => {
    const { manejar, pedidos } = montar();
    await expect(manejar({ token: 'token-de-ana', body })).resolves.toEqual({ status: 400, body: { error: 'pedido_invalido' } });
    expect(pedidos).toEqual([]);
  });

  it('si además del id viene una dirección, se ignora', async () => {
    const { manejar, firmadas, enLens } = montar();
    const body = { id: ZAPA, url: 'https://otro.com/foto.jpg', photo_path: `${BETO}/zapa.jpg`, userId: BETO };
    expect((await manejar({ token: 'token-de-ana', body })).status).toBe(200);
    expect(firmadas.map(({ ruta }) => ruta)).toEqual([FOTO]);
    expect(enLens()[0].href).not.toContain('otro.com');
  });
});

describe('lo que no gasta una búsqueda', () => {
  it.each([
    ['una remera', { ...calzado(FOTO), category: 'arriba' }],
    ['un top', { ...calzado(FOTO), category: 'top' }],
    ['un pantalón', { ...calzado(FOTO), category: 'abajo' }],
    ['una pollera', { ...calzado(FOTO), category: 'pollera' }],
    ['un calzado sin foto', calzado(null)],
  ])('%s no llega a SerpApi, ni para preguntar el cupo', async (_caso, prenda) => {
    const { pedir, prendas, pedidos, busquedas } = montar();
    prendas[ZAPA] = prenda;
    await expect(pedir(ZAPA)).resolves.toEqual({ status: 422, body: { error: 'no_se_busca' } });
    expect([pedidos, busquedas]).toEqual([[], []]);
  });

  it.each<[unknown, number, object]>([
    [50, 200, { modelo: SEGURA }],
    [49, 429, { error: 'sin_cupo' }],
    [0, 429, { error: 'sin_cupo' }],
    ['200', 500, { error: 'error' }],
    [undefined, 500, { error: 'error' }],
  ])('si a SerpApi le quedan %j búsquedas contesta %i', async (total_searches_left, status, body) => {
    const { pedir, enLens, busquedas } = montar({ cupo: () => ({ total_searches_left }) });
    await expect(pedir(ZAPA)).resolves.toEqual({ status, body });
    const hechas = status === 200 ? 1 : 0;
    expect([enLens().length, busquedas.length]).toEqual([hechas, hechas]);
  });

  it('si no se puede preguntar el cupo, no busca', async () => {
    for (const cupo of [caido, () => conEstado(401), () => conEstado(500)]) {
      const { pedir, enLens, busquedas } = montar({ cupo });
      await expect(pedir(ZAPA)).resolves.toEqual({ status: 500, body: { error: 'error' } });
      expect([enLens(), busquedas]).toEqual([[], []]);
    }
  });

  it('la sexta del día no se hace; la que no gastó no cuenta', async () => {
    let caida = true;
    const { pedir, prendas, enLens, estados } = montar({ lens: () => (caida ? conEstado(503) : COINCIDENCIAS) });
    for (let numero = 11; numero <= 16; numero++) prendas[id(numero)] = calzado(FOTO);
    expect((await pedir(id(11))).status).toBe(500);
    caida = false;
    for (let numero = 11; numero <= 15; numero++) expect((await pedir(id(numero))).status).toBe(200);
    await expect(pedir(id(16))).resolves.toEqual({ status: 429, body: { error: 'limite_diario' } });
    expect(estados()).toEqual(['sin_gastar', ...Array(5).fill('guardada')]);
    expect(enLens()).toHaveLength(6);
  });

  it('sin la clave de SerpApi contesta lo ya buscado, y lo demás no está disponible', async () => {
    const { pedir, modelos } = montar({ conClave: false });
    await expect(pedir(ZAPA)).resolves.toEqual({ status: 503, body: { error: 'no_disponible' } });
    modelos.set(ZAPA, SEGURA);
    await expect(pedir(ZAPA)).resolves.toEqual({ status: 200, body: { modelo: SEGURA } });
  });

  it('sin el SQL, no está disponible', async () => {
    const { pedir, store, pedidos } = montar();
    store.getModelo = () => Promise.reject(new StoreError('PGRST205', 'Could not find the table'));
    await expect(pedir(ZAPA)).resolves.toEqual({ status: 503, body: { error: 'no_disponible' } });
    expect(pedidos).toEqual([]);
  });
});

describe('cuando falla', () => {
  it.each<[string, Contestar, string]>([
    ['SerpApi rechaza la clave', () => conEstado(401), 'sin_gastar'],
    ['SerpApi no da más', () => conEstado(429), 'sin_gastar'],
    ['SerpApi se cae', () => conEstado(503), 'sin_gastar'],
    ['SerpApi avisa que no pudo', () => ({ search_metadata: { status: 'Error' }, error: `api_key=${CLAVE}` }), 'sin_gastar'],
    ['se corta la red en el medio', caido, 'fallida'],
    ['contesta algo que no se entiende', () => ({ status: 200, ok: true, text: async () => `<html>${CLAVE}` }), 'fallida'],
  ])('si %s, no guarda nada y se puede volver a pedir', async (_caso, lens, cierre) => {
    const { pedir, estados, modelos } = montar({ lens });
    const respuesta = await pedir(ZAPA);
    expect(respuesta).toEqual({ status: 500, body: { error: 'error' } });
    expect(estados()).toEqual([cierre]);
    expect(modelos.size).toBe(0);
    await pedir(ZAPA);
    expect(estados()).toEqual([cierre, cierre]);
  });

  it('si Lens tarda, corta a los 18 segundos y contesta antes que la app: cuenta en el día, sin resultado', async () => {
    jest.useFakeTimers();
    const { pedir, estados, modelos, bucket } = montar({ lens: colgado });
    let respuesta: unknown = null;
    void pedir(ESPEJADA).then((contestado) => (respuesta = contestado));
    await jest.advanceTimersByTimeAsync(17_900);
    expect(estados()).toEqual(['en_curso']);
    expect(respuesta).toBeNull();
    await jest.advanceTimersByTimeAsync(200);
    expect(respuesta).toEqual({ status: 500, body: { error: 'error' } });
    expect(estados()).toEqual(['fallida']);
    expect(modelos.size).toBe(0);
    expect(bucket.has(COPIA)).toBe(false);
  });

  it('si la base se cuelga contesta igual antes de los 20 segundos, y sin tiempo para Lens no se gasta nada', async () => {
    jest.useFakeTimers();
    const { pedir, store, estados, enLens } = montar();
    const firmaEn = (ms: number) => (store.firmarFoto = () => new Promise((seguir) => setTimeout(() => seguir('https://link'), ms)));
    firmaEn(13_000);
    const tarde = pedir(ZAPA);
    await jest.advanceTimersByTimeAsync(13_000);
    await expect(tarde).resolves.toEqual({ status: 500, body: { error: 'error' } });
    expect(estados()).toEqual(['sin_gastar']);

    firmaEn(60_000);
    const colgada = pedir(ZAPA);
    await jest.advanceTimersByTimeAsync(19_400);
    await expect(colgada).resolves.toEqual({ status: 500, body: { error: 'error' } });
    await jest.advanceTimersByTimeAsync(60_000);
    expect(enLens()).toEqual([]);
  });

  it('de dos pedidos a la vez de la misma prenda busca uno solo', async () => {
    let soltar: () => void = () => undefined;
    const espera = new Promise<void>((resolver) => (soltar = resolver));
    const { pedir, enLens, bucket } = montar({ lens: async () => (await espera, COINCIDENCIAS) });
    const primero = pedir(ESPEJADA);
    while (enLens().length === 0) await new Promise((seguir) => setImmediate(seguir));
    await expect(pedir(ESPEJADA)).resolves.toEqual({ status: 409, body: { error: 'en_curso' } });
    expect(bucket.has(COPIA)).toBe(true); // la está usando el primero
    soltar();
    await expect(primero).resolves.toMatchObject({ status: 200 });
    expect(enLens()).toHaveLength(1);
    expect(bucket.has(COPIA)).toBe(false);
  });
});

describe('la foto que se guardó espejada', () => {
  it('se busca con la copia al derecho, que después se borra; la foto de la prenda no se toca', async () => {
    const { pedir, firmadas, bucket } = montar();
    await expect(pedir(ESPEJADA)).resolves.toMatchObject({ status: 200 });
    expect(firmadas).toEqual([{ ruta: COPIA, segundos: 300 }]);
    expect(bucket.has(COPIA)).toBe(false);
    expect(bucket.has(`${ANA}/zapa-espejada.jpg`)).toBe(true);
  });

  const SIN_CAMBIOS = () => undefined;

  it('sin la copia no se busca con la espejada ni se gasta nada', async () => {
    const { pedir, bucket, enLens, estados } = montar();
    bucket.delete(COPIA);
    await expect(pedir(ESPEJADA)).resolves.toEqual({ status: 500, body: { error: 'error' } });
    expect(enLens()).toEqual([]);
    expect(estados()).toEqual(['sin_gastar']);
  });

  it.each<[string, Caso, (montado: ReturnType<typeof montar>) => void]>([
    ['ya había un resultado', {}, ({ modelos }) => modelos.set(ESPEJADA, SEGURA)],
    ['quedan pocas búsquedas', { cupo: () => ({ total_searches_left: 3 }) }, SIN_CAMBIOS],
    ['no se supo cuántas quedan', { cupo: caido }, SIN_CAMBIOS],
    ['falta la clave', { conClave: false }, SIN_CAMBIOS],
    ['falla Lens', { lens: caido }, SIN_CAMBIOS],
    ['no se encontró nada', { lens: () => ({ search_metadata: { status: 'Success' } }) }, SIN_CAMBIOS],
    ['falla la base al leer la prenda', {}, ({ store }) => (store.getPrenda = () => Promise.reject(new StoreError('base', 'x')))],
    ['falla al guardar', {}, ({ store }) => (store.guardar = () => Promise.reject(new StoreError('23503', `Key (garment_id)=(${ESPEJADA})`)))],
    ['falla al cerrar la reserva', {}, ({ store }) => (store.cerrar = () => Promise.reject(new TypeError(`fetch https://nube/${ANA}`)))],
  ])('la copia se borra también si %s', async (_caso, opciones, preparar) => {
    const montado = montar(opciones);
    preparar(montado);
    await montado.pedir(ESPEJADA);
    expect(montado.bucket.has(COPIA)).toBe(false);
  });

  it('se lleva la que quedó suelta de otra prenda, si nadie la puede estar usando', async () => {
    const { pedir, bucket, dejarSuelta } = montar();
    const hace = (minutos: number) => new Date(Date.now() - minutos * 60_000);
    dejarSuelta(`${ANA}/buscar-vieja`, hace(60));
    dejarSuelta(`${ANA}/buscar-en-uso`, hace(0));
    await expect(pedir(ZAPA)).resolves.toMatchObject({ status: 200 });
    expect([bucket.has(`${ANA}/buscar-vieja`), bucket.has(`${ANA}/buscar-en-uso`)]).toEqual([false, true]);
  });

  it('que no se pueda borrar no cambia la respuesta', async () => {
    const { store, pedir } = montar();
    store.borrarFoto = () => Promise.reject(new StoreError('borrar', 'x'));
    await expect(pedir(ESPEJADA)).resolves.toEqual({ status: 200, body: { modelo: SEGURA } });
  });
});

it('ni la clave ni el link firmado salen en una respuesta, aunque los errores los traigan', async () => {
  const conTodo = `${CLAVE} token-del-link https://nube.supabase.co/sign`;
  const casos: Caso[] = [
    { lens: caido },
    { cupo: caido },
    { lens: () => conEstado(401) },
    { lens: () => ({ error: conTodo }) },
    { cupo: () => ({ error: conTodo, api_key: CLAVE }) },
    { lens: () => ({ ...COINCIDENCIAS, search_parameters: { url: conTodo, api_key: CLAVE } }) },
  ];
  for (const caso of casos) expect(JSON.stringify(await montar(caso).pedir(ZAPA))).not.toMatch(/c1a7e5ec2e7a|token|https?:/);
});
