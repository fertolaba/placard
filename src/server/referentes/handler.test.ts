import type { FichaEstilo, ResultadoFicha } from '../../domain/entities/FichaEstilo';
import type { LookReferente } from '../../domain/entities/Referente';
import { GeminiApiError } from '../../data/ai/geminiClient';
import { BuscadorDeFotosError } from './buscadorDeFotos';
import type { OrigenDeFotos } from './candidatasLooks';
import {
  LIMITE_FICHAS_POR_DIA,
  MAX_LOOKS,
  type CandidataLook,
  type ElegirLooksYFicha,
  type FilaReferente,
  type GenerarEstilo,
} from './contract';
import { createManejador, type DependenciasReferentes, type RespuestaDelManejador } from './handler';
import { createSerpApi } from './serpApi';
import { StoreError, type CierreDeReserva, type EstadoDeLooks, type ReferentesStore } from './store';
import { crearBuscadorDePrueba, origenDe, respuestaDeImagen, type BuscadorDePrueba } from './testing/fotosDePrueba';
import { crearWikimediaDePrueba, type PersonaDePrueba } from './testing/wikimediaDePrueba';
import { createWikimedia } from './wikimedia';

const HOY = new Date('2026-12-28T15:00:00Z');
const HORA = 60 * 60 * 1000;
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
/** Tiene Instagram: son tres búsquedas. Los famosos no, así que son dos. */
const ARTISTA: PersonaDePrueba = { id: 'Q300', nombre: 'Kanye West', alias: ['Ye'], instagram: 'ye', nacimiento: '1977-06-08', genero: 'Q6581097' };

/** Las tablas en memoria, con las mismas reglas que public.reservar_ficha_referente y que los updates de los looks. */
function storeEnMemoria() {
  const catalogo = new Map<string, FilaReferente>();
  const looks = new Map<string, EstadoDeLooks>();
  const candidatas = new Map<string, { candidatas: CandidataLook[]; fecha: Date }>();
  const generaciones: { id: string; userId: string; persona: string; estado: 'en_curso' | CierreDeReserva }[] = [];
  const looksDe = (id: string) => looks.get(id) ?? { looks: null, proximoIntento: null };
  const store: ReferentesStore = {
    comprobar: async () => undefined,
    comprobarLooks: async () => undefined,
    getFicha: async (id) => catalogo.get(id) ?? null,
    async reservar(userId, persona, limite) {
      const suyas = generaciones.filter((una) => una.persona === persona);
      if (catalogo.has(persona)) return { estado: 'existe' };
      if (suyas.some(({ estado }) => estado === 'en_curso')) return { estado: 'en_curso' };
      if (suyas.some(({ estado }) => estado === 'sin_informacion')) return { estado: 'sin_informacion' };
      if (generaciones.filter((una) => una.userId === userId && una.estado !== 'fallida').length >= limite) return { estado: 'limite' };
      const id = `reserva-${generaciones.length + 1}`;
      generaciones.push({ id, userId, persona, estado: 'en_curso' });
      return { estado: 'ok', id };
    },
    async guardar(fila, estado) {
      if (!catalogo.has(fila.wikidata_id)) {
        catalogo.set(fila.wikidata_id, fila);
        looks.set(fila.wikidata_id, estado);
      }
      return catalogo.get(fila.wikidata_id)!;
    },
    async cerrar(reserva, cierre) {
      generaciones.find(({ id }) => id === reserva)!.estado = cierre;
    },
    getLooks: async (id) => (catalogo.has(id) ? { ficha: catalogo.get(id)!, ...looksDe(id) } : null),
    async reservarLooks(id, ahora, hasta) {
      const { looks: guardados, proximoIntento } = looksDe(id);
      if (guardados || (proximoIntento && proximoIntento > ahora)) return false;
      looks.set(id, { looks: null, proximoIntento: hasta });
      return true;
    },
    async guardarLooks(id, elegidos, estilo) {
      if (looksDe(id).looks) return null;
      looks.set(id, { looks: elegidos, proximoIntento: null });
      catalogo.set(id, { ...catalogo.get(id)!, ...estilo });
      return catalogo.get(id)!;
    },
    async postergarLooks(id, proximoIntento) {
      if (!looksDe(id).looks) looks.set(id, { looks: null, proximoIntento });
    },
    async getCandidatas(id, desde) {
      const guardadas = candidatas.get(id);
      return guardadas && guardadas.fecha >= desde ? guardadas.candidatas : null;
    },
    guardarCandidatas: async (id, encontradas, fecha) => void candidatas.set(id, { candidatas: encontradas, fecha }),
  };
  return { store, catalogo, looksGuardados: looks, candidatasGuardadas: candidatas, generaciones, estados: () => generaciones.map(({ estado }) => estado) };
}

