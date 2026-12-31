import { GeminiApiError } from '../../data/ai/geminiClient';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import type { LookReferente } from '../../domain/entities/Referente';
import { colorNamed } from '../../domain/services/garmentColors';
import { idDeFoto } from '../../domain/services/idDeFoto';
import { LIMITE_FOTOS_POR_DIA, type CandidataLook, type FilaReferente, type FilaVersion, type MirarPrendas } from './contract';
import { SIN_INTENTOS } from './esperas';
import { createManejador, type DependenciasReferentes } from './handler';
import type { RespuestaDelManejador } from './respuestas';
import { esMiniaturaDeSerpApi } from './serpApi';
import { StoreError, type ReferentesStore } from './store';
import { crearBuscadorDePrueba, respuestaDeImagen } from './testing/fotosDePrueba';
import { storeEnMemoria } from './testing/storeDePrueba';
import { crearWikimediaDePrueba } from './testing/wikimediaDePrueba';
import { createWikimedia } from './wikimedia';

const HOY = new Date('2026-12-30T15:00:00Z');
const TOKENS: Record<string, string> = { 'token-ana': 'ana', 'token-beto': 'beto' };
const YE = 'Q300';
const NATHY = 'Q5';

const REMERA: PrendaDeFoto = { lugar: 'arriba', tipo: 'remera', nombre: 'Remera lisa', color: colorNamed('Blanco')!, secundarios: [] };
const JEAN: PrendaDeFoto = { lugar: 'abajo', tipo: 'jean', nombre: 'Jean ancho', color: colorNamed('Celeste')!, secundarios: [], corte: 'baggy' };
const LOOK = [REMERA, JEAN];

/** Un pin, como lo deja el buscador: la miniatura es la chica de Pinterest. */
const pin = (nombre: string): CandidataLook => ({
  titulo: `Kanye West ${nombre}`,
  url: `https://i.pinimg.com/originals/${nombre}.jpg`,
  miniatura: `https://i.pinimg.com/236x/${nombre}.jpg`,
  paginaUrl: `https://www.pinterest.com/pin/${nombre}`,
  sitio: 'Pinterest',
});
/** Una de Google: solo tiene su miniatura. */
const deGoogle = (nombre: string): CandidataLook => ({
  ...pin(nombre),
  url: `https://media.gq.com/${nombre}.jpg`,
  miniatura: `https://encrypted-tbn0.gstatic.com/images?q=tbn:${nombre}`,
});
const comoLook = ({ titulo: _titulo, ...look }: CandidataLook): LookReferente => look;
const chica = (nombre: string) => pin(nombre).miniatura;
const mediana = (nombre: string) => `https://i.pinimg.com/736x/${nombre}.jpg`;

/** Se cuelga hasta que se la suelta: para que dos pedidos se crucen. */
function compuerta() {
  let abrir: () => void = () => undefined;
  const abierta = new Promise<void>((resolve) => (abrir = resolve));
  return { abrir: () => abrir(), abierta };
}

interface Opciones extends Partial<DependenciasReferentes> {
  base?: ReturnType<typeof storeEnMemoria>;
  mirar?: MirarPrendas;
  noBajan?: string[];
}

/** La función entera. Kanye tiene de candidatas los pines a, b y c, y la foto g de Google; Nathy, el pin n. */
function montar({ base = storeEnMemoria(), mirar = async () => ({ tipo: 'prendas', prendas: LOOK }), noBajan = [], ...extra }: Opciones = {}) {
  const buscador = crearBuscadorDePrueba();
  const reloj = { hora: HOY.getTime() };
  const mirarPrendas = jest.fn<ReturnType<MirarPrendas>, Parameters<MirarPrendas>>(mirar);
  const bajadas: string[] = [];
  const manejar = createManejador({
    autenticar: async (token) => TOKENS[token] ?? null,
    store: base.store,
    wikimedia: createWikimedia({ fetchImpl: crearWikimediaDePrueba({ personas: [] }).fetchImpl, now: () => HOY, sleep: async () => undefined }),
    generarEstilo: null,
    elegirLooks: null,
    armarEstiloDeFotos: null,
    mirarPrendas,
    buscadorDeFotos: buscador,
    esMiniaturaPropia: esMiniaturaDeSerpApi,
    // El contenido de cada imagen es su dirección: así se ve cuál le llegó a la IA.
    fetchImpl: (async (url: string) => {
      bajadas.push(url);
      return respuestaDeImagen(noBajan.includes(url) ? { status: 404 } : { partes: [new TextEncoder().encode(url)] }).respuesta;
    }) as unknown as typeof fetch,
    now: () => new Date(reloj.hora),
    sleep: () => new Promise((resolve) => setImmediate(resolve)),
    ...extra,
  });
  const conFicha = (id: string, candidatas: CandidataLook[]) => {
    base.catalogo.set(id, { wikidata_id: id, nombre: id } as FilaReferente);
    void base.store.guardarCandidatas(id, { candidatas, fecha: HOY, control: SIN_INTENTOS });
  };
  if (base.catalogo.size === 0) {
    conFicha(YE, [pin('a'), pin('b'), pin('c'), deGoogle('g')]);
    conFicha(NATHY, [pin('n')]);
  }
  const pedir = (foto: unknown, { token = 'token-ana', id = YE }: { token?: string; id?: string } = {}) =>
    manejar({ token, body: { accion: 'prendas', id, foto } });
  return {
    ...base,
    manejar,
    pedir,
    pedirFoto: (foto: Pick<LookReferente, 'url'>, opciones?: { token?: string; id?: string }) => pedir(idDeFoto(foto.url), opciones),
    conFicha,
    mirarPrendas,
    vistas: () => mirarPrendas.mock.calls.map(([{ base64 }]) => atob(base64)),
    bajadas,
    reloj,
    consultas: buscador.consultas,
    estados: () => base.fotosPedidas.map(({ estado }) => estado),
  };
}

