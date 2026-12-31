import type { FichaEstilo, ResultadoFicha } from '../../domain/entities/FichaEstilo';
import type { LookReferente } from '../../domain/entities/Referente';
import { GeminiApiError } from '../../data/ai/geminiClient';
import { BuscadorDeFotosError } from './buscadorDeFotos';
import { looksEnGoogle, looksEnPinterest } from './busquedasDeLooks';
import {
  LIMITE_FICHAS_POR_DIA,
  MAX_CANDIDATAS_LOOKS,
  MAX_LOOKS,
  MAX_PERSONAS_POR_BUSQUEDA,
  type ElegirLooksYFicha,
  type FilaReferente,
  type GenerarEstilo,
} from './contract';
import { createManejador, type DependenciasReferentes } from './handler';
import type { RespuestaDelManejador } from './respuestas';
import { createSerpApi, esMiniaturaDeSerpApi } from './serpApi';
import { StoreError, type FilaDeBusquedas, type ReferentesStore } from './store';
import {
  crearBuscadorDePrueba,
  esMiniaturaDePrueba,
  fotoDePrueba,
  origenDe,
  respuestaDeImagen,
  SIN_FOTOS_NUEVAS,
  TOKEN_DE_PRUEBA,
  type BuscadorDePrueba,
  type OpcionesDeBuscador,
  type OrigenDePrueba,
} from './testing/fotosDePrueba';
import { storeEnMemoria } from './testing/storeDePrueba';
import { crearWikimediaDePrueba, type MundoDePrueba, type PersonaDePrueba } from './testing/wikimediaDePrueba';
import { SIN_INTENTOS } from './esperas';
import { reservaDesde } from './tiempos';
import { createWikimedia } from './wikimedia';

const HOY = new Date('2026-12-28T15:00:00Z');
const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
/** Cuándo se puede volver a buscar si algo falla en HOY. */
const EN_10_MINUTOS = new Date(HOY.getTime() + 10 * MINUTO);
const EN_20_HORAS = new Date(HOY.getTime() + 20 * HORA);
const MEDIANOCHE = new Date('2026-12-29T03:00:00Z'); // la de Argentina
const TOKENS: Record<string, string> = { 'token-ana': 'ana', 'token-beto': 'beto' };
const CC = { licencia: 'CC BY-SA 4.0', autor: 'Ana', licenciaUrl: 'https://creativecommons.org/licenses/by-sa/4.0' };

const FICHA: FichaEstilo = {
  confianza: 'alta',
  estilo: 'Streetwear',
  etiquetas: ['Streetwear', 'Y2K'],
  resumen: 'Comodidad con color',
  claves: [1, 2, 3].map((n) => ({ titulo: `Clave ${n}`, descripcion: 'Algo.' })),
  paleta: ['#26262B', '#C0392B'],
  prendasClave: [{ nombre: 'Jean celeste', categoria: 'abajo', colorHex: '#9CC3E6', corte: 'baggy' }],
  cortes: ['baggy'],
  formality: 'casual',
  formalityRange: ['casual', 'deportivo'],
};
/** La que arma la IA al ver las fotos. */
const FICHA_DE_FOTOS: FichaEstilo = { ...FICHA, estilo: 'Vanguardia', etiquetas: ['Techwear'], resumen: 'Según sus fotos' };

const FAMOSOS: PersonaDePrueba[] = Array.from({ length: 15 }, (_, i) => ({ id: `Q${i + 1}`, nombre: `Famoso ${i + 1}`, nacimiento: '1990-01-01' }));
const CON_FOTO: PersonaDePrueba = { id: 'Q100', nombre: 'Julia Retrato', nacimiento: '1990-01-01', genero: 'Q6581072', foto: CC };
const FOTO_SIN_LICENCIA: PersonaDePrueba = { ...CON_FOTO, id: 'Q101', nombre: 'Sin Licencia', foto: { autor: 'Ana' } };
const MENOR: PersonaDePrueba = { id: 'Q200', nombre: 'Menor', nacimiento: '2010-01-01' };
const ARTISTA: PersonaDePrueba = { id: 'Q300', nombre: 'Kanye West', alias: ['Ye'], instagram: 'ye', nacimiento: '1977-06-08', genero: 'Q6581097' };

const FUTBOLISTA: PersonaDePrueba = { id: 'Q615', nombre: 'Lionel Messi', nacimiento: '1987-06-24', descripcion: 'futbolista argentino', ocupaciones: ['Q937857'], foto: CC };

type Base = ReturnType<typeof storeEnMemoria>;

/** Por defecto no hay clave del buscador de fotos: las fichas se arman como antes. Con fotos, ver montarConFotos. */
function montar(extra: Partial<DependenciasReferentes> = {}, generar: GenerarEstilo = async () => ({ tipo: 'ficha', ficha: FICHA }), base: Base = storeEnMemoria()) {
  const { fetchImpl, pedidos } = crearWikimediaDePrueba({ personas: [...FAMOSOS, CON_FOTO, FOTO_SIN_LICENCIA, MENOR, ARTISTA, FUTBOLISTA] });
  const generarEstilo = jest.fn(generar);
  const manejar = createManejador({
    autenticar: async (token) => TOKENS[token] ?? null,
    store: base.store,
    wikimedia: createWikimedia({ fetchImpl, now: () => HOY, sleep: async () => undefined }),
    generarEstilo,
    elegirLooks: null,
    armarEstiloDeFotos: null,
    mirarPrendas: null,
    buscadorDeFotos: null,
    esMiniaturaPropia: esMiniaturaDePrueba,
    fetchImpl: (async () => respuestaDeImagen().respuesta) as typeof fetch,
    now: () => HOY,
    sleep: () => new Promise((resolve) => setImmediate(resolve)),
    ...extra,
  });
  const ficha = (id: string, token = 'token-ana') => manejar({ token, body: { accion: 'ficha', id } });
  const looks = (id: string, token = 'token-ana') => manejar({ token, body: { accion: 'looks', id } });
  return { ...base, manejar, ficha, looks, generarEstilo, pedidos };
}

/** Una ficha de las de antes: ya está en el catálogo, con otro estilo, y nadie le buscó fotos. */
const FICHA_VIEJA = {
  wikidata_id: 'Q300',
  nombre: 'Kanye West',
  genero: 'male',
  estilo: 'Minimal',
  descripcion: 'Lo que la IA sabía',
  foto_url: 'https://thumb.wikimedia.org/ye.jpg',
  foto_licencia: 'CC BY 2.0',
} as FilaReferente;

interface ConFotos extends Partial<DependenciasReferentes> {
  buscador?: BuscadorDePrueba;
  elegir?: ElegirLooksYFicha;
  base?: Base;
}

/** Con la clave del buscador de fotos y un reloj propio, para ver qué pasa otro día. La IA elige las cuatro primeras. */
function montarConFotos({ buscador = crearBuscadorDePrueba(), elegir, base, ...extra }: ConFotos = {}) {
  const reloj = { hora: HOY.getTime() };
  const elegirLooks = jest.fn<ReturnType<ElegirLooksYFicha>, Parameters<ElegirLooksYFicha>>(
    elegir ?? (async () => ({ elegidas: [0, 1, 2, 3], ficha: FICHA_DE_FOTOS })),
  );
  const montado = montar({ buscadorDeFotos: buscador, elegirLooks, now: () => new Date(reloj.hora), ...extra }, undefined, base);
  const conFichaVieja = (id = 'Q300') => montado.catalogo.set(id, { ...FICHA_VIEJA, wikidata_id: id });
  return { ...montado, conFichaVieja, elegirLooks, reloj, consultas: buscador.consultas };
}

const looksDe = ({ body }: RespuestaDelManejador) => (body as { looks: LookReferente[] }).looks;
/** null = de verdad no hay; una fecha = algo falló y se puede reintentar desde ahí. */
const sinLooks = (proximoIntento: Date | null): RespuestaDelManejador => ({
  status: 200,
  body: { looks: [], ficha: null, proximoIntento: proximoIntento && proximoIntento.toISOString() },
});
const proximoDe = ({ body }: RespuestaDelManejador) => (body as { proximoIntento: string | null }).proximoIntento;
const sinCupo = () => new BuscadorDeFotosError('sin_cupo', 'Se acabaron las búsquedas.');
const demora = () => new BuscadorDeFotosError('red', 'SerpApi tardó demasiado.');
const raro = () => new BuscadorDeFotosError('proveedor', 'SerpApi respondió 400.');
type Fallas = Partial<Record<OrigenDePrueba, unknown>>;
/** Que no ande ninguna: al fallar la página 1 no hay 2, y se prueba con el respaldo. */
const todas = (falla: unknown): Fallas => ({ pinterest: falla, google: falla });
const unTurno = () => new Promise((resolve) => setImmediate(resolve));

let consola: jest.SpyInstance;
let tiempos: jest.SpyInstance;
beforeEach(() => {
  consola = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  tiempos = jest.spyOn(console, 'info').mockImplementation(() => undefined);
});
afterEach(() => {
  consola.mockRestore();
  tiempos.mockRestore();
});

describe('sesión y pedido', () => {
  it('sin una cuenta válida contesta 401 antes de cualquier otra cosa', async () => {
    const { manejar, pedidos, generarEstilo } = montar();
    for (const token of [null, '', 'token-vencido']) {
      expect(await manejar({ token, body: { accion: 'ficha', id: 'Q1' } })).toEqual({ status: 401, body: { error: 'no_autorizado' } });
      expect((await manejar({ token, body: 'cualquier cosa' })).status).toBe(401);
    }
    expect(pedidos).toHaveLength(0);
    expect(generarEstilo).not.toHaveBeenCalled();
  });

  it.each([
    [null],
    ['hola'],
    [{}],
    [{ accion: 'borrar', id: 'Q1' }],
    [{ accion: 'ficha', id: 'drake' }],
    [{ accion: 'ficha', id: 'Q1|Q2' }],
    [{ accion: 'looks', id: 'drake' }],
    [{ accion: 'looks' }],
    [{ accion: 'buscar', texto: ' a  ' }],
    [{ accion: 'buscar', texto: 'x'.repeat(81) }],
    [{ accion: 'buscar', texto: 123 }],
  ])('un pedido que no se entiende contesta 400: %j', async (body) => {
    const { manejar, pedidos } = montar();
    expect(await manejar({ token: 'token-ana', body })).toEqual({ status: 400, body: { error: 'pedido_invalido' } });
    expect(pedidos).toHaveLength(0);
  });

  it(`buscar devuelve como mucho ${MAX_PERSONAS_POR_BUSQUEDA} personas y no gasta consultas a la IA ni al buscador de fotos`, async () => {
    const { manejar, generarEstilo, elegirLooks, consultas } = montarConFotos();
    const { status, body } = await manejar({ token: 'token-ana', body: { accion: 'buscar', texto: '  famoso ' } });
    expect(status).toBe(200);
    expect((body as { resultados: unknown[] }).resultados).toHaveLength(MAX_PERSONAS_POR_BUSQUEDA);
    expect(body).toMatchObject({ parecidas: false });
    expect(generarEstilo).not.toHaveBeenCalled();
    expect(elegirLooks).not.toHaveBeenCalled();
    expect(consultas).toEqual([]);
  });
});