type Base = ReturnType<typeof storeEnMemoria>;

/** Por defecto no hay clave del buscador de fotos: las fichas se arman como antes. Con fotos, ver montarConFotos. */
function montar(extra: Partial<DependenciasReferentes> = {}, generar: GenerarEstilo = async () => ({ tipo: 'ficha', ficha: FICHA }), base: Base = storeEnMemoria()) {
  const { fetchImpl, pedidos } = crearWikimediaDePrueba({ personas: [...FAMOSOS, CON_FOTO, FOTO_SIN_LICENCIA, MENOR, ARTISTA] });
  const generarEstilo = jest.fn(generar);
  const manejar = createManejador({
    autenticar: async (token) => TOKENS[token] ?? null,
    store: base.store,
    wikimedia: createWikimedia({ fetchImpl, now: () => HOY, sleep: async () => undefined }),
    generarEstilo,
    elegirLooks: null,
    buscadorDeFotos: null,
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
const SIN_LOOKS: RespuestaDelManejador = { status: 200, body: { looks: [], ficha: null } };
const sinCupo = () => new BuscadorDeFotosError('sin_cupo', 'Se acabaron las búsquedas.');
const FALLAN_TODAS = { web: sinCupo(), pinterest: sinCupo(), instagram: sinCupo() };
const unTurno = () => new Promise((resolve) => setImmediate(resolve));

let consola: jest.SpyInstance;
beforeEach(() => {
  consola = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => consola.mockRestore());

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

  it('buscar devuelve como mucho 8 personas y no gasta consultas a la IA ni al buscador de fotos', async () => {
    const { manejar, generarEstilo, elegirLooks, consultas } = montarConFotos();
    const { status, body } = await manejar({ token: 'token-ana', body: { accion: 'buscar', texto: '  famoso ' } });
    expect(status).toBe(200);
    expect((body as { resultados: unknown[] }).resultados).toHaveLength(8);
    expect(generarEstilo).not.toHaveBeenCalled();
    expect(elegirLooks).not.toHaveBeenCalled();
    expect(consultas).toEqual([]);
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

  it('artista con Instagram en Wikidata: tres búsquedas; sin Instagram, funciona con dos', async () => {
    const con = montarConFotos();
    await con.ficha('Q300');
    expect(con.consultas.map(origenDe)).toEqual(['web', 'pinterest', 'instagram']);
    const sin = montarConFotos();
    expect((await sin.ficha('Q1')).body).toMatchObject({ ficha: { estilo: 'Vanguardia' } });
    expect(sin.consultas.map(origenDe)).toEqual(['web', 'pinterest']);
    expect(sin.looksGuardados.get('Q1')?.looks).toHaveLength(4);
  });

  it('con menos de 3 fotos buenas se arma como siempre, y esas fotos se guardan igual', async () => {
    const { ficha, generarEstilo, looksGuardados } = montarConFotos({ elegir: async () => ({ elegidas: [1, 0], ficha: null }) });
    expect((await ficha('Q300')).body).toMatchObject({ ficha: { estilo: 'Streetwear' } });
    expect(generarEstilo).toHaveBeenCalledTimes(1);
    expect(looksGuardados.get('Q300')).toEqual({ looks: [expect.anything(), expect.anything()], proximoIntento: null });
  });

  const mañana = new Date(HOY.getTime() + 20 * HORA);
  it.each<[string, ConFotos, Date | null]>([
    ['sin clave del buscador', { buscadorDeFotos: null }, null],
    ['sin cupo', { buscador: crearBuscadorDePrueba({ fallas: FALLAN_TODAS }) }, mañana],
    ['si la IA no contesta', { elegir: () => Promise.reject(new GeminiApiError(503, 'The model is overloaded.')) }, mañana],
    ['si no se baja ninguna miniatura', { fetchImpl: () => Promise.reject(new TypeError('fetch failed')) }, mañana],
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
    const buscador = crearBuscadorDePrueba({ fallas: FALLAN_TODAS });
    const fallo = montarConFotos({ buscador });
    await fallo.ficha('Q300');
    const gastadas = buscador.consultas.length;
    expect(await fallo.looks('Q300')).toEqual(SIN_LOOKS);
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
    expect(buscador.consultas).toHaveLength(3);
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
    expect(consultas).toHaveLength(3);
  });

  it('un artista ya buscado no gasta otra búsqueda, tampoco para otra cuenta', async () => {
    const { ficha, looks, elegirLooks, pedidos, consultas } = montarConFotos();
    await ficha('Q300');
    const antes = pedidos.length;
    const primera = await looks('Q300');
    expect(looksDe(primera)).toHaveLength(4);
    expect(await looks('Q300', 'token-beto')).toEqual(primera);
    await ficha('Q300', 'token-beto');
    expect(consultas).toHaveLength(3);
    expect(elegirLooks).toHaveBeenCalledTimes(1);
    expect(pedidos).toHaveLength(antes);
  });

  it('un artista ya buscado no gasta otra búsqueda cuando la IA falló y se reintenta al otro día', async () => {
    const { looks, conFichaVieja, elegirLooks, reloj, consultas, looksGuardados } = montarConFotos();
    conFichaVieja();
    elegirLooks.mockRejectedValueOnce(new GeminiApiError(503, 'The model is overloaded.'));
    expect(await looks('Q300')).toEqual(SIN_LOOKS);
    expect(looksGuardados.get('Q300')).toEqual({ looks: null, proximoIntento: new Date(HOY.getTime() + 20 * HORA) });
    reloj.hora += 19 * HORA;
    expect(await looks('Q300')).toEqual(SIN_LOOKS);
    expect(elegirLooks).toHaveBeenCalledTimes(1);
    reloj.hora += HORA;
    expect(looksDe(await looks('Q300'))).toHaveLength(4);
    expect(consultas).toHaveLength(3);
  });

  it('las fotos encontradas hace más de 25 días se buscan de nuevo: sus miniaturas vencen', async () => {
    const { looks, conFichaVieja, elegirLooks, reloj, consultas } = montarConFotos();
    conFichaVieja();
    elegirLooks.mockRejectedValueOnce(new GeminiApiError(503, 'The model is overloaded.'));
    await looks('Q300');
    reloj.hora += 26 * 24 * HORA;
    expect(looksDe(await looks('Q300'))).toHaveLength(4);
    expect(consultas).toHaveLength(6);
  });

  it('con menos de 3 fotos buenas el texto queda como estaba, y es definitivo', async () => {
    const { looks, conFichaVieja, generarEstilo, catalogo, consultas, reloj } = montarConFotos({ elegir: async () => ({ elegidas: [0, 1], ficha: FICHA_DE_FOTOS }) });
    conFichaVieja();
    const respuesta = await looks('Q300');
    expect(respuesta.body).toEqual({ looks: [expect.anything(), expect.anything()], ficha: null });
    expect(catalogo.get('Q300')).toEqual(FICHA_VIEJA);
    expect(generarEstilo).not.toHaveBeenCalled();
    reloj.hora += 365 * 24 * HORA;
    expect(looksDe(await looks('Q300'))).toHaveLength(2);
    expect(consultas).toHaveLength(3);
  });

  it('si se buscó bien y no hay fotos, o ninguna sirve, no se busca nunca más', async () => {
    const vacio = montarConFotos({ buscador: crearBuscadorDePrueba({ cantidad: 0 }) });
    const ninguna = montarConFotos({ elegir: async () => ({ elegidas: [], ficha: null }) });
    for (const { looks, conFichaVieja, reloj, consultas, looksGuardados } of [vacio, ninguna]) {
      conFichaVieja();
      expect(looksDe(await looks('Q300'))).toEqual([]);
      expect(looksGuardados.get('Q300')).toEqual({ looks: [], proximoIntento: null });
      reloj.hora += 365 * 24 * HORA;
      expect(looksDe(await looks('Q300'))).toEqual([]);
      expect(consultas).toHaveLength(3);
    }
    expect(vacio.elegirLooks).not.toHaveBeenCalled(); // sin candidatas no se gasta la consulta
  });

  it.each<OrigenDeFotos>(['web', 'pinterest', 'instagram'])('si falla una búsqueda (%s), igual salen fotos de las otras', async (origen) => {
    const { looks, conFichaVieja, candidatasGuardadas } = montarConFotos({ buscador: crearBuscadorDePrueba({ fallas: { [origen]: sinCupo() } }) });
    conFichaVieja();
    const elegidos = looksDe(await looks('Q300'));
    expect(elegidos).toHaveLength(4);
    expect(elegidos.some(({ url }) => url.includes(origen))).toBe(false);
    expect(candidatasGuardadas.size).toBe(0); // no están todas: no sirven para otro intento
  });

  it('si falló una búsqueda y quedaron menos de 3 fotos buenas, se prueba otro día', async () => {
    const buscador = crearBuscadorDePrueba({ fallas: { web: sinCupo() } });
    const { looks, conFichaVieja, looksGuardados, elegirLooks, reloj, catalogo } = montarConFotos({ buscador });
    conFichaVieja();
    elegirLooks.mockResolvedValueOnce({ elegidas: [0, 1], ficha: null });
    expect(await looks('Q300')).toEqual(SIN_LOOKS);
    expect(looksGuardados.get('Q300')).toEqual({ looks: null, proximoIntento: new Date(HOY.getTime() + 20 * HORA) });
    expect(catalogo.get('Q300')).toEqual(FICHA_VIEJA);
    reloj.hora += 20 * HORA;
    expect(looksDe(await looks('Q300'))).toHaveLength(4);
  });

  it('si no se pudo bajar la mayoría de las miniaturas y quedaron menos de 3 buenas, también', async () => {
    let bajadas = 0;
    const fetchImpl = (async () => (++bajadas > 2 ? Promise.reject(new TypeError('fetch failed')) : respuestaDeImagen().respuesta)) as typeof fetch;
    const { looks, conFichaVieja, elegirLooks, looksGuardados } = montarConFotos({ fetchImpl, elegir: async (_, { length }) => ({ elegidas: Array.from({ length }, (_v, i) => i), ficha: null }) });
    conFichaVieja();
    expect(await looks('Q300')).toEqual(SIN_LOOKS);
    expect(elegirLooks.mock.calls[0][1]).toHaveLength(2); // la que no se bajó no se le muestra
    expect(looksGuardados.get('Q300')?.looks).toBeNull();
  });

  it.each<[string, ConFotos]>([
    ['el buscador, sin cupo', { buscador: crearBuscadorDePrueba({ fallas: FALLAN_TODAS }) }],
    ['Gemini', { elegir: () => Promise.reject(new GeminiApiError(400, 'API key not valid.')) }],
    [
      'Wikimedia',
      { wikimedia: createWikimedia({ fetchImpl: crearWikimediaDePrueba({ personas: [ARTISTA], caidos: ['www.wikidata.org'] }).fetchImpl, sleep: async () => undefined }) },
    ],
  ])('si falla %s no es un error: la ficha queda como estaba y se reintenta al otro día', async (_, roto) => {
    const { looks, ficha, conFichaVieja, estados, looksGuardados, reloj, catalogo } = montarConFotos(roto);
    conFichaVieja();
    expect(await looks('Q300')).toEqual(SIN_LOOKS);
    expect(consola).toHaveBeenCalled();
    expect(looksGuardados.get('Q300')).toEqual({ looks: null, proximoIntento: new Date(HOY.getTime() + 20 * HORA) });
    reloj.hora += 20 * HORA;
    expect(await looks('Q300')).toEqual(SIN_LOOKS);
    expect(looksGuardados.get('Q300')?.proximoIntento).toEqual(new Date(reloj.hora + 20 * HORA)); // volvió a probar
    expect((await ficha('Q300')).body).toEqual({ ficha: FICHA_VIEJA });
    expect(catalogo.get('Q300')).toEqual(FICHA_VIEJA);
    expect(estados()).toEqual([]);
  });

  it('sin la clave del buscador no se posterga ni se gasta nada: el día que se carga, se completan', async () => {
    const base = storeEnMemoria();
    const sinClave = montarConFotos({ base, buscadorDeFotos: null });
    sinClave.conFichaVieja();
    expect(await sinClave.looks('Q300')).toEqual(SIN_LOOKS);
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
    looksGuardados.set('Q300', { looks: null, proximoIntento: new Date(reloj.hora + 2 * 60_000) });
    expect(await looks('Q300')).toEqual({ status: 503, body: { error: 'error' } });
    expect(elegirLooks).not.toHaveBeenCalled();
    reloj.hora += 2 * 60_000;
    expect(looksDe(await looks('Q300'))).toHaveLength(4);
  });

  it('si la IA se cuelga se corta a los 48 segundos', async () => {
    jest.useFakeTimers({ now: HOY });
    try {
      const colgada = montarConFotos({ elegir: () => new Promise(() => undefined), now: () => new Date() });
      colgada.conFichaVieja();
      const una = colgada.looks('Q300');
      await jest.advanceTimersByTimeAsync(48_000);
      expect(await una).toEqual(SIN_LOOKS);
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
    expect(await looks('Q200')).toEqual(SIN_LOOKS);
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
    expect(await looks('Q300')).toEqual(SIN_LOOKS);
    expect(base.looksGuardados.get('Q300')?.proximoIntento).toEqual(new Date(HOY.getTime() + 20 * HORA));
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
    expect(await looks('Q300')).toEqual({ status: 200, body: { looks: [LOOK], ficha: FICHA_VIEJA } });
    expect(base.looksGuardados.get('Q300')?.looks).toEqual([LOOK]);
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

describe('la clave del buscador de fotos nunca aparece en respuestas ni logs', () => {
  const CLAVE = 'clave0secreta0de0serpapi';
  const URL_CON_CLAVE = `https://serpapi.com/search?engine=google_images&api_key=${CLAVE}`;
  const responde = (status: number, body: unknown) => async () => ({ ok: status === 200, status, json: async () => body }) as Response;
  const conFetch = (fetchImpl: () => Promise<Response>) => createSerpApi({ apiKey: CLAVE, fetchImpl: fetchImpl as unknown as typeof fetch });
  const metodos = ['log', 'info', 'warn', 'error', 'debug'] as const;

  it.each<[string, DependenciasReferentes['buscadorDeFotos']]>([
    ['fetch falla y cita la dirección entera', conFetch(() => Promise.reject(new TypeError(`error sending request for url (${URL_CON_CLAVE})`)))],
    ['un 401 que la cita', conFetch(responde(401, { error: `Invalid API key: ${CLAVE}` }))],
    ['un 429 que la cita', conFetch(responde(429, { error: `Your account ${CLAVE} has run out of searches.` }))],
    ['un 200 con un error que la cita', conFetch(responde(200, { error: URL_CON_CLAVE }))],
    ['otro proveedor que deja pasar su error', { buscar: () => Promise.reject(new TypeError(`falló ${URL_CON_CLAVE} (${CLAVE})`)), esMiniaturaPropia: () => true }],
  ])('%s', async (_, buscadorDeFotos) => {
    const espias = metodos.map((metodo) => jest.spyOn(console, metodo).mockImplementation(() => undefined));
    try {
      const { ficha, looks, conFichaVieja } = montarConFotos({ buscadorDeFotos });
      const nueva = await ficha('Q1');
      conFichaVieja();
      const vieja = await looks('Q300');
      expect(nueva.status).toBe(200);
      expect(vieja).toEqual(SIN_LOOKS);
      const escrito = espias.flatMap((espia) => espia.mock.calls.flat()).map((valor) => (valor instanceof Error ? `${valor.stack}` : JSON.stringify(valor)));
      expect(escrito.length).toBeGreaterThan(0); // la falla quedó anotada…
      for (const texto of [...escrito, JSON.stringify([nueva, vieja])]) {
        expect(texto).not.toContain(CLAVE); // …sin la clave ni la dirección
        expect(texto).not.toContain('serpapi.com');
      }
    } finally {
      espias.forEach((espia) => espia.mockRestore());
    }
  });

  it('aunque llegue en el mensaje de otro error, se tapa', async () => {
    const { ficha } = montar({ autenticar: () => Promise.reject(new Error(`${URL_CON_CLAVE}&q=1`)) });
    expect(await ficha('Q1')).toEqual({ status: 500, body: { error: 'error' } });
    const logs = JSON.stringify(consola.mock.calls);
    expect(logs).toContain('[clave]');
    expect(logs).not.toContain(CLAVE);
  });
});