const con = (prendas: PrendaDeFoto[]): RespuestaDelManejador => ({ status: 200, body: { prendas } });
const BETO = { token: 'token-beto' };
const saturada = () => Promise.reject(new GeminiApiError(503, 'The model is overloaded.'));

let consola: jest.SpyInstance;
beforeEach(() => {
  consola = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('una foto ya analizada', () => {
  it('no gasta IA ni cupo, ni la segunda vez ni desde otra cuenta', async () => {
    const { pedirFoto, mirarPrendas, bajadas, estados, prendas } = montar();
    expect(await pedirFoto(pin('a'))).toEqual(con(LOOK));
    expect(await pedirFoto(pin('a'))).toEqual(con(LOOK));
    expect(await pedirFoto(pin('a'), BETO)).toEqual(con(LOOK));
    expect(mirarPrendas).toHaveBeenCalledTimes(1);
    expect(bajadas).toHaveLength(1);
    expect(estados()).toEqual(['guardada']);
    expect([...prendas.values()]).toEqual([{ wikidata_id: YE, foto_id: idDeFoto(pin('a').url), prendas: LOOK }]);
  });

  it('se contesta aunque falte la clave de Gemini, aunque la cuenta haya llegado al límite y aunque la foto ya no esté en ninguna lista', async () => {
    const base = storeEnMemoria();
    await montar({ base }).pedirFoto(pin('a'));
    base.fotosPedidas.push(...Array.from({ length: LIMITE_FOTOS_POR_DIA }, (_, i) => ({ id: `${i}`, userId: 'beto', persona: YE, foto: `${i}`, estado: 'guardada' as const })));
    const despues = montar({ base, mirarPrendas: null });
    despues.conFicha(YE, []);
    expect(await despues.pedirFoto(pin('a'), BETO)).toEqual(con(LOOK));
  });

  it('una lista vacía también se guarda: se miró y no se distingue la ropa', async () => {
    const { pedirFoto, mirarPrendas, estados } = montar({ mirar: async () => ({ tipo: 'prendas', prendas: [] }) });
    for (let i = 0; i < 2; i++) expect(await pedirFoto(pin('a'))).toEqual(con([]));
    expect(mirarPrendas).toHaveBeenCalledTimes(1);
    expect(estados()).toEqual(['guardada']);
  });
});

describe('qué foto se puede pedir', () => {
  it('una foto de otro artista se rechaza: no se baja, no llega a la IA y no gasta cupo', async () => {
    const { pedirFoto, mirarPrendas, bajadas, fotosPedidas } = montar();
    expect(await pedirFoto(pin('n'))).toEqual({ status: 422, body: { error: 'foto_desconocida' } });
    // Tampoco si ya se analizó para el otro.
    expect(await pedirFoto(pin('n'), { id: NATHY })).toEqual(con(LOOK));
    expect(await pedirFoto(pin('n'))).toEqual({ status: 422, body: { error: 'foto_desconocida' } });
    expect(mirarPrendas).toHaveBeenCalledTimes(1);
    expect(bajadas).toEqual([mediana('n')]);
    expect(fotosPedidas).toMatchObject([{ persona: NATHY }]);
  });

  it.each([
    ['una dirección', pin('a').url],
    ['una dirección de otro sitio', 'https://otro.com/foto.jpg'],
    ['un id más largo', `${idDeFoto(pin('a').url)}0`],
    ['un id con mayúsculas', 'ABCDEF01234567'],
    ['una de las que vienen con la app', 'proyecto-0'],
    ['una lista', [idDeFoto(pin('a').url)]],
    ['nada', undefined],
  ])('%s no es un pedido válido', async (_, foto) => {
    const { pedir, mirarPrendas, bajadas } = montar();
    expect(await pedir(foto)).toEqual({ status: 400, body: { error: 'pedido_invalido' } });
    expect(mirarPrendas).not.toHaveBeenCalled();
    expect(bajadas).toEqual([]);
  });

  it('el referente tiene que ser uno del buscador, con ficha, y la cuenta, una con sesión', async () => {
    const { pedirFoto } = montar();
    expect((await pedirFoto(pin('a'), { id: 'asap-rocky' })).body).toEqual({ error: 'pedido_invalido' });
    expect((await pedirFoto(pin('a'), { id: 'Q999' })).body).toEqual({ error: 'no_encontrado' });
    expect((await pedirFoto(pin('a'), { token: 'vencido' })).status).toBe(401);
  });

  it('valen los looks de la ficha y las de "Buscar más fotos", y pedirlas nunca gasta una búsqueda', async () => {
    const { pedirFoto, looksGuardados, store, consultas } = montar();
    looksGuardados.set(YE, { looks: [comoLook(pin('viejo'))], proximoIntento: null });
    await store.guardarMasFotos(YE, { candidatas: [pin('a')], fecha: HOY, control: SIN_INTENTOS }, [pin('extra')], HOY);
    expect(await pedirFoto(pin('viejo'))).toEqual(con(LOOK));
    expect(await pedirFoto(pin('extra'))).toEqual(con(LOOK));
    expect(consultas).toEqual([]);
  });

  it('una de la versión personal de esa cuenta vale aunque las candidatas se hayan renovado; la de otra cuenta, no', async () => {
    const { pedirFoto, versiones, mirarPrendas } = montar();
    versiones.set(`ana ${YE}`, { wikidata_id: YE, looks: [comoLook(pin('elegida'))] } as FilaVersion);
    expect(await pedirFoto(pin('elegida'), BETO)).toEqual({ status: 422, body: { error: 'foto_desconocida' } });
    expect(mirarPrendas).not.toHaveBeenCalled();
    expect(await pedirFoto(pin('elegida'))).toEqual(con(LOOK));
  });
});

describe('qué imagen mira la IA', () => {
  it('de Pinterest, la mediana; si no se puede bajar, la miniatura. Siempre una sola', async () => {
    const { pedirFoto, vistas, bajadas } = montar({ noBajan: [mediana('b')] });
    await pedirFoto(pin('a'));
    await pedirFoto(pin('b'));
    await pedirFoto(deGoogle('g'));
    expect(vistas()).toEqual([mediana('a'), chica('b'), deGoogle('g').miniatura]);
    expect(bajadas).toEqual([mediana('a'), mediana('b'), chica('b'), deGoogle('g').miniatura]);
  });

  it('si está en varias listas se usa la miniatura de las candidatas, que es la que se renueva', async () => {
    const { pedirFoto, looksGuardados, versiones, vistas } = montar();
    const vieja = { ...comoLook(deGoogle('g')), miniatura: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:vencida' };
    looksGuardados.set(YE, { looks: [vieja], proximoIntento: null });
    versiones.set(`ana ${YE}`, { wikidata_id: YE, looks: [vieja] } as FilaVersion);
    await pedirFoto(deGoogle('g'));
    expect(vistas()).toEqual([deGoogle('g').miniatura]);
  });

  it('una guardada que no es de los servidores permitidos no se baja', async () => {
    const { pedirFoto, conFicha, bajadas, mirarPrendas } = montar();
    const ajena = { ...pin('x'), miniatura: 'https://otro.com/236x/x.jpg' };
    conFicha(YE, [ajena]);
    expect(await pedirFoto(ajena)).toEqual({ status: 502, body: { error: 'error' } });
    expect(bajadas).toEqual([]);
    expect(mirarPrendas).not.toHaveBeenCalled();
  });
});

describe('el límite diario', () => {
  const numeradas = (cuantas: number) => Array.from({ length: cuantas }, (_, i) => pin(`${i + 1}`));

  it(`deja ${LIMITE_FOTOS_POR_DIA} fotos nuevas por cuenta; la siguiente se rechaza, y las ya analizadas no cuentan`, async () => {
    const { conFicha, pedirFoto, mirarPrendas } = montar();
    const fotos = numeradas(LIMITE_FOTOS_POR_DIA + 2);
    conFicha(YE, fotos);
    const [deBeto, ...deAna] = fotos;
    await pedirFoto(deBeto, BETO);
    const ultima = deAna.pop()!;
    for (const foto of deAna) {
      expect((await pedirFoto(deBeto)).status).toBe(200); // ya estaba: no cuenta
      expect((await pedirFoto(foto)).status).toBe(200);
    }
    expect(deAna).toHaveLength(LIMITE_FOTOS_POR_DIA);
    expect(await pedirFoto(ultima)).toEqual({ status: 429, body: { error: 'limite_diario' } });
    expect((await pedirFoto(deAna[0])).status).toBe(200); // las que ya se vieron se siguen viendo
    expect(mirarPrendas).toHaveBeenCalledTimes(LIMITE_FOTOS_POR_DIA + 1);
    expect((await pedirFoto(ultima, BETO)).status).toBe(200); // es por cuenta
    expect((await pedirFoto(ultima)).status).toBe(200); // y ahora ya está analizada
  });

  it('las que fallaron no cuentan, y se pueden volver a pedir', async () => {
    let falla = true;
    const { conFicha, pedirFoto, estados } = montar({ mirar: () => (falla ? saturada() : Promise.resolve({ tipo: 'prendas', prendas: LOOK })) });
    const fotos = numeradas(LIMITE_FOTOS_POR_DIA);
    conFicha(YE, fotos);
    for (let i = 0; i < 5; i++) expect(await pedirFoto(fotos[0])).toEqual({ status: 503, body: { error: 'error' } });
    expect(estados()).toEqual(Array(5).fill('fallida'));
    falla = false;
    for (const foto of fotos) expect((await pedirFoto(foto)).status).toBe(200);
  });
});

describe('dos cuentas a la vez', () => {
  it('la IA la mira una sola vez y las dos reciben lo mismo; a la que esperó no le cuenta', async () => {
    const espera = compuerta();
    const { pedirFoto, mirarPrendas, fotosPedidas } = montar({ mirar: async () => (await espera.abierta, { tipo: 'prendas', prendas: LOOK }) });
    const pedidos = [pedirFoto(pin('a')), pedirFoto(pin('a'), BETO)];
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
    espera.abrir();
    expect(await Promise.all(pedidos)).toEqual([con(LOOK), con(LOOK)]);
    expect(mirarPrendas).toHaveBeenCalledTimes(1);
    expect(fotosPedidas).toMatchObject([{ userId: 'ana', estado: 'guardada' }]);
  });

  it('si a la primera le falla, la toma la que estaba esperando', async () => {
    const espera = compuerta();
    let veces = 0;
    const mirar: MirarPrendas = async () => {
      if (++veces > 1) return { tipo: 'prendas', prendas: LOOK };
      await espera.abierta;
      return saturada();
    };
    const { pedirFoto, fotosPedidas } = montar({ mirar });
    const pedidos = [pedirFoto(pin('a')), pedirFoto(pin('a'), BETO)];
    await new Promise((resolve) => setImmediate(resolve));
    espera.abrir();
    expect(await Promise.all(pedidos)).toEqual([{ status: 503, body: { error: 'error' } }, con(LOOK)]);
    expect(fotosPedidas).toMatchObject([{ userId: 'ana', estado: 'fallida' }, { userId: 'beto', estado: 'guardada' }]);
  });

  it('si la otra no termina nunca, deja de esperar sin gastar nada', async () => {
    const { pedirFoto, fotosPedidas, mirarPrendas } = montar();
    fotosPedidas.push({ id: 'colgada', userId: 'beto', persona: YE, foto: idDeFoto(pin('a').url), estado: 'en_curso' });
    expect(await pedirFoto(pin('a'))).toEqual({ status: 503, body: { error: 'error' } });
    expect(mirarPrendas).not.toHaveBeenCalled();
    expect(fotosPedidas).toHaveLength(1);
  });
});

describe('cuando algo falla', () => {
  it('una respuesta que no se entiende no se guarda y cuenta en el límite; después se puede volver a pedir', async () => {
    let entiende = false;
    const { pedirFoto, prendas, estados } = montar({ mirar: async () => (entiende ? { tipo: 'prendas', prendas: LOOK } : { tipo: 'invalida' }) });
    expect(await pedirFoto(pin('a'))).toEqual({ status: 502, body: { error: 'error' } });
    expect(prendas.size).toBe(0);
    entiende = true;
    expect(await pedirFoto(pin('a'))).toEqual(con(LOOK));
    expect(estados()).toEqual(['invalida', 'guardada']);
  });

  it('si no se pudo guardar tampoco se contesta como si estuviera, y la consulta cuenta', async () => {
    const base = storeEnMemoria();
    const guardarPrendas = () => Promise.reject(new StoreError('08006', 'connection failure'));
    const { pedirFoto, estados } = montar({ base, store: { ...base.store, guardarPrendas } });
    expect(await pedirFoto(pin('a'))).toEqual({ status: 500, body: { error: 'error' } });
    expect(estados()).toEqual(['invalida']);
  });

  it('si la foto no se puede bajar, no se le pregunta a la IA ni se gasta cupo', async () => {
    const { pedirFoto, mirarPrendas, estados } = montar({ noBajan: [mediana('a'), chica('a')] });
    expect(await pedirFoto(pin('a'))).toEqual({ status: 502, body: { error: 'error' } });
    expect(mirarPrendas).not.toHaveBeenCalled();
    expect(estados()).toEqual(['fallida']);
  });

  it('si la IA se cuelga se corta a los 48 segundos, con la reserva cerrada', async () => {
    jest.useFakeTimers({ now: HOY });
    try {
      const { pedirFoto, estados } = montar({ mirar: () => new Promise(() => undefined), now: () => new Date() });
      const pedido = pedirFoto(pin('a'));
      await jest.advanceTimersByTimeAsync(47_900);
      expect(estados()).toEqual(['en_curso']);
      await jest.advanceTimersByTimeAsync(200);
      expect(await pedido).toEqual({ status: 503, body: { error: 'error' } });
      expect(estados()).toEqual(['fallida']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('sin la clave de Gemini, una foto nueva no está disponible', async () => {
    const { pedirFoto, fotosPedidas } = montar({ mirarPrendas: null });
    expect(await pedirFoto(pin('a'))).toEqual({ status: 503, body: { error: 'no_disponible' } });
    expect(fotosPedidas).toEqual([]);
  });

  it.each<keyof ReferentesStore>(['comprobarPrendas', 'getPrendas', 'reservarFoto'])('sin el SQL (falla %s) no está disponible y no se gasta nada', async (paso) => {
    const base = storeEnMemoria();
    const store = { ...base.store, [paso]: () => Promise.reject(new StoreError('PGRST205', 'no existe')) };
    const { pedirFoto, mirarPrendas, bajadas } = montar({ base, store });
    expect(await pedirFoto(pin('a'))).toEqual({ status: 503, body: { error: 'no_disponible' } });
    expect(mirarPrendas).not.toHaveBeenCalled();
    expect(bajadas).toEqual([]);
  });

  it('el SQL se comprueba una sola vez', async () => {
    const base = storeEnMemoria();
    const comprobarPrendas = jest.fn(base.store.comprobarPrendas);
    const { pedirFoto } = montar({ base, store: { ...base.store, comprobarPrendas } });
    for (const foto of [pin('a'), pin('b')]) expect((await pedirFoto(foto)).status).toBe(200);
    expect(comprobarPrendas).toHaveBeenCalledTimes(1);
  });

  it('nada de lo que se registra lleva la cuenta, el token ni la foto', async () => {
    const { pedirFoto } = montar({ mirar: saturada, noBajan: [mediana('b'), chica('b')] });
    await pedirFoto(pin('a'));
    await pedirFoto(pin('b'));
    const registros = JSON.stringify(consola.mock.calls);
    expect(registros).toContain('overloaded');
    expect(registros).not.toMatch(/token-ana|"ana"|https?:|Q300/);
    for (const { url } of [pin('a'), pin('b')]) expect(registros).not.toContain(idDeFoto(url));
  });
});

it('sin el SQL nuevo lo de antes anda igual', async () => {
  const base = storeEnMemoria();
  const falta = () => Promise.reject(new StoreError('42P01', 'no existe'));
  const store: ReferentesStore = { ...base.store, comprobarPrendas: falta, getPrendas: falta, reservarFoto: falta, cerrarFoto: falta, guardarPrendas: falta };
  const { manejar } = montar({ base, store });
  expect((await manejar({ token: 'token-ana', body: { accion: 'ficha', id: YE } })).body).toMatchObject({ ficha: { wikidata_id: YE } });
  expect((await manejar({ token: 'token-ana', body: { accion: 'candidatas', id: YE } })).body).toMatchObject({ candidatas: [{}, {}, {}, {}] });
});