describe('buscar', () => {
  const RAUW: PersonaDePrueba = { id: 'Q61586861', nombre: 'Rauw Alejandro', nacimiento: '1993-01-10', descripcion: 'cantante puertorriqueño', foto: CC };

  function montarBusqueda(mundo: Partial<MundoDePrueba> = {}, extra: Partial<DependenciasReferentes> = {}) {
    const { fetchImpl, pedidos } = crearWikimediaDePrueba({ personas: [RAUW], ...mundo });
    const montado = montar({ wikimedia: createWikimedia({ fetchImpl, now: () => HOY, sleep: async () => undefined }), ...extra });
    const buscar = (cambios: Record<string, unknown> = {}, { token = 'token-ana', signal }: { token?: string; signal?: AbortSignal } = {}) =>
      montado.manejar({ token, body: { accion: 'buscar', texto: 'rauw', ...cambios }, signal });
    const enWikidata = async () => {
      while (!pedidos.some(({ sitio }) => sitio === 'www.wikidata.org')) await unTurno();
    };
    return { ...montado, pedidos, buscar, enWikidata };
  }
  const LENTA = { demoras: { 'www.wikidata.org': 20 } };
  const CORTADA: RespuestaDelManejador = { status: 499, body: { error: 'error' } };
  const ENCONTRADO = { status: 200, body: { resultados: [{ id: RAUW.id }], exactos: [], parecidas: false } };

  it('un futbolista no aparece, pero su ficha guardada abre y se completa, y se le puede armar una', async () => {
    const { manejar, ficha, looks, conFichaVieja, catalogo } = montarConFotos();
    expect((await manejar({ token: 'token-ana', body: { accion: 'buscar', texto: 'lionel messi' } })).body).toEqual({ resultados: [], exactos: [], parecidas: false });
    conFichaVieja('Q615');
    expect((await ficha('Q615')).body).toEqual({ ficha: catalogo.get('Q615') });
    expect(looksDe(await looks('Q615'))).toHaveLength(4);
    catalogo.delete('Q615');
    expect((await montarConFotos().ficha('Q615')).body).toMatchObject({ ficha: { nombre: 'Lionel Messi', foto_autor: 'Ana' } });
  });

  it('una búsqueda nueva del mismo teléfono corta la anterior, que no hace ningún pedido más', async () => {
    const { buscar, enWikidata, pedidos } = montarBusqueda(LENTA);
    const primera = buscar({ sesion: 'tel', turno: 1 });
    await enWikidata();
    const gastados = pedidos.length;
    const segunda = buscar({ sesion: 'tel', turno: 2, texto: 'rauw a' });
    expect(await primera).toEqual(CORTADA);
    expect(pedidos[gastados - 1]).toMatchObject({ sitio: 'www.wikidata.org', cortado: true });
    expect(await segunda).toMatchObject(ENCONTRADO);
    expect(pedidos.map(({ sitio }) => sitio).slice(gastados)).toEqual(['es.wikipedia.org', 'en.wikipedia.org', 'www.wikidata.org', 'commons.wikimedia.org']);
    expect(consola).not.toHaveBeenCalled(); // no es un error
  });

  it('la que llega tarde se corta a sí misma, aunque la nueva ya haya terminado', async () => {
    const { buscar, pedidos } = montarBusqueda();
    expect(await buscar({ sesion: 'tel', turno: 7 })).toMatchObject(ENCONTRADO);
    const gastados = pedidos.length;
    expect(await buscar({ sesion: 'tel', turno: 6, texto: 'otra cosa' })).toEqual(CORTADA);
    expect(pedidos).toHaveLength(gastados);
  });

  it.each<[string, Record<string, unknown>, Record<string, unknown>, string]>([
    ['dos teléfonos de la misma cuenta', { sesion: 'uno', turno: 1 }, { sesion: 'dos', turno: 2 }, 'token-ana'],
    ['dos cuentas con la misma sesión', { sesion: 'tel', turno: 1 }, { sesion: 'tel', turno: 2 }, 'token-beto'],
    ['una app vieja, que no manda nada', {}, {}, 'token-ana'],
    ['una sesión demasiado larga', { sesion: 'x'.repeat(41), turno: 1 }, { sesion: 'x'.repeat(41), turno: 2 }, 'token-ana'],
    ['un turno que no es un número', { sesion: 'tel', turno: '1' }, { sesion: 'tel', turno: '2' }, 'token-ana'],
    ['un turno negativo o con decimales', { sesion: 'tel', turno: -1 }, { sesion: 'tel', turno: 1.5 }, 'token-ana'],
    ['una sesión que no es un texto', { sesion: 7, turno: 1 }, { sesion: 7, turno: 2 }, 'token-ana'],
  ])('no se cortan entre sí: %s', async (_, una, otra, token) => {
    const { buscar, enWikidata } = montarBusqueda(LENTA);
    const primera = buscar(una);
    await enWikidata();
    const segunda = buscar(otra, { token });
    expect(await primera).toMatchObject(ENCONTRADO);
    expect(await segunda).toMatchObject(ENCONTRADO);
  });

  it('si la app deja de esperar, se corta; si ya se había ido, no se busca', async () => {
    const { buscar, enWikidata, pedidos } = montarBusqueda(LENTA);
    const corte = new AbortController();
    const busqueda = buscar({}, { signal: corte.signal });
    await enWikidata();
    corte.abort();
    expect(await busqueda).toEqual(CORTADA);
    const gastados = pedidos.length;
    expect(await buscar({}, { signal: AbortSignal.abort() })).toEqual(CORTADA);
    expect(pedidos).toHaveLength(gastados);
  });

  it('una ficha a medio armar no se corta: ya se gastó la consulta', async () => {
    const { manejar } = montar();
    expect((await manejar({ token: 'token-ana', body: { accion: 'ficha', id: 'Q1' }, signal: AbortSignal.abort() })).status).toBe(200);
  });

  describe('el registro de los tiempos', () => {
    const lineas = () => tiempos.mock.calls.map((partes) => partes.join(' '));
    const SOLO_TIEMPOS = /^\[referentes\] búsqueda: (?:(?:cuenta|tablas|wikipedia-es|wikipedia-en|wikidata|ocupaciones|fotos|total) \d+(?:, )?)+ ms(?: \((?:sin todas las fotos|cancelada|con error)\))?$/;

    it('es una línea por búsqueda con milisegundos, sin lo que se buscó ni nada de la cuenta', async () => {
      const { buscar, ficha } = montarBusqueda({}, { now: () => new Date() });
      await buscar({ sesion: 'mi-telefono', turno: 1 });
      await buscar({ sesion: 'mi-telefono', turno: 2, texto: 'zzz nadie' });
      await buscar({ sesion: 'mi-telefono', turno: 1 });
      await ficha(RAUW.id);
      expect(lineas()).toHaveLength(3);
      for (const linea of lineas()) expect(linea).toMatch(SOLO_TIEMPOS);
      expect(lineas()[0]).toMatch(/cuenta \d+.*tablas \d+.*wikidata \d+.*fotos \d+.*total \d+ ms$/);
      expect(lineas()[2]).toContain('(cancelada)');
      expect(JSON.stringify([tiempos.mock.calls, consola.mock.calls])).not.toMatch(/rauw|alejandro|zzz|Q\d|ana|mi-telefono/i);
    });

    it('dice si faltaron las fotos o si falló', async () => {
      await montarBusqueda({ caidos: ['commons.wikimedia.org'] }).buscar();
      expect((await montarBusqueda({ caidos: ['es.wikipedia.org', 'en.wikipedia.org'] }).buscar()).status).toBe(502);
      expect(lineas()).toEqual([expect.stringMatching(/ms \(sin todas las fotos\)$/), expect.stringMatching(/ms \(con error\)$/)]);
      for (const linea of lineas()) expect(linea).toMatch(SOLO_TIEMPOS);
    });

    it('un pedido sin cuenta no escribe nada', async () => {
      await montarBusqueda().buscar({}, { token: 'vencido' });
      expect(lineas()).toEqual([]);
    });
  });
});

describe('ficha', () => {
  it('la arma con lo que dice Wikipedia y guarda el género y la foto de Wikimedia, no de la IA', async () => {
    const { ficha, generarEstilo, catalogo, estados } = montar();
    const { status, body } = await ficha('Q100');
    expect(status).toBe(200);
    expect(generarEstilo).toHaveBeenCalledWith({ nombre: 'Julia Retrato', ocupacion: 'cantante', resumenWikipedia: 'Resumen de Julia Retrato.' });
    expect((body as { ficha: FilaReferente }).ficha).toMatchObject({
      wikidata_id: 'Q100',
      genero: 'female',
      descripcion: 'Comodidad con color',
      estilos: ['Streetwear', 'Y2K'],
      prendas: FICHA.prendasClave,
      formalidad_min: 'casual',
      formalidad_max: 'deportivo',
      tolerancia_estampas: null,
      foto_autor: 'Ana',
      foto_licencia: 'CC BY-SA 4.0',
      confianza: 'alta',
    });
    expect(catalogo.size).toBe(1);
    expect(estados()).toEqual(['guardada']);
  });

  it('una foto sin licencia no se guarda: la ficha va sin foto', async () => {
    const { ficha, catalogo } = montar();
    expect((await ficha('Q101')).status).toBe(200);
    expect(catalogo.get('Q101')).toMatchObject({ foto_url: null, foto_autor: null, foto_licencia: null, foto_pagina_url: null });
  });

  it('una ficha guardada no vuelve a llamar a la IA ni a Wikimedia, tampoco para otra cuenta', async () => {
    const { ficha, generarEstilo, pedidos } = montar();
    const primera = await ficha('Q1');
    const antes = pedidos.length;
    expect(await ficha('Q1')).toEqual(primera);
    expect(await ficha('Q1', 'token-beto')).toEqual(primera);
    expect(generarEstilo).toHaveBeenCalledTimes(1);
    expect(pedidos).toHaveLength(antes);
  });

  it('dos pedidos a la vez de la misma persona son una sola consulta a la IA y una sola fila', async () => {
    let terminar: (resultado: ResultadoFicha) => void = () => undefined;
    const { ficha, generarEstilo, catalogo, estados } = montar({}, () => new Promise((resolve) => (terminar = resolve)));
    const pedidos = [ficha('Q1'), ficha('Q1', 'token-beto'), ficha('Q1')];
    while (generarEstilo.mock.calls.length === 0) await unTurno();
    terminar({ tipo: 'ficha', ficha: FICHA });
    const respuestas = await Promise.all(pedidos);
    expect(respuestas.map(({ status }) => status)).toEqual([200, 200, 200]);
    expect(new Set(respuestas.map(({ body }) => JSON.stringify(body))).size).toBe(1);
    expect(generarEstilo).toHaveBeenCalledTimes(1);
    expect(catalogo.size).toBe(1);
    expect(estados()).toEqual(['guardada']);
  });

  it('si el otro pedido no termina nunca, deja de esperar y no arma otra', async () => {
    const { ficha, generarEstilo, generaciones } = montar();
    generaciones.push({ id: 'de-otro', userId: 'beto', persona: 'Q1', estado: 'en_curso' });
    expect(await ficha('Q1')).toEqual({ status: 503, body: { error: 'error' } });
    expect(generarEstilo).not.toHaveBeenCalled();
  });

  it('un menor de edad no tiene ficha aunque la app mande su id', async () => {
    const { ficha, generarEstilo, consultas, estados } = montarConFotos();
    expect(await ficha('Q200')).toEqual({ status: 422, body: { error: 'no_encontrado' } });
    expect(generarEstilo).not.toHaveBeenCalled();
    expect(consultas).toEqual([]);
    expect(estados()).toEqual([]);
  });

  it('con confianza baja no se guarda, y no se le vuelve a preguntar a la IA', async () => {
    const { ficha, generarEstilo, catalogo, estados } = montar({}, async () => ({ tipo: 'sin-informacion' }));
    expect(await ficha('Q1')).toEqual({ status: 422, body: { error: 'sin_informacion' } });
    expect(await ficha('Q1', 'token-beto')).toEqual({ status: 422, body: { error: 'sin_informacion' } });
    expect(generarEstilo).toHaveBeenCalledTimes(1);
    expect(catalogo.size).toBe(0);
    expect(estados()).toEqual(['sin_informacion']);
  });
});

describe('una ficha nueva, con fotos', () => {
  it('elige los looks y arma la ficha en una sola consulta a la IA, y se guarda todo junto', async () => {
    const { ficha, generarEstilo, elegirLooks, looksGuardados, estados } = montarConFotos();
    const { status, body } = await ficha('Q300');
    expect(status).toBe(200);
    expect(body).toEqual({ ficha: expect.objectContaining({ nombre: 'Kanye West', genero: 'male', estilo: 'Vanguardia', descripcion: 'Según sus fotos' }) });
    expect(elegirLooks).toHaveBeenCalledTimes(1);
    expect(generarEstilo).not.toHaveBeenCalled();
    expect(estados()).toEqual(['guardada']);

    // Los que se guardan son los que eligió, en su orden y sin el título.
    const [, candidatas] = elegirLooks.mock.calls[0];
    const { looks, proximoIntento } = looksGuardados.get('Q300')!;
    expect(proximoIntento).toBeNull();
    expect(looks!.map(({ url }) => /(\w+-\d+)\.jpg$/.exec(url)![1])).toEqual(
      candidatas.slice(0, 4).map(({ titulo }) => titulo.split(' ').slice(-2).join('-')),
    );
    for (const look of looks!) expect(Object.keys(look).sort()).toEqual(['miniatura', 'paginaUrl', 'sitio', 'url']);
  });

  it('a la IA le llegan los nombres, el título, el sitio y la miniatura de cada foto; ninguna dirección', async () => {
    const { ficha, elegirLooks } = montarConFotos();
    await ficha('Q300');
    const [persona, candidatas] = elegirLooks.mock.calls[0];
    expect(persona).toEqual({ nombre: 'Kanye West', alias: ['Ye'], instagram: 'ye' });
    expect(candidatas.length).toBeGreaterThan(3);
    for (const candidata of candidatas) expect(Object.keys(candidata).sort()).toEqual(['miniatura', 'sitio', 'titulo']);
    expect(JSON.stringify(candidatas)).not.toContain('http');
  });

  it('a la IA se le avisa cuáles no nombran a nadie; de las guardadas, también', async () => {
    const base = storeEnMemoria();
    const [con, sin] = [1, 2].map((n) => {
      const { titulo, url, miniatura, paginaUrl, sitio } = fotoDePrueba('pinterest', n, 'Kanye West');
      return { titulo, url, miniatura, paginaUrl, sitio };
    });
    await base.store.guardarCandidatas('Q300', { candidatas: [con, { ...sin, titulo: '', sinNombre: true }], fecha: HOY, control: SIN_INTENTOS });
    const { ficha, elegirLooks, looksGuardados } = montarConFotos({ base, elegir: async () => ({ elegidas: [0, 1], ficha: null }) });
    await ficha('Q300');
    expect(elegirLooks.mock.calls[0][1]).toEqual([
      { titulo: con.titulo, sitio: 'Pinterest', miniatura: expect.anything() },
      { titulo: '', sitio: 'Pinterest', sinNombre: true, miniatura: expect.anything() },
    ]);
    for (const look of looksGuardados.get('Q300')!.looks!) expect(Object.keys(look).sort()).toEqual(['miniatura', 'paginaUrl', 'sitio', 'url']);
  });

  it('son las dos páginas de Pinterest, tenga o no Instagram en Wikidata; Google no se usa', async () => {
    for (const [id, persona] of [['Q300', ARTISTA], ['Q1', FAMOSOS[0]]] as const) {
      const { ficha, consultas, looksGuardados } = montarConFotos();
      expect((await ficha(id)).body).toMatchObject({ ficha: { estilo: 'Vanguardia' } });
      const deEse = { nombre: persona.nombre, alias: [] };
      expect(consultas).toEqual([looksEnPinterest(deEse), looksEnPinterest(deEse, TOKEN_DE_PRUEBA)]);
      expect(looksGuardados.get(id)?.looks).toHaveLength(4);
    }
  });

  it('con menos de 3 fotos buenas se arma como siempre, y esas fotos se guardan igual', async () => {
    const { ficha, generarEstilo, looksGuardados } = montarConFotos({ elegir: async () => ({ elegidas: [1, 0], ficha: null }) });
    expect((await ficha('Q300')).body).toMatchObject({ ficha: { estilo: 'Streetwear' } });
    expect(generarEstilo).toHaveBeenCalledTimes(1);
    expect(looksGuardados.get('Q300')).toEqual({ looks: [expect.anything(), expect.anything()], proximoIntento: null });
  });

  it.each<[string, ConFotos, Date | null]>([
    ['sin clave del buscador', { buscadorDeFotos: null }, null],
    ['sin cupo', { buscador: crearBuscadorDePrueba({ fallas: todas(sinCupo()) }) }, EN_20_HORAS],
    ['con una demora', { buscador: crearBuscadorDePrueba({ fallas: todas(demora()) }) }, EN_10_MINUTOS],
    ['si la IA no contesta', { elegir: () => Promise.reject(new GeminiApiError(503, 'The model is overloaded.')) }, EN_10_MINUTOS],
    ['si no se baja ninguna miniatura', { fetchImpl: () => Promise.reject(new TypeError('fetch failed')) }, EN_10_MINUTOS],
  ])('%s: ficha sin fotos y sin error', async (_, roto, proximoIntento) => {
    const { ficha, generarEstilo, looksGuardados, estados } = montarConFotos(roto);
    const { status, body } = await ficha('Q300');
    expect(status).toBe(200);
    expect(body).toMatchObject({ ficha: { nombre: 'Kanye West', estilo: 'Streetwear' } });
    expect(generarEstilo).toHaveBeenCalledTimes(1);
    expect(looksGuardados.get('Q300')).toEqual({ looks: null, proximoIntento });
    expect(estados()).toEqual(['guardada']);
  });

  it('la que se armó sin fotos porque fallaron no las busca de nuevo enseguida; si faltaba la clave, sí', async () => {
    const buscador = crearBuscadorDePrueba({ fallas: todas(sinCupo()) });
    const fallo = montarConFotos({ buscador });
    await fallo.ficha('Q300');
    const gastadas = buscador.consultas.length;
    expect(await fallo.looks('Q300')).toEqual(sinLooks(EN_20_HORAS));
    expect(buscador.consultas).toHaveLength(gastadas);

    const base = storeEnMemoria();
    await montarConFotos({ base, buscadorDeFotos: null }).ficha('Q300');
    expect(looksDe(await montarConFotos({ base }).looks('Q300'))).toHaveLength(4);
  });

  it('si las fotos o la IA se cuelgan, queda tiempo para armarla sin ellas', async () => {
    jest.useFakeTimers({ now: HOY });
    try {
      const now = () => new Date();
      const nunca = () => new Promise<never>(() => undefined);
      const buscador: BuscadorDePrueba = { ...crearBuscadorDePrueba(), buscar: nunca };
      const sinFotos = montarConFotos({ buscador, now });
      const una = sinFotos.ficha('Q300');
      await jest.advanceTimersByTimeAsync(17_000);
      expect(await una).toMatchObject({ status: 200, body: { ficha: { estilo: 'Streetwear' } } });
      expect(sinFotos.elegirLooks).not.toHaveBeenCalled();

      const sinIA = montarConFotos({ elegir: nunca, now });
      const otra = sinIA.ficha('Q300');
      await jest.advanceTimersByTimeAsync(38_000);
      expect(await otra).toMatchObject({ status: 200, body: { ficha: { estilo: 'Streetwear' } } });
      expect(sinIA.looksGuardados.get('Q300')?.looks).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('si no queda tiempo para armar nada, avisa y no cuenta en el límite', async () => {
    jest.useFakeTimers({ now: HOY });
    try {
      const nunca = () => new Promise<never>(() => undefined);
      const colgada = montarConFotos({ elegir: nunca, generarEstilo: nunca, now: () => new Date() });
      const una = colgada.ficha('Q300');
      await jest.advanceTimersByTimeAsync(48_000);
      expect(await una).toEqual({ status: 503, body: { error: 'error' } });
      expect(colgada.estados()).toEqual(['fallida']);
      expect(colgada.catalogo.size).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('el próximo intento de alguien que no llegó a tener ficha usa las fotos que ya se encontraron', async () => {
    const base = storeEnMemoria();
    const buscador = crearBuscadorDePrueba();
    const sinIA = () => Promise.reject(new GeminiApiError(503, 'The model is overloaded.'));
    expect((await montarConFotos({ base, buscador, elegir: sinIA, generarEstilo: sinIA }).ficha('Q300')).status).toBe(503);
    expect(base.estados()).toEqual(['fallida']);
    expect((await montarConFotos({ base, buscador }).ficha('Q300')).body).toMatchObject({ ficha: { estilo: 'Vanguardia' } });
    expect(buscador.consultas).toHaveLength(2);
  });
});

describe('los looks de una ficha que ya existe', () => {
  it('una ficha vieja se rehace con sus fotos, sin gastar el límite ni tocar el nombre, el género o la foto', async () => {
    const { looks, conFichaVieja, generarEstilo, elegirLooks, estados, catalogo } = montarConFotos();
    conFichaVieja();
    const respuesta = await looks('Q300');
    expect(respuesta.status).toBe(200);
    expect(looksDe(respuesta)).toHaveLength(4);
    expect(respuesta.body).toMatchObject({ ficha: { estilo: 'Vanguardia', descripcion: 'Según sus fotos' } });
    expect(catalogo.get('Q300')).toEqual((respuesta.body as { ficha: unknown }).ficha);
    for (const campo of ['wikidata_id', 'nombre', 'genero', 'foto_url', 'foto_licencia'] as const) {
      expect(catalogo.get('Q300')![campo]).toBe(FICHA_VIEJA[campo]);
    }
    expect(elegirLooks).toHaveBeenCalledTimes(1);
    expect(generarEstilo).not.toHaveBeenCalled();
    expect(estados()).toEqual([]);
  });

  it('se rehace una sola vez aunque dos personas la abran a la vez, y las dos ven lo mismo', async () => {
    let terminar: () => void = () => undefined;
    const elegir = () => new Promise<Awaited<ReturnType<ElegirLooksYFicha>>>((resolve) => (terminar = () => resolve({ elegidas: [2, 0, 1], ficha: FICHA_DE_FOTOS })));
    const { looks, conFichaVieja, elegirLooks, consultas } = montarConFotos({ elegir });
    conFichaVieja();
    const pedidos = [looks('Q300'), looks('Q300', 'token-beto'), looks('Q300')];
    while (elegirLooks.mock.calls.length === 0) await unTurno();
    terminar();
    const respuestas = await Promise.all(pedidos);
    expect(new Set(respuestas.map((una) => JSON.stringify(una))).size).toBe(1);
    expect(respuestas[1].body).toMatchObject({ looks: [{}, {}, {}], ficha: { estilo: 'Vanguardia' } });
    expect(elegirLooks).toHaveBeenCalledTimes(1);
    expect(consultas).toHaveLength(2);
  });

  it('un artista ya buscado no gasta otra búsqueda, tampoco para otra cuenta', async () => {
    const { ficha, looks, elegirLooks, pedidos, consultas } = montarConFotos();
    await ficha('Q300');
    const antes = pedidos.length;
    const primera = await looks('Q300');
    expect(looksDe(primera)).toHaveLength(4);
    expect(await looks('Q300', 'token-beto')).toEqual(primera);
    await ficha('Q300', 'token-beto');
    expect(consultas).toHaveLength(2);
    expect(elegirLooks).toHaveBeenCalledTimes(1);
    expect(pedidos).toHaveLength(antes);
  });

  it('un artista ya buscado no gasta otra búsqueda cuando la IA falló y se reintenta a los 10 minutos', async () => {
    const { looks, conFichaVieja, elegirLooks, reloj, consultas, looksGuardados } = montarConFotos();
    conFichaVieja();
    elegirLooks.mockRejectedValueOnce(new GeminiApiError(503, 'The model is overloaded.'));
    expect(await looks('Q300')).toEqual(sinLooks(EN_10_MINUTOS));
    expect(looksGuardados.get('Q300')).toEqual({ looks: null, proximoIntento: EN_10_MINUTOS });
    reloj.hora += 9 * MINUTO;
    expect(await looks('Q300')).toEqual(sinLooks(EN_10_MINUTOS));
    expect(elegirLooks).toHaveBeenCalledTimes(1);
    reloj.hora += MINUTO;
    expect(looksDe(await looks('Q300'))).toHaveLength(4);
    expect(consultas).toHaveLength(2);
  });

  it('las fotos encontradas hace más de 25 días se buscan de nuevo: sus miniaturas vencen', async () => {
    const { looks, conFichaVieja, elegirLooks, reloj, consultas } = montarConFotos();
    conFichaVieja();
    elegirLooks.mockRejectedValueOnce(new GeminiApiError(503, 'The model is overloaded.'));
    await looks('Q300');
    reloj.hora += 26 * 24 * HORA;
    expect(looksDe(await looks('Q300'))).toHaveLength(4);
    expect(consultas).toHaveLength(4);
  });

  it('con menos de 3 fotos buenas el texto queda como estaba, y es definitivo', async () => {
    const { looks, conFichaVieja, generarEstilo, catalogo, consultas, reloj } = montarConFotos({ elegir: async () => ({ elegidas: [0, 1], ficha: FICHA_DE_FOTOS }) });
    conFichaVieja();
    const respuesta = await looks('Q300');
    expect(respuesta.body).toEqual({ looks: [expect.anything(), expect.anything()], ficha: null, proximoIntento: null });
    expect(catalogo.get('Q300')).toEqual(FICHA_VIEJA);
    expect(generarEstilo).not.toHaveBeenCalled();
    reloj.hora += 365 * 24 * HORA;
    expect(looksDe(await looks('Q300'))).toHaveLength(2);
    expect(consultas).toHaveLength(2);
  });

  it('si se buscó bien y no hay fotos, o ninguna sirve, no se busca nunca más', async () => {
    const vacio = montarConFotos({ buscador: crearBuscadorDePrueba({ cantidad: 0 }) });
    const ninguna = montarConFotos({ elegir: async () => ({ elegidas: [], ficha: null }) });
    for (const { looks, conFichaVieja, reloj, consultas, looksGuardados } of [vacio, ninguna]) {
      conFichaVieja();
      expect(await looks('Q300')).toEqual(sinLooks(null));
      expect(looksGuardados.get('Q300')).toEqual({ looks: [], proximoIntento: null });
      reloj.hora += 365 * 24 * HORA;
      expect(looksDe(await looks('Q300'))).toEqual([]);
      expect(consultas).toHaveLength(2);
    }
    expect(vacio.elegirLooks).not.toHaveBeenCalled(); // sin candidatas no se gasta la consulta
  });

  it('si no se pudo bajar la mayoría de las miniaturas y quedaron menos de 3 buenas, se ven esas y se prueba de nuevo sin buscar', async () => {
    let queBajan = 2;
    const fetchImpl = (async () => (queBajan-- > 0 ? respuestaDeImagen().respuesta : Promise.reject(new TypeError('fetch failed')))) as typeof fetch;
    const { looks, conFichaVieja, elegirLooks, looksGuardados, catalogo, consultas, reloj } = montarConFotos({
      fetchImpl,
      elegir: async (_, { length }) => ({ elegidas: Array.from({ length }, (_v, i) => i), ficha: FICHA_DE_FOTOS }),
    });
    conFichaVieja();
    const primera = await looks('Q300');
    expect(looksDe(primera)).toHaveLength(2);
    expect(proximoDe(primera)).toBe(EN_10_MINUTOS.toISOString());
    expect(elegirLooks.mock.calls[0][1]).toHaveLength(2); // la que no se bajó no se le muestra
    expect(catalogo.get('Q300')).toEqual(FICHA_VIEJA); // con dos no alcanza para rehacer el texto
    reloj.hora += 10 * MINUTO;
    queBajan = Infinity;
    expect(looksDe(await looks('Q300'))).toHaveLength(8);
    expect(looksGuardados.get('Q300')?.proximoIntento).toBeNull();
    expect(consultas).toHaveLength(2);
  });

  it.each<[string, ConFotos, number]>([
    ['el buscador, sin cupo', { buscador: crearBuscadorDePrueba({ fallas: todas(sinCupo()) }) }, 20 * HORA],
    ['Gemini', { elegir: () => Promise.reject(new GeminiApiError(400, 'API key not valid.')) }, 10 * MINUTO],
    [
      'Wikimedia',
      { wikimedia: createWikimedia({ fetchImpl: crearWikimediaDePrueba({ personas: [ARTISTA], caidos: ['www.wikidata.org'] }).fetchImpl, sleep: async () => undefined }) },
      10 * MINUTO,
    ],
  ])('si falla %s no es un error: la ficha queda como estaba y se reintenta más tarde', async (_, roto, espera) => {
    const { looks, ficha, conFichaVieja, estados, looksGuardados, reloj, catalogo } = montarConFotos(roto);
    conFichaVieja();
    const proximo = new Date(HOY.getTime() + espera);
    expect(await looks('Q300')).toEqual(sinLooks(proximo));
    expect(consola).toHaveBeenCalled();
    expect(looksGuardados.get('Q300')).toEqual({ looks: null, proximoIntento: proximo });
    reloj.hora += espera;
    expect(await looks('Q300')).toEqual(sinLooks(new Date(reloj.hora + espera))); // volvió a probar
    expect((await ficha('Q300')).body).toEqual({ ficha: FICHA_VIEJA });
    expect(catalogo.get('Q300')).toEqual(FICHA_VIEJA);
    expect(estados()).toEqual([]);
  });

  it('sin la clave del buscador no se posterga ni se gasta nada: el día que se carga, se completan', async () => {
    const base = storeEnMemoria();
    const sinClave = montarConFotos({ base, buscadorDeFotos: null });
    sinClave.conFichaVieja();
    expect(await sinClave.looks('Q300')).toEqual(sinLooks(HOY)); // se puede reintentar ya
    expect(base.looksGuardados.size).toBe(0);
    expect(sinClave.pedidos).toHaveLength(0);
    expect(looksDe(await montarConFotos({ base }).looks('Q300'))).toHaveLength(4);
  });

  it('sin la clave de Gemini se ven los guardados; los demás no se reservan', async () => {
    const { looks, conFichaVieja, looksGuardados, consultas } = montarConFotos({ elegirLooks: null });
    conFichaVieja();
    expect(await looks('Q300')).toEqual({ status: 503, body: { error: 'no_disponible' } });
    expect(looksGuardados.size).toBe(0);
    expect(consultas).toEqual([]);
    looksGuardados.set('Q300', { looks: [], proximoIntento: null });
    expect((await looks('Q300')).status).toBe(200);
  });

  it('si quien los está eligiendo no termina nunca, deja de esperar; la reserva colgada vence a los 2 minutos', async () => {
    const { looks, conFichaVieja, looksGuardados, elegirLooks, reloj } = montarConFotos();
    conFichaVieja();
    looksGuardados.set('Q300', { looks: null, proximoIntento: reservaDesde(HOY) });
    expect(await looks('Q300')).toEqual({ status: 503, body: { error: 'error' } });
    expect(elegirLooks).not.toHaveBeenCalled();
    reloj.hora += 2 * MINUTO + 1;
    expect(looksDe(await looks('Q300'))).toHaveLength(4);
  });

  it('si la IA se cuelga se corta a los 48 segundos', async () => {
    jest.useFakeTimers({ now: HOY });
    try {
      const colgada = montarConFotos({ elegir: () => new Promise(() => undefined), now: () => new Date() });
      colgada.conFichaVieja();
      const una = colgada.looks('Q300');
      await jest.advanceTimersByTimeAsync(48_000);
      expect(await una).toEqual(sinLooks(new Date(EN_10_MINUTOS.getTime() + 48_000)));
      expect(colgada.looksGuardados.get('Q300')?.looks).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('sin ficha en el catálogo no se busca nada', async () => {
    const { looks, pedidos, consultas } = montarConFotos();
    expect(await looks('Q300')).toEqual({ status: 422, body: { error: 'no_encontrado' } });
    expect(pedidos).toHaveLength(0);
    expect(consultas).toEqual([]);
  });

  it('quien ya no pasa la revisión, como un menor de edad, no tiene fotos aunque alguien le haya hecho una ficha', async () => {
    const { looks, conFichaVieja, elegirLooks, consultas } = montarConFotos();
    conFichaVieja('Q200');
    expect(await looks('Q200')).toEqual(sinLooks(null)); // no falló nada: no hay qué reintentar
    expect(await looks('Q200')).toEqual(sinLooks(null));
    expect(consultas).toEqual([]);
    expect(elegirLooks).not.toHaveBeenCalled();
  });

  it(`si la IA se equivoca de número, repite o manda de más, van las que existen y como mucho ${MAX_LOOKS}`, async () => {
    const elegidas = [99, -1, 1, 1, 0, ...Array.from({ length: 30 }, (_, i) => i)];
    const { looks, conFichaVieja, elegirLooks } = montarConFotos({ buscador: crearBuscadorDePrueba({ cantidad: 10 }), elegir: async () => ({ elegidas, ficha: FICHA_DE_FOTOS }) });
    conFichaVieja();
    const elegidos = looksDe(await looks('Q300'));
    const cantidad = elegirLooks.mock.calls[0][1].length;
    expect(elegidos).toHaveLength(Math.min(MAX_LOOKS, cantidad));
    expect(new Set(elegidos.map(({ url }) => url)).size).toBe(elegidos.length);
  });

  it('si no se pueden guardar, la ficha queda como estaba y se suelta la reserva', async () => {
    const base = storeEnMemoria();
    const store = { ...base.store, guardarLooks: () => Promise.reject(new StoreError('23514', 'violates check constraint')) };
    const { looks, conFichaVieja } = montarConFotos({ base, store });
    conFichaVieja();
    expect(await looks('Q300')).toEqual(sinLooks(EN_10_MINUTOS));
    expect(base.looksGuardados.get('Q300')?.proximoIntento).toEqual(EN_10_MINUTOS);
  });

  it('si otra persona los guardó antes, valen los de ella', async () => {
    const base = storeEnMemoria();
    const LOOK: LookReferente = { url: 'https://a.com/1.jpg', miniatura: 'https://b.com/1.jpg', paginaUrl: 'https://a.com/1', sitio: 'GQ' };
    const store: ReferentesStore = {
      ...base.store,
      async guardarLooks(id) {
        base.looksGuardados.set(id, { looks: [LOOK], proximoIntento: null });
        return null;
      },
    };
    const { looks, conFichaVieja } = montarConFotos({ base, store });
    conFichaVieja();
    expect(await looks('Q300')).toEqual({ status: 200, body: { looks: [LOOK], ficha: FICHA_VIEJA, proximoIntento: null } });
    expect(base.looksGuardados.get('Q300')?.looks).toEqual([LOOK]);
  });
});

/** De qué búsquedas salieron. */
const sonDe = (looks: LookReferente[]) => new Set(looks.map(({ url }) => /(\w+)-\d+\.jpg$/.exec(url)![1].replace('pinterest2', 'pinterest_2')));

type Contadas = ConFotos & OpcionesDeBuscador;

/** La IA elige todas las que ve. Son 6 fotos por búsqueda: con una sola página de Pinterest alcanza. */
function montarContando({ cantidad = 6, fallas = {}, ...extra }: Contadas = {}) {
  const elegir: ElegirLooksYFicha = async (_, { length }) => ({ elegidas: Array.from({ length }, (_v, i) => i), ficha: FICHA_DE_FOTOS });
  const montado = montarConFotos({ buscador: crearBuscadorDePrueba({ cantidad, fallas }), elegir, ...extra });
  montado.conFichaVieja();
  return {
    ...montado,
    /** De dónde fue cada búsqueda, desde la número `desde`. */
    origenes: (desde = 0) => montado.consultas.slice(desde).map(origenDe),
    pasan: (ms: number) => void (montado.reloj.hora += ms),
    arreglar: () => (Object.keys(fallas) as OrigenDePrueba[]).forEach((origen) => delete fallas[origen]),
  };
}

describe('el respaldo de Google', () => {
  const POCAS = { pinterest: 3, pinterest_2: 2, google: 4 };
  const UNA_TANDA = ['pinterest', 'pinterest_2', 'google'];

  it('si de Pinterest quedan menos de 6 fotos se usa una sola vez, y los looks salen de los dos', async () => {
    const { looks, consultas, origenes, pasan } = montarContando({ cantidad: POCAS });
    const primera = await looks('Q300');
    expect(origenes()).toEqual(UNA_TANDA);
    expect(consultas[2]).toEqual(looksEnGoogle({ nombre: ARTISTA.nombre, alias: [] }));
    expect(looksDe(primera)).toHaveLength(9);
    expect(sonDe(looksDe(primera))).toEqual(new Set(UNA_TANDA));
    expect(proximoDe(primera)).toBeNull();
    pasan(365 * 24 * HORA);
    expect(looksDe(await looks('Q300', 'token-beto'))).toEqual(looksDe(primera));
    expect(consultas).toHaveLength(3);
  });

  it('con 6 no se usa; si 6 no pasan el filtro, sí', async () => {
    const seis = { pinterest: 3, pinterest_2: 3, google: 4 };
    const justas = montarContando({ cantidad: seis });
    expect(looksDe(await justas.looks('Q300'))).toHaveLength(6);
    expect(justas.origenes()).toEqual(['pinterest', 'pinterest_2']);

    const buscador = crearBuscadorDePrueba({ cantidad: seis });
    const buscar = buscador.buscar;
    buscador.buscar = async (consulta) => {
      const pagina = await buscar(consulta);
      return { ...pagina, fotos: pagina.fotos.map((foto, i) => (i === 0 && consulta.en === 'pinterest' ? { ...foto, esProducto: true } : foto)) };
    };
    const conPrecio = montarContando({ buscador });
    expect(looksDe(await conPrecio.looks('Q300'))).toHaveLength(8);
    expect(conPrecio.origenes()).toEqual(UNA_TANDA);
  });

  it('una sola vez aunque después falle la IA y se reintente', async () => {
    const { looks, elegirLooks, pasan, origenes } = montarContando({ cantidad: POCAS });
    elegirLooks.mockRejectedValueOnce(new GeminiApiError(503, 'The model is overloaded.'));
    expect(await looks('Q300')).toEqual(sinLooks(EN_10_MINUTOS));
    pasan(10 * MINUTO);
    expect(looksDe(await looks('Q300'))).toHaveLength(9);
    expect(origenes()).toEqual(UNA_TANDA);
  });

  it('una sola vez aunque lo abran dos cuentas a la vez, y después para elegir fotos', async () => {
    const { looks, manejar, origenes } = montarContando({ cantidad: POCAS });
    const [una, otra] = await Promise.all([looks('Q300'), looks('Q300', 'token-beto')]);
    expect(looksDe(otra)).toEqual(looksDe(una));
    expect((await manejar({ token: 'token-beto', body: { accion: 'candidatas', id: 'Q300' } })).status).toBe(200);
    expect(origenes()).toEqual(UNA_TANDA);
  });

  it('una sola vez aunque haya que completar Pinterest y sigan siendo pocas', async () => {
    const fallas: Fallas = { pinterest: demora() };
    const { looks, pasan, origenes, candidatasGuardadas } = montarContando({ cantidad: { pinterest: 1, pinterest_2: 1, google: 1 }, fallas });
    await looks('Q300');
    expect(origenes()).toEqual(['pinterest', 'google']);
    expect(candidatasGuardadas.get('Q300')!.control).toMatchObject({ faltan: ['pinterest'], respaldoUsado: true });
    delete fallas.pinterest;
    fallas.pinterest_2 = demora();
    pasan(10 * MINUTO);
    await looks('Q300');
    delete fallas.pinterest_2;
    pasan(10 * MINUTO);
    const completa = await looks('Q300');
    expect(origenes(2)).toEqual(['pinterest', 'pinterest_2', 'pinterest_2']);
    expect(looksDe(completa)).toHaveLength(3);
    expect(proximoDe(completa)).toBeNull();
  });

  it.each([['recién vencidas', 25 * 24 * HORA + MINUTO], ['vencidas hace dos días', 27 * 24 * HORA]])('una sola vez aunque se renueven fotos %s y no haya traído nada', async (_, edad) => {
    const fallas: Fallas = {};
    const { looks, manejar, pasan, origenes, candidatasGuardadas } = montarContando({ cantidad: { pinterest: 6 }, fallas });
    await looks('Q300');
    const primeras = origenes().length;
    const elegir = () => manejar({ token: 'token-beto', body: { accion: 'candidatas', id: 'Q300' } });
    pasan(edad);
    fallas.pinterest = demora();
    for (let i = 0; i < 2; i++) {
      await elegir();
      pasan(10 * MINUTO);
    }
    expect(origenes(primeras)).toEqual(['pinterest', 'google', 'pinterest']);
    expect(candidatasGuardadas.get('Q300')!.candidatas).toHaveLength(6); // las usan las versiones personales
    delete fallas.pinterest;
    expect((await elegir()).status).toBe(200);
    expect(origenes(primeras)).toEqual(['pinterest', 'google', 'pinterest', 'pinterest', 'pinterest_2']);
    expect(candidatasGuardadas.get('Q300')!.control.faltan).toEqual([]);
  });

  it('una renovación que quedó a medias y sin fotos se empieza de nuevo a los dos días: no se pierden las guardadas', async () => {
    const fallas: Fallas = {};
    const cantidad = { pinterest: 6, pinterest_2: 2 };
    const buscador = crearBuscadorDePrueba({ cantidad, fallas });
    const { looks, manejar, pasan, origenes, candidatasGuardadas } = montarContando({ buscador });
    await looks('Q300');
    const elegir = () => manejar({ token: 'token-beto', body: { accion: 'candidatas', id: 'Q300' } });
    pasan(27 * 24 * HORA);
    const buscar = buscador.buscar;
    buscador.buscar = async (consulta) => {
      const pagina = await buscar(consulta);
      return { ...pagina, fotos: pagina.fotos.map((foto) => ({ ...foto, esProducto: true })) }; // ninguna sirve
    };
    fallas.pinterest_2 = demora();
    await elegir();
    expect(origenes(2)).toEqual(['pinterest', 'pinterest_2', 'google']);
    expect(candidatasGuardadas.get('Q300')!).toMatchObject({ candidatas: { length: 8 }, control: { faltan: ['pinterest_2'], respaldoUsado: true } });
    buscador.buscar = buscar;
    delete fallas.pinterest_2;
    pasan(60 * 24 * HORA);
    expect((await elegir()).status).toBe(200);
    expect(origenes(5)).toEqual(['pinterest', 'pinterest_2']);
    expect(candidatasGuardadas.get('Q300')!.candidatas).toHaveLength(8);
    expect(candidatasGuardadas.get('Q300')!.control).toMatchObject({ faltan: [], proximo: null });
  });

  it('si la función se corta al renovar fotos vencidas, no queda pendiente lo que faltaba de las viejas', async () => {
    const fallas: Fallas = { pinterest_2: demora() };
    const buscador = crearBuscadorDePrueba({ cantidad: 6, fallas });
    const { looks, pasan, origenes, candidatasGuardadas } = montarContando({ buscador });
    await looks('Q300');
    expect(candidatasGuardadas.get('Q300')!.control.faltan).toEqual(['pinterest_2']);
    delete fallas.pinterest_2;
    pasan(27 * 24 * HORA);
    const buscar = buscador.buscar;
    let empezo = false;
    buscador.buscar = () => ((empezo = true), new Promise<never>(() => undefined));
    void looks('Q300');
    while (!empezo) await unTurno();
    buscador.buscar = buscar;
    pasan(2 * MINUTO + 1);
    const antes = origenes().length;
    expect(looksDe(await looks('Q300', 'token-beto')).length).toBeGreaterThan(0);
    expect(origenes(antes)).toEqual(['pinterest', 'pinterest_2']);
  });

  it('si falla el respaldo se repite solo él, y lo de Pinterest se ve mientras tanto', async () => {
    const { looks, pasan, arreglar, origenes } = montarContando({ cantidad: { pinterest: 3, google: 4 }, fallas: { google: raro() } });
    const primera = await looks('Q300');
    expect(looksDe(primera)).toHaveLength(3);
    expect(proximoDe(primera)).toBe(EN_10_MINUTOS.toISOString());
    arreglar();
    pasan(10 * MINUTO);
    const completa = await looks('Q300');
    expect(looksDe(completa)).toHaveLength(7);
    expect(proximoDe(completa)).toBeNull();
    expect(origenes()).toEqual([...UNA_TANDA, 'google']);
  });

  it('si no queda tiempo no se pide: es lo único que falta para la próxima', async () => {
    jest.useFakeTimers({ now: HOY });
    try {
      const buscador = crearBuscadorDePrueba({ cantidad: POCAS });
      const buscar = buscador.buscar;
      buscador.buscar = (consulta) => new Promise((resolve) => setTimeout(() => resolve(buscar(consulta)), 7_000));
      const { looks, origenes, candidatasGuardadas } = montarContando({ buscador, now: () => new Date() });
      const una = looks('Q300');
      await jest.advanceTimersByTimeAsync(14_000);
      expect(looksDe(await una)).toHaveLength(5);
      expect(origenes()).toEqual(['pinterest', 'pinterest_2']);
      expect(candidatasGuardadas.get('Q300')!.control).toMatchObject({ faltan: ['google'], intentos: 1, proximo: new Date(EN_10_MINUTOS.getTime() + 14_000) });
      jest.setSystemTime(EN_10_MINUTOS.getTime() + 14_000);
      const otra = looks('Q300');
      await jest.advanceTimersByTimeAsync(7_000);
      expect(looksDe(await otra)).toHaveLength(9);
      expect(origenes()).toEqual(UNA_TANDA);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each<[string, () => unknown]>([
    ['sin cupo', sinCupo],
    ['con una clave inválida', () => new BuscadorDeFotosError('clave', 'SerpApi no aceptó la clave.')],
  ])('%s no se usa: es la misma clave', async (_, falla) => {
    for (const origen of ['pinterest', 'pinterest_2'] as const) {
      const { looks, arreglar, pasan, origenes } = montarContando({ cantidad: POCAS, fallas: { [origen]: falla() } });
      expect(proximoDe(await looks('Q300'))).toBe(EN_20_HORAS.toISOString());
      expect(origenes()).toEqual(origen === 'pinterest' ? ['pinterest'] : ['pinterest', 'pinterest_2']);
      // Sigue haciendo falta: se usa cuando vuelve el cupo.
      arreglar();
      pasan(20 * HORA);
      expect(looksDe(await looks('Q300'))).toHaveLength(9);
      expect(origenes().filter((una) => una === 'google')).toHaveLength(1);
    }
  });
});

describe('la página 2 que quedó pendiente', () => {
  /** Los 6 looks de la página 1, con la 2 guardada para pedirla después, y los 10 minutos ya pasados. */
  async function conLaPagina2Pendiente(falla: unknown) {
    const fallas: Fallas = { pinterest_2: falla };
    const montado = montarContando({ fallas });
    const primera = await montado.looks('Q300');
    expect(proximoDe(primera)).toBe(EN_10_MINUTOS.toISOString()); // recién la había dado Pinterest: vale repetirla
    expect(montado.candidatasGuardadas.get('Q300')!.control).toMatchObject({ faltan: ['pinterest_2'], siguiente: TOKEN_DE_PRUEBA });
    montado.pasan(10 * MINUTO);
    return { ...montado, fallas, anteriores: looksDe(primera) };
  }

  it('si SerpApi ya no la reconoce no se pide nunca más, y los looks quedan completos', async () => {
    const { looks, pasan, origenes, anteriores, candidatasGuardadas } = await conLaPagina2Pendiente(raro());
    const respuesta = await looks('Q300');
    expect(looksDe(respuesta)).toEqual(anteriores);
    expect(proximoDe(respuesta)).toBeNull();
    expect(candidatasGuardadas.get('Q300')!.control).toEqual({ faltan: [], dia: '2026-12-28', intentos: 2, proximo: null });
    pasan(24 * HORA);
    await looks('Q300');
    expect(origenes()).toEqual(['pinterest', 'pinterest_2', 'pinterest_2']);
  });

  it.each<[string, () => unknown, number]>([
    ['la red', demora, 10 * MINUTO],
    ['el cupo', sinCupo, 20 * HORA],
  ])('si vuelve a fallar por %s, sigue pendiente', async (_, falla, espera) => {
    const { looks, fallas, pasan, consultas, origenes } = await conLaPagina2Pendiente(raro());
    fallas.pinterest_2 = falla();
    expect(looksDe(await looks('Q300'))).toHaveLength(6);
    delete fallas.pinterest_2;
    pasan(espera);
    const completa = await looks('Q300');
    expect(looksDe(completa)).toHaveLength(MAX_LOOKS);
    expect(proximoDe(completa)).toBeNull();
    expect(origenes(1)).toEqual(['pinterest_2', 'pinterest_2', 'pinterest_2']);
    expect(consultas[3]).toEqual(looksEnPinterest({ nombre: ARTISTA.nombre, alias: [] }, TOKEN_DE_PRUEBA));
  });

  it('después de los 25 días se empieza de nuevo, sin usar la que estaba guardada', async () => {
    const { manejar, pasan, arreglar, origenes, looksGuardados } = await conLaPagina2Pendiente(demora());
    looksGuardados.set('Q300', { looks: [], proximoIntento: null });
    arreglar();
    pasan(26 * 24 * HORA);
    expect((await manejar({ token: 'token-ana', body: { accion: 'candidatas', id: 'Q300' } })).status).toBe(200);
    expect(origenes(2)).toEqual(['pinterest', 'pinterest_2']);
  });
});

describe('cuando falla una búsqueda de fotos', () => {
  it('si falla la página 2 se ven las fotos de la 1, y después se repite solo la que falló', async () => {
    const { looks, consultas, origenes, pasan, arreglar, elegirLooks, looksGuardados } = montarContando({ fallas: { pinterest_2: demora() } });
    const primera = await looks('Q300');
    expect(origenes()).toEqual(['pinterest', 'pinterest_2']);
    expect(looksDe(primera)).toHaveLength(6);
    expect(sonDe(looksDe(primera))).toEqual(new Set(['pinterest']));
    expect(primera.body).toMatchObject({ ficha: { estilo: 'Vanguardia' }, proximoIntento: EN_10_MINUTOS.toISOString() });
    expect(looksGuardados.get('Q300')).toEqual({ looks: looksDe(primera), proximoIntento: EN_10_MINUTOS });

    // Hasta que pasan los 10 minutos se ven esas, en el acto, y no se gasta nada.
    arreglar();
    pasan(10 * MINUTO - 1);
    expect(looksDe(await looks('Q300', 'token-beto'))).toEqual(looksDe(primera));
    expect(consultas).toHaveLength(2);
    expect(elegirLooks).toHaveBeenCalledTimes(1);

    pasan(1);
    const completa = await looks('Q300');
    expect(consultas.slice(2)).toEqual([consultas[1]]); // la misma, con lo que había devuelto la primera
    expect(proximoDe(completa)).toBeNull();
    expect(looksDe(completa)).toHaveLength(12); // eligió entre las viejas y las nuevas
    expect(sonDe(looksDe(completa))).toEqual(new Set(['pinterest', 'pinterest_2']));
    pasan(365 * 24 * HORA);
    expect(looksDe(await looks('Q300'))).toEqual(looksDe(completa));
    expect(consultas).toHaveLength(3);
  });

  it('si falla la página 1 la ficha se arma con las del respaldo, y después se pide Pinterest entero', async () => {
    const { ficha, looks, catalogo, origenes, pasan, arreglar, generarEstilo, looksGuardados, candidatasGuardadas } = montarContando({ fallas: { pinterest: demora() } });
    catalogo.clear();
    expect((await ficha('Q300')).body).toMatchObject({ ficha: { estilo: 'Vanguardia' } });
    expect(generarEstilo).not.toHaveBeenCalled();
    expect(origenes()).toEqual(['pinterest', 'google']);
    expect(sonDe(looksGuardados.get('Q300')!.looks!)).toEqual(new Set(['google']));
    expect(looksGuardados.get('Q300')!.proximoIntento).toEqual(EN_10_MINUTOS);
    arreglar();
    pasan(10 * MINUTO);
    const completa = await looks('Q300');
    expect(proximoDe(completa)).toBeNull();
    expect(sonDe(looksDe(completa))).toContain('pinterest');
    expect(origenes(2)).toEqual(['pinterest', 'pinterest_2']);
    expect(candidatasGuardadas.get('Q300')!.candidatas).toHaveLength(18);
  });

  it.each<[string, unknown]>([
    ['una demora', demora()],
    ['algo raro del proveedor', raro()],
    ['un error que no es del buscador', new TypeError('x')],
  ])('%s no bloquea al artista 20 horas: a los 10 minutos se busca otra vez', async (_, falla) => {
    const { looks, consultas, origenes, pasan, arreglar } = montarContando({ fallas: todas(falla) });
    expect(await looks('Q300')).toEqual(sinLooks(EN_10_MINUTOS));
    arreglar();
    pasan(9 * MINUTO);
    expect(await looks('Q300')).toEqual(sinLooks(EN_10_MINUTOS));
    expect(consultas).toHaveLength(2);
    pasan(MINUTO);
    const respuesta = await looks('Q300');
    expect(looksDe(respuesta)).toHaveLength(12);
    expect(proximoDe(respuesta)).toBeNull();
    expect(origenes()).toEqual(['pinterest', 'google', 'pinterest', 'pinterest_2']);
  });

  it.each<[string, () => unknown]>([
    ['sin cupo', sinCupo],
    ['con una clave inválida', () => new BuscadorDeFotosError('clave', 'SerpApi no aceptó la clave.')],
  ])('%s sí se esperan 20 horas, también si solo fue una y la otra se demoró', async (_, falla) => {
    for (const fallas of [todas(falla()), { pinterest: demora(), google: falla() }]) {
      const { looks, consultas, pasan, arreglar } = montarContando({ fallas });
      expect(await looks('Q300')).toEqual(sinLooks(EN_20_HORAS));
      const gastadas = consultas.length;
      arreglar();
      pasan(20 * HORA - 1);
      expect(await looks('Q300')).toEqual(sinLooks(EN_20_HORAS));
      expect(consultas).toHaveLength(gastadas);
      pasan(1);
      expect(looksDe(await looks('Q300'))).toHaveLength(12);
    }
  });

  it('el cuarto intento del día no gasta nada; a la medianoche de Argentina se puede de nuevo', async () => {
    const { looks, consultas, pasan, arreglar, reloj, looksGuardados } = montarContando({ fallas: todas(demora()) });
    for (const esperado of [10 * MINUTO, 20 * MINUTO]) {
      expect(await looks('Q300')).toEqual(sinLooks(new Date(HOY.getTime() + esperado)));
      pasan(10 * MINUTO);
    }
    expect(await looks('Q300')).toEqual(sinLooks(MEDIANOCHE)); // falló el tercero
    expect(consultas).toHaveLength(6);
    arreglar();
    pasan(10 * MINUTO);
    expect(await looks('Q300', 'token-beto')).toEqual(sinLooks(MEDIANOCHE)); // el tope es de todas las cuentas juntas
    looksGuardados.set('Q300', { looks: null, proximoIntento: null }); // aunque la fila de la ficha diga que se puede
    expect(await looks('Q300')).toEqual(sinLooks(MEDIANOCHE));
    expect(consultas).toHaveLength(6);
    reloj.hora = MEDIANOCHE.getTime();
    expect(looksDe(await looks('Q300'))).toHaveLength(12);
    expect(consultas).toHaveLength(8);
  });

  it('una ficha nueva cuenta en el mismo tope: con 3 en el día se arma sin buscar fotos', async () => {
    const sinIA = () => Promise.reject(new GeminiApiError(503, 'The model is overloaded.'));
    const base = storeEnMemoria();
    const buscador = crearBuscadorDePrueba({ fallas: todas(demora()) });
    const caida = montarConFotos({ base, buscador, generarEstilo: sinIA });
    for (let i = 0; i < 3; i++) {
      expect((await caida.ficha('Q300')).status).toBe(503); // sin fotos ni texto no hay ficha
      caida.reloj.hora += 10 * MINUTO;
    }
    expect(buscador.consultas).toHaveLength(6);
    const despues = montarConFotos({ base });
    despues.reloj.hora = caida.reloj.hora;
    expect((await despues.ficha('Q300')).body).toMatchObject({ ficha: { estilo: 'Streetwear' } });
    expect(despues.consultas).toEqual([]);
    expect(base.looksGuardados.get('Q300')).toEqual({ looks: null, proximoIntento: MEDIANOCHE });
  });

  it('el intento queda anotado antes de gastar: si la función se corta a la mitad, cuenta igual y no bloquea a nadie', async () => {
    const buscador = crearBuscadorDePrueba();
    const { looks, conFichaVieja, candidatasGuardadas, reloj, looksGuardados } = montarConFotos({ buscador });
    const buscar = buscador.buscar;
    const alBuscar: unknown[] = [];
    let soltar: (error: Error) => void = () => undefined;
    const colgada = new Promise<never>((_, reject) => (soltar = reject));
    buscador.buscar = () => (alBuscar.push(candidatasGuardadas.get('Q300')?.control), colgada);
    conFichaVieja();
    const cortada = looks('Q300');
    while (alBuscar.length === 0) await unTurno();
    expect(alBuscar).toEqual([{ faltan: ['pinterest'], empezoSinFotos: HOY.toISOString(), dia: '2026-12-28', intentos: 1, proximo: reservaDesde(HOY) }]);
    buscador.buscar = buscar;
    reloj.hora += 2 * MINUTO + 1; // vencen las dos reservas
    expect(looksDe(await looks('Q300', 'token-beto'))).toHaveLength(4);
    expect(looksGuardados.get('Q300')?.proximoIntento).toBeNull();
    expect(candidatasGuardadas.get('Q300')?.control).toMatchObject({ intentos: 2, proximo: null });
    soltar(demora());
    await cortada;
    expect(looksGuardados.get('Q300')).toEqual({ looks: Array(4).fill(expect.anything()), proximoIntento: null }); // si termina tarde, no pisa los del otro
  });

  it('las fotos ya guardadas se usan siempre, aunque para buscar las que faltan haya que esperar', async () => {
    const sinIA = () => Promise.reject(new GeminiApiError(503, 'The model is overloaded.'));
    const base = storeEnMemoria();
    const buscador = crearBuscadorDePrueba({ cantidad: 6, fallas: { pinterest_2: demora() } });
    expect((await montarConFotos({ base, buscador, elegir: sinIA, generarEstilo: sinIA }).ficha('Q300')).status).toBe(503);
    const otra = montarConFotos({ base, buscador });
    expect((await otra.ficha('Q300')).body).toMatchObject({ ficha: { estilo: 'Vanguardia' } });
    expect(buscador.consultas).toHaveLength(2);
    expect(base.looksGuardados.get('Q300')).toEqual({ looks: Array(4).fill(expect.anything()), proximoIntento: EN_10_MINUTOS });
  });

  it('si falló una parte y ninguna de las otras sirve, no es que no haya: se reintenta', async () => {
    const { looks, elegirLooks, pasan, arreglar, origenes } = montarContando({ fallas: { pinterest_2: demora() } });
    elegirLooks.mockResolvedValueOnce({ elegidas: [], ficha: null });
    expect(await looks('Q300')).toEqual(sinLooks(EN_10_MINUTOS));
    arreglar();
    pasan(10 * MINUTO);
    expect(looksDe(await looks('Q300'))).toHaveLength(12);
    expect(origenes(2)).toEqual(['pinterest_2']);
  });

  it('si las otras salieron bien y no encontraron nada, tampoco se repiten', async () => {
    const { looks, pasan, arreglar, origenes, looksGuardados } = montarContando({ cantidad: {}, fallas: { pinterest: demora() } });
    expect(await looks('Q300')).toEqual(sinLooks(EN_10_MINUTOS));
    pasan(10 * MINUTO);
    expect(proximoDe(await looks('Q300'))).toBe(new Date(HOY.getTime() + 20 * MINUTO).toISOString()); // y volvió a fallar
    pasan(10 * MINUTO);
    arreglar();
    expect(await looks('Q300')).toEqual(sinLooks(null)); // ahora sí: de verdad no hay
    expect(origenes()).toEqual(['pinterest', 'google', 'pinterest', 'pinterest']);
    expect(looksGuardados.get('Q300')).toEqual({ looks: [], proximoIntento: null });
  });

  describe('completar los que ya se ven', () => {
    /** Una ficha con los looks de la página 1, y los 10 minutos ya pasados. */
    async function incompletos(extra: Contadas = {}) {
      const montado = montarContando({ fallas: { pinterest_2: demora() }, ...extra });
      const anteriores = looksDe(await montado.looks('Q300'));
      const texto = montado.catalogo.get('Q300');
      montado.pasan(10 * MINUTO);
      return { ...montado, anteriores, texto };
    }

    it('si vuelve a fallar se posterga: quedan los de antes y no se le pregunta nada a la IA', async () => {
      const { looks, anteriores, elegirLooks, looksGuardados, consultas } = await incompletos();
      const respuesta = await looks('Q300');
      expect(looksDe(respuesta)).toEqual(anteriores);
      const proximoIntento = new Date(HOY.getTime() + 20 * MINUTO);
      expect(proximoDe(respuesta)).toBe(proximoIntento.toISOString());
      expect(looksGuardados.get('Q300')).toEqual({ looks: anteriores, proximoIntento });
      expect(elegirLooks).toHaveBeenCalledTimes(1);
      expect(consultas).toHaveLength(3);
    });

    it('si salió bien y no trajo nada nuevo, la IA los confirma y quedan como definitivos', async () => {
      const buscador = crearBuscadorDePrueba({ cantidad: 6, fallas: { pinterest_2: demora() } });
      const { looks, anteriores, elegirLooks, looksGuardados } = await incompletos({ buscador });
      buscador.buscar = async () => ({ fotos: [1, 2].map((n) => fotoDePrueba('pinterest', n, ARTISTA.nombre)), siguiente: null, corregida: false }); // las mismas que ya estaban
      expect((await looks('Q300')).body).toMatchObject({ looks: anteriores, proximoIntento: null });
      expect(looksGuardados.get('Q300')).toEqual({ looks: anteriores, proximoIntento: null });
      expect(elegirLooks).toHaveBeenCalledTimes(2);
    });

    it('no quedan como definitivos sin que la IA haya visto todas, aunque las últimas hayan llegado cuando ella no andaba', async () => {
      const fallas: Fallas = { pinterest: demora(), pinterest_2: demora() };
      const buscador = crearBuscadorDePrueba({ fallas });
      const { looks, conFichaVieja, reloj, elegirLooks, consultas } = montarConFotos({ buscador });
      conFichaVieja();
      expect(sonDe(looksDe(await looks('Q300')))).toEqual(new Set(['google']));
      // Llegan las de la página 1, pero la IA no contesta y la 2 falla.
      delete fallas.pinterest;
      reloj.hora += 10 * MINUTO;
      elegirLooks.mockRejectedValueOnce(new GeminiApiError(503, 'The model is overloaded.'));
      await looks('Q300');
      // La 2 contesta, sin nada nuevo.
      const buscar = buscador.buscar;
      buscador.buscar = (consulta) => buscar(consulta).then(() => SIN_FOTOS_NUEVAS, () => SIN_FOTOS_NUEVAS);
      reloj.hora += 10 * MINUTO;
      expect(proximoDe(await looks('Q300'))).toBeNull();
      expect(consultas.slice(2).map(origenDe)).toEqual(['pinterest', 'pinterest_2', 'pinterest_2']);
      const vio = elegirLooks.mock.lastCall![1].map(({ titulo }) => titulo);
      expect(vio.filter((titulo) => / pinterest \d+$/.test(titulo))).toHaveLength(4);
    });

    it('nunca empeora: si la IA elige menos que antes, quedan los de antes y el texto no cambia', async () => {
      const { looks, anteriores, texto, arreglar, elegirLooks, looksGuardados, catalogo } = await incompletos();
      arreglar();
      elegirLooks.mockResolvedValueOnce({ elegidas: [0, 1, 2], ficha: { ...FICHA_DE_FOTOS, resumen: 'Con menos fotos' } });
      const respuesta = await looks('Q300');
      expect(respuesta.body).toEqual({ looks: anteriores, ficha: null, proximoIntento: null });
      expect(looksGuardados.get('Q300')).toEqual({ looks: anteriores, proximoIntento: null });
      expect(catalogo.get('Q300')).toEqual(texto);
    });

    it('si la IA falla quedan los de antes, y la próxima vez elige con las nuevas sin buscarlas de nuevo', async () => {
      const { looks, anteriores, arreglar, pasan, elegirLooks, consultas } = await incompletos();
      arreglar();
      elegirLooks.mockRejectedValueOnce(new GeminiApiError(503, 'The model is overloaded.'));
      const fallida = await looks('Q300');
      expect(looksDe(fallida)).toEqual(anteriores);
      expect(proximoDe(fallida)).toBe(new Date(HOY.getTime() + 20 * MINUTO).toISOString());
      pasan(10 * MINUTO);
      const completa = await looks('Q300');
      expect(proximoDe(completa)).toBeNull();
      expect(sonDe(looksDe(completa))).toContain('pinterest_2');
      expect(consultas).toHaveLength(3);
    });

    it('la IA ve primero los que ya había elegido, y nunca más de los que entran', async () => {
      const { looks, anteriores, arreglar, elegirLooks } = await incompletos({ cantidad: 40, elegir: async () => ({ elegidas: [9, 20, 3], ficha: FICHA_DE_FOTOS }) });
      arreglar();
      await looks('Q300');
      const vio = elegirLooks.mock.calls[1][1].map(({ titulo }) => titulo.split(' ').slice(-2).join('-'));
      expect(vio).toHaveLength(MAX_CANDIDATAS_LOOKS);
      expect(vio.slice(0, 3)).toEqual(anteriores.map(({ url }) => /(\w+-\d+)\.jpg$/.exec(url)![1]));
      expect(vio.filter((titulo) => titulo.startsWith('pinterest2')).length).toBeGreaterThan(10);
    });

    it('lo hace uno solo aunque la abran dos a la vez; el otro ve enseguida los que hay', async () => {
      const buscador = crearBuscadorDePrueba({ cantidad: 6, fallas: { pinterest_2: demora() } });
      const { looks, anteriores } = await incompletos({ buscador });
      let soltar: () => void = () => undefined;
      const espera = new Promise<void>((resolve) => (soltar = resolve));
      const consultas: OrigenDePrueba[] = [];
      buscador.buscar = async (consulta) => (consultas.push(origenDe(consulta)), await espera, SIN_FOTOS_NUEVAS);
      const una = looks('Q300');
      const simultanea = looks('Q300', 'token-beto');
      expect(looksDe(await simultanea)).toEqual(anteriores); // sin esperar a la otra
      while (consultas.length === 0) await unTurno();
      expect(looksDe(await looks('Q300', 'token-beto'))).toEqual(anteriores);
      soltar();
      expect(proximoDe(await una)).toBeNull();
      expect(consultas).toEqual(['pinterest_2']);
    });

    it('sin las claves se ven igual los que hay', async () => {
      const { looks, anteriores, looksGuardados } = await incompletos();
      const base = storeEnMemoria();
      base.looksGuardados.set('Q300', looksGuardados.get('Q300')!);
      for (const sinClave of [{ elegirLooks: null }, { buscadorDeFotos: null }]) {
        const otro = montarConFotos({ base, ...sinClave });
        otro.conFichaVieja();
        otro.reloj.hora += HORA;
        expect(looksDe(await otro.looks('Q300'))).toEqual(anteriores);
      }
      expect((await looks('Q300')).status).toBe(200);
    });
  });

  it('a quien bloqueó 20 horas la función anterior se lo busca enseguida, una sola vez aunque lo abran dos', async () => {
    const { looks, conFichaVieja, looksGuardados, consultas } = montarConFotos();
    conFichaVieja();
    looksGuardados.set('Q300', { looks: null, proximoIntento: new Date(HOY.getTime() + 19 * HORA + 437) });
    const [una, otra] = await Promise.all([looks('Q300'), looks('Q300', 'token-beto')]);
    expect(looksDe(una)).toHaveLength(4);
    expect(looksDe(otra)).toEqual(looksDe(una));
    expect(consultas).toHaveLength(2);
    expect(looksGuardados.get('Q300')?.proximoIntento).toBeNull();
  });

  it.each<[string, Fallas | null]>([
    ['una demora', todas(demora())],
    ['una sola búsqueda', { pinterest_2: demora() }],
    ['falta de cupo', todas(sinCupo())],
    ['la IA', null],
  ])('una espera de ahora por %s nunca se confunde con aquellas, sea la hora que sea', async (_, fallas) => {
    const { looks, consultas, pasan, elegirLooks } = montarContando({ fallas: fallas ?? {} });
    if (!fallas) elegirLooks.mockRejectedValue(new GeminiApiError(503, 'The model is overloaded.'));
    pasan(437);
    await looks('Q300');
    const [preguntas, gastadas] = [elegirLooks.mock.calls.length, consultas.length];
    pasan(MINUTO + 13);
    await looks('Q300');
    expect(consultas).toHaveLength(gastadas);
    expect(elegirLooks).toHaveBeenCalledTimes(preguntas);
  });

  it('cuando falta poco para reintentar se contesta en el acto: nadie se queda esperando', async () => {
    const sleep = jest.fn(async () => undefined);
    const { looks, pasan } = montarContando({ fallas: todas(demora()), sleep });
    await looks('Q300');
    pasan(9 * MINUTO);
    expect(await looks('Q300')).toEqual(sinLooks(EN_10_MINUTOS));
    expect(sleep).not.toHaveBeenCalled();
  });

  describe('las filas de las funciones anteriores, que buscaban en la web, Pinterest e Instagram a la vez', () => {
    /** Eran de Google: valen igual. */
    const VIEJAS = [1, 2].map((n) => {
      const { titulo, url, miniatura, paginaUrl, sitio } = fotoDePrueba('google', 50 + n, ARTISTA.nombre);
      return { titulo, url, miniatura, paginaUrl, sitio };
    });
    const AYER = '2026-12-27T15:00:00+00:00';
    const conFila = (incompletas_at: string | null, controlViejo?: { faltan: string[] }) => {
      const montado = montarConFotos();
      montado.conFichaVieja();
      const control = controlViejo && { dia: '2026-12-27', intentos: 1, proximo: AYER, ...controlViejo };
      const candidatas = [...VIEJAS, ...(control ? [{ control }] : [])] as FilaDeBusquedas['candidatas'];
      montado.filasDeBusquedas.set('Q300', { candidatas, created_at: AYER, incompletas_at, extra: null, fechaExtra: null, reservadaHasta: null });
      return montado;
    };

    it.each<[string, Parameters<typeof conFila>]>([
      ['sin control', [null]],
      ['con control', [null, { faltan: [] }]],
    ])('una completa se usa sin buscar nada: %s', async (_, fila) => {
      const { looks, consultas, elegirLooks } = conFila(...fila);
      expect(looksDe(await looks('Q300'))).toHaveLength(2);
      expect(elegirLooks.mock.calls[0][1]).toHaveLength(2);
      expect(consultas).toEqual([]);
    });

    it.each<[string, Parameters<typeof conFila>]>([
      ['no se sabe cuál', [AYER]],
      ['la web', [null, { faltan: ['web'] }]],
      ['la de Pinterest de entonces', [null, { faltan: ['pinterest'] }]],
      ['la de Instagram', [null, { faltan: ['instagram'] }]],
      ['las tres', [null, { faltan: ['web', 'pinterest', 'instagram'] }]],
    ])('si le faltó una (%s) se pide Pinterest desde el principio, una sola vez, y las que había quedan con su fecha', async (_, fila) => {
      const { looks, consultas, candidatasGuardadas, reloj } = conFila(...fila);
      expect(proximoDe(await looks('Q300'))).toBeNull();
      expect(consultas.map(origenDe)).toEqual(['pinterest', 'pinterest_2']);
      const { candidatas, fecha, control } = candidatasGuardadas.get('Q300')!;
      expect(candidatas).toHaveLength(10);
      expect(candidatas).toEqual(expect.arrayContaining(VIEJAS));
      expect(fecha).toEqual(new Date(AYER));
      expect(control).toEqual({ faltan: [], dia: '2026-12-28', intentos: 1, proximo: null });
      reloj.hora += 24 * HORA;
      await looks('Q300');
      expect(consultas).toHaveLength(2);
    });

    it('los looks que ya eran definitivos no se vuelven a buscar', async () => {
      const { looks, looksGuardados, consultas, reloj } = conFila(null, { faltan: ['web'] });
      const [{ titulo: _titulo, ...look }] = VIEJAS;
      looksGuardados.set('Q300', { looks: [look], proximoIntento: null });
      reloj.hora += 365 * 24 * HORA;
      expect(looksDe(await looks('Q300'))).toEqual([look]);
      expect(consultas).toEqual([]);
    });
  });

  it('el control nunca llega a la IA ni a la app, y la tabla no guarda más de 100 elementos', async () => {
    const { catalogo, ficha, looks, pasan, arreglar, elegirLooks, filasDeBusquedas } = montarContando({ fallas: { pinterest_2: demora() }, cantidad: 60 });
    catalogo.clear();
    const respuestas = [await ficha('Q300'), await looks('Q300')];
    expect(JSON.stringify(filasDeBusquedas.get('Q300')!.candidatas)).toMatch(new RegExp(`"control".*${TOKEN_DE_PRUEBA}`));
    arreglar();
    pasan(10 * MINUTO);
    respuestas.push(await looks('Q300'));
    expect(filasDeBusquedas.get('Q300')!.candidatas).toHaveLength(81); // 40 y 40, y el control
    expect(JSON.stringify([respuestas, elegirLooks.mock.calls])).not.toMatch(new RegExp(`control|intentos|faltan|siguiente|respaldo|${TOKEN_DE_PRUEBA}`));
    for (const [, candidatas] of elegirLooks.mock.calls) expect(candidatas).toHaveLength(MAX_CANDIDATAS_LOOKS);
  });
});

describe('límite diario', () => {
  it(`deja armar ${LIMITE_FICHAS_POR_DIA} fichas nuevas por cuenta; las que ya existen no cuentan`, async () => {
    const { ficha, generarEstilo } = montar();
    await ficha('Q15', 'token-beto');
    for (let n = 1; n <= LIMITE_FICHAS_POR_DIA; n++) {
      expect((await ficha(`Q${n}`)).status).toBe(200);
      expect((await ficha('Q15')).status).toBe(200); // ya existe
    }
    expect(await ficha('Q11')).toEqual({ status: 429, body: { error: 'limite_diario' } });
    expect(generarEstilo).toHaveBeenCalledTimes(LIMITE_FICHAS_POR_DIA + 1);
    expect((await ficha('Q1')).status).toBe(200); // las que ya existen se siguen viendo
    expect((await ficha('Q11', 'token-beto')).status).toBe(200); // y el límite es de cada cuenta
  });

  it('con fotos el límite es el mismo, y se revisa antes de gastar búsquedas', async () => {
    const { ficha, looks, conFichaVieja, consultas } = montarConFotos();
    for (let n = 1; n <= LIMITE_FICHAS_POR_DIA; n++) await ficha(`Q${n}`);
    const gastadas = consultas.length;
    expect((await ficha('Q11')).status).toBe(429);
    expect(consultas).toHaveLength(gastadas);
    conFichaVieja();
    expect(looksDe(await looks('Q300'))).toHaveLength(4); // completar una que ya existe no cuenta
  });

  it('una respuesta inválida cuenta; si la IA no contestó, no', async () => {
    const invalida = montar({}, async () => ({ tipo: 'invalida' }));
    expect(await invalida.ficha('Q1')).toEqual({ status: 502, body: { error: 'error' } });
    expect(invalida.estados()).toEqual(['invalida']);
    expect(invalida.catalogo.size).toBe(0);

    const saturada = montar({}, async () => Promise.reject(new GeminiApiError(503, 'The model is overloaded.')));
    expect(await saturada.ficha('Q1')).toEqual({ status: 503, body: { error: 'error' } });
    const rechazada = montar({}, async () => Promise.reject(new GeminiApiError(400, 'API key not valid.')));
    expect(await rechazada.ficha('Q1')).toEqual({ status: 502, body: { error: 'error' } });
    expect([...saturada.estados(), ...rechazada.estados()]).toEqual(['fallida', 'fallida']);
  });
});

describe('cuando algo falla', () => {
  const conStore = (cambios: Partial<ReferentesStore>) => {
    const base = storeEnMemoria();
    return montar({ store: { ...base.store, ...cambios } }, undefined, base);
  };

  it.each(['42P01', '42883', '42501', 'PGRST202', 'PGRST204', 'PGRST205'])('sin la migración (%s) contesta "no disponible"', async (code) => {
    const falla = () => Promise.reject(new StoreError(code, 'no existe'));
    const { ficha, manejar } = conStore({ getFicha: falla, comprobar: falla });
    expect(await ficha('Q1')).toEqual({ status: 503, body: { error: 'no_disponible' } });
    expect(await manejar({ token: 'token-ana', body: { accion: 'buscar', texto: 'famoso' } })).toEqual({
      status: 503,
      body: { error: 'no_disponible' },
    });
  });

  it.each(['42703', '42P01', '42501', 'PGRST205'])('sin el SQL nuevo (%s) la ficha funciona como antes y no se llama a SerpApi', async (code) => {
    const falla = () => Promise.reject(new StoreError(code, 'no existe'));
    const base = storeEnMemoria();
    const store = {
      ...base.store,
      comprobarLooks: falla,
      getLooks: falla,
      reservarLooks: falla,
      guardarLooks: falla,
      postergarLooks: falla,
      getCandidatas: falla,
      anotarIntento: falla,
      guardarCandidatas: falla,
    };
    const { ficha, looks, manejar, elegirLooks, generarEstilo, consultas } = montarConFotos({ base, store });
    expect((await manejar({ token: 'token-ana', body: { accion: 'buscar', texto: 'famoso' } })).status).toBe(200);
    expect((await ficha('Q300')).body).toMatchObject({ ficha: { estilo: 'Streetwear' } });
    expect(generarEstilo).toHaveBeenCalledTimes(1);
    expect(base.looksGuardados.get('Q300')).toEqual({ looks: null, proximoIntento: null }); // no se nombran las columnas que faltan
    expect(await looks('Q300')).toEqual({ status: 503, body: { error: 'no_disponible' } });
    expect((await ficha('Q300')).status).toBe(200);
    expect(elegirLooks).not.toHaveBeenCalled();
    expect(consultas).toEqual([]);
  });

  it('si solo falta la tabla de las fotos encontradas, tampoco se gasta una búsqueda', async () => {
    const base = storeEnMemoria();
    const store = { ...base.store, comprobarLooks: () => Promise.reject(new StoreError('PGRST205', 'no existe')) };
    const { looks, conFichaVieja, consultas } = montarConFotos({ base, store });
    conFichaVieja();
    expect(await looks('Q300')).toEqual({ status: 503, body: { error: 'no_disponible' } });
    expect(consultas).toEqual([]);
    expect(base.looksGuardados.size).toBe(0);
  });

  it('sin la clave de Gemini se ven las guardadas y las nuevas contestan "no disponible"', async () => {
    const { ficha, catalogo } = montar({ generarEstilo: null });
    expect(await ficha('Q1')).toEqual({ status: 503, body: { error: 'no_disponible' } });
    catalogo.set('Q1', { wikidata_id: 'Q1' } as FilaReferente);
    expect((await ficha('Q1')).status).toBe(200);
  });

  it('si no se puede guardar, la reserva se cierra igual y cuenta: la consulta ya se gastó', async () => {
    const guardar = () => Promise.reject(new StoreError('23514', 'violates check constraint'));
    const sinFotos = conStore({ guardar });
    const base = storeEnMemoria();
    const conFotos = montarConFotos({ base, store: { ...base.store, guardar } });
    for (const { ficha, estados } of [sinFotos, conFotos]) {
      expect(await ficha('Q300')).toEqual({ status: 500, body: { error: 'error' } });
      expect(estados()).toEqual(['invalida']);
    }
  });

  it('si falla el cierre de la reserva, no tapa la respuesta', async () => {
    const { ficha } = conStore({ cerrar: () => Promise.reject(new StoreError('08006', 'connection failure')) });
    expect((await ficha('Q1')).status).toBe(200);
    expect(consola).toHaveBeenCalledTimes(1);
  });

  it('nunca contesta 404, y los logs no llevan el token, la cuenta ni la clave', async () => {
    const error = new GeminiApiError(403, "Consumer 'api_key:AIzaSyFalsa123' has been suspended.");
    const { ficha } = montar({}, () => Promise.reject(error));
    expect((await ficha('Q1')).status).toBe(502);
    expect((await ficha('Q200')).status).not.toBe(404);
    const logs = JSON.stringify(consola.mock.calls);
    expect(logs).toContain('suspended');
    expect(logs).not.toMatch(/token-ana|"ana"|AIza|Famoso/);
  });
});

describe('con SerpApi de punta a punta', () => {
  const CLAVE = 'clave0secreta0de0serpapi';
  const URL_CON_CLAVE = `https://serpapi.com/search?engine=pinterest&api_key=${CLAVE}`;
  const metodos = ['log', 'info', 'warn', 'error', 'debug'] as const;
  type Contestacion = { status?: number; body: unknown } | Error | 'nunca';

  const pin = (n: number) => ({
    pin_id: `${n}`,
    title: `${ARTISTA.nombre} street style ${n}`,
    link: `https://blog.com/${n}`,
    source: 'blog.com',
    thumbnail: `https://i.pinimg.com/236x/aa/bb/cc/${n}.jpg`,
    original: `https://i.pinimg.com/originals/aa/bb/cc/${n}.jpg`,
    original_width: 736,
    original_height: 1300,
  });
  const deGoogle = (n: number) => ({ ...pin(n), source: 'GQ', original: `https://media.gq.com/${n}.jpg`, thumbnail: `https://serpapi.com/searches/a/images/${n}.jpeg` });
  const lista = (cantidad: number, crear: (n: number) => unknown, desde = 1) => Array.from({ length: cantidad }, (_, i) => crear(desde + i));
  /** Una página de pines. SerpApi manda también direcciones para seguir: acá, con la clave. */
  const pagina = (pins: unknown[], next_page_token?: string) => ({
    body: { search_metadata: { status: 'Success', json_endpoint: URL_CON_CLAVE }, pins, serpapi_pagination: { next: URL_CON_CLAVE, next_page_token } },
  });

  /** Lo que contesta SerpApi a cada pedido, según sus parámetros. */
  function conSerpApi(contestar: (parametros: URLSearchParams) => Contestacion, extra: ConFotos = {}) {
    const pedidos: Record<string, string>[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      const parametros = new URL(url).searchParams;
      pedidos.push(Object.fromEntries(parametros));
      const contestacion = contestar(parametros);
      if (contestacion === 'nunca') return new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error(url))));
      if (contestacion instanceof Error) throw contestacion;
      const { status = 200, body } = contestacion;
      return { ok: status === 200, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
    }) as unknown as typeof fetch;
    const montado = montarConFotos({ buscadorDeFotos: createSerpApi({ apiKey: CLAVE, fetchImpl }), esMiniaturaPropia: esMiniaturaDeSerpApi, ...extra });
    return { ...montado, enSerpApi: pedidos };
  }
  const esGoogle = (parametros: URLSearchParams) => parametros.get('engine') === 'google_images';

  it('son dos búsquedas para 50 fotos: la IA ve 40, y las miniaturas se bajan de Pinterest', async () => {
    const bajadas: string[] = [];
    const { ficha, enSerpApi, elegirLooks, candidatasGuardadas, looksGuardados } = conSerpApi(
      (parametros) => (parametros.has('next_page_token') ? pagina(lista(25, pin, 26), 'pagina-3') : pagina(lista(25, pin), 'pagina-2')),
      { fetchImpl: (async (url: string) => (bajadas.push(url), respuestaDeImagen().respuesta)) as unknown as typeof fetch },
    );
    expect((await ficha('Q300')).body).toMatchObject({ ficha: { estilo: 'Vanguardia' } });
    const primera = { engine: 'pinterest', q: 'Kanye West outfits', type: 'pins', less_ai: 'true', api_key: CLAVE };
    expect(enSerpApi).toEqual([primera, { ...primera, next_page_token: 'pagina-2' }]);
    expect(elegirLooks.mock.calls[0][1]).toHaveLength(MAX_CANDIDATAS_LOOKS);
    expect(candidatasGuardadas.get('Q300')!.candidatas).toHaveLength(MAX_CANDIDATAS_LOOKS);
    expect(bajadas).toHaveLength(MAX_CANDIDATAS_LOOKS);
    expect(bajadas.every((url) => url.startsWith('https://i.pinimg.com/236x/'))).toBe(true);
    for (const { sitio, paginaUrl } of looksGuardados.get('Q300')!.looks!) {
      expect(sitio).toBe('Pinterest');
      expect(paginaUrl).toMatch(/^https:\/\/blog\.com\/\d+$/); // no traían la dirección del pin
    }
  });

  it('si Pinterest se cuelga, queda tiempo para el respaldo y para que la IA elija', async () => {
    jest.useFakeTimers({ now: HOY });
    try {
      const { ficha, enSerpApi } = conSerpApi(
        (parametros) => (esGoogle(parametros) ? { body: { search_metadata: { status: 'Success' }, images_results: lista(8, deGoogle) } } : 'nunca'),
        { now: () => new Date() },
      );
      const una = ficha('Q300');
      await jest.advanceTimersByTimeAsync(9_000);
      expect(await una).toMatchObject({ status: 200, body: { ficha: { estilo: 'Vanguardia' } } });
      expect(enSerpApi.map(({ engine }) => engine)).toEqual(['pinterest', 'google_images']);
    } finally {
      jest.useRealTimers();
    }
  });

  describe('la clave nunca aparece en respuestas, registros ni en lo que se guarda', () => {
    const FALLAS: [string, Contestacion][] = [
      ['fetch falla y cita la dirección entera', new TypeError(`error sending request for url (${URL_CON_CLAVE})`)],
      ['un 401 que la cita', { status: 401, body: { error: `Invalid API key: ${CLAVE}` } }],
      ['un 429 que la cita', { status: 429, body: { error: `Your account ${CLAVE} has run out of searches.` } }],
      ['un 500 que la cita', { status: 500, body: { error: URL_CON_CLAVE } }],
      ['un 200 con un error que la cita', { body: { search_metadata: { status: 'Success' }, error: URL_CON_CLAVE } }],
      ['un 200 que no es JSON', { body: `<html>${URL_CON_CLAVE}` }],
      ['un 200 con otra forma', { body: { pins: { [CLAVE]: URL_CON_CLAVE }, images_results: CLAVE } }],
    ];

    /** Una ficha nueva, los looks de una vieja, su grilla y "Buscar más": todo lo que contestan, escriben y guardan. */
    async function revisarTodo(buscadorDeFotos: DependenciasReferentes['buscadorDeFotos']) {
      const espias = metodos.map((metodo) => jest.spyOn(console, metodo).mockImplementation(() => undefined));
      try {
        const { ficha, looks, manejar, conFichaVieja, filasDeBusquedas, catalogo, looksGuardados } = montarConFotos({ buscadorDeFotos, esMiniaturaPropia: esMiniaturaDeSerpApi });
        const nueva = await ficha('Q1');
        conFichaVieja();
        const vieja = await looks('Q300');
        const otras = [];
        for (const accion of ['candidatas', 'mas_candidatas']) otras.push(await manejar({ token: 'token-ana', body: { accion, id: 'Q300' } }));
        const registros = espias.flatMap((espia) => espia.mock.calls.flat()).map((valor) => (valor instanceof Error ? `${valor.stack}` : JSON.stringify(valor)));
        const guardado = JSON.stringify([[...filasDeBusquedas], [...catalogo], [...looksGuardados]]);
        for (const texto of [...registros, guardado, JSON.stringify([nueva, vieja, otras])]) {
          expect(texto).not.toContain(CLAVE);
          expect(texto).not.toMatch(/api_key|serpapi\.com\/search\b/);
        }
        return { nueva, vieja, registros, guardado };
      } finally {
        espias.forEach((espia) => espia.mockRestore());
      }
    }
    const buscadorCon = (contestar: (parametros: URLSearchParams) => Contestacion) =>
      createSerpApi({
        apiKey: CLAVE,
        fetchImpl: (async (url: string) => {
          const contestacion = contestar(new URL(url).searchParams);
          if (contestacion === 'nunca' || contestacion instanceof Error) throw contestacion;
          const { status = 200, body } = contestacion;
          return { ok: status === 200, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
        }) as unknown as typeof fetch,
      });

    it.each(FALLAS)('en los dos buscadores: %s', async (_, falla) => {
      const { nueva, vieja, registros } = await revisarTodo(buscadorCon(() => falla));
      expect(nueva.status).toBe(200);
      expect(vieja).toMatchObject({ status: 200, body: { looks: [], ficha: null, proximoIntento: expect.any(String) } });
      expect(registros.length).toBeGreaterThan(0); // la falla quedó anotada
    });

    it.each(FALLAS)('en la página 2 y en Google, con la 1 guardada: %s', async (_, falla) => {
      const { vieja, guardado } = await revisarTodo(buscadorCon((parametros) => (esGoogle(parametros) || parametros.has('next_page_token') ? falla : pagina(lista(4, pin), 'pagina-2'))));
      expect(vieja).toMatchObject({ status: 200, body: { looks: [{}, {}, {}, {}], proximoIntento: expect.any(String) } });
      expect(guardado).toContain('"siguiente":"pagina-2"'); // solo lo que hace falta para pedirla, nunca la dirección
    });

    it('cuando sale todo bien, aunque la citen los pines', async () => {
      const conClave = { ...pin(9), title: `${ARTISTA.nombre} outfit ${CLAVE}`, link: `https://blog.com/?k=${CLAVE}` };
      const { vieja } = await revisarTodo(buscadorCon((parametros) => pagina([...lista(6, pin), conClave], parametros.has('next_page_token') ? undefined : 'pagina-2')));
      expect(looksDe(vieja)).toHaveLength(4);
    });

    it('si otro proveedor deja pasar su error', async () => {
      await revisarTodo({ buscar: () => Promise.reject(new TypeError(`falló ${URL_CON_CLAVE} (${CLAVE})`)) });
    });
  });

  it('aunque llegue en el mensaje de otro error, se tapa', async () => {
    const { ficha } = montar({ autenticar: () => Promise.reject(new Error(`${URL_CON_CLAVE}&q=1`)) });
    expect(await ficha('Q1')).toEqual({ status: 500, body: { error: 'error' } });
    const logs = JSON.stringify(consola.mock.calls);
    expect(logs).toContain('[clave]');
    expect(logs).not.toContain(CLAVE);
  });
});
