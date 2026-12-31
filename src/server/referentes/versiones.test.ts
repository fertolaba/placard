import { GeminiApiError } from '../../data/ai/geminiClient';
import type { FichaEstilo } from '../../domain/entities/FichaEstilo';
import { LIMITE_VERSIONES_POR_DIA, type FotoCandidata } from '../../domain/entities/VersionReferente';
import { BuscadorDeFotosError, type BuscadorDeFotos } from './buscadorDeFotos';
import { masLooksEnPinterest } from './busquedasDeLooks';
import type { ArmarEstiloDeFotos, CandidataLook, FilaReferente, FilaVersion } from './contract';
import { SIN_INTENTOS } from './esperas';
import { idDeFoto } from '../../domain/services/idDeFoto';
import { createManejador, type DependenciasReferentes } from './handler';
import type { RespuestaDelManejador } from './respuestas';
import { StoreError, type ReferentesStore } from './store';
import {
  crearBuscadorDePrueba,
  esMiniaturaDePrueba,
  fotoDePrueba,
  origenDe,
  respuestaDeImagen,
  type BuscadorDePrueba,
  type OrigenDePrueba,
} from './testing/fotosDePrueba';
import { storeEnMemoria } from './testing/storeDePrueba';
import { crearWikimediaDePrueba, type PersonaDePrueba } from './testing/wikimediaDePrueba';
import { createWikimedia } from './wikimedia';

const HOY = new Date('2026-12-28T15:00:00Z');
const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;
const TOKENS: Record<string, string> = { 'token-ana': 'ana', 'token-beto': 'beto' };

const YE: PersonaDePrueba = { id: 'Q300', nombre: 'Kanye West', alias: ['Ye'], instagram: 'kanyewest', nacimiento: '1977-06-08', descripcion: 'rapero estadounidense' };
const NATHY: PersonaDePrueba = { id: 'Q5', nombre: 'Nathy Peluso', nacimiento: '1995-01-12' };

const ficha = (estilo: FichaEstilo['estilo'], resumen: string): FichaEstilo => ({
  confianza: 'media',
  estilo,
  etiquetas: [estilo],
  resumen,
  claves: [1, 2, 3].map((n) => ({ titulo: `Clave ${n}`, descripcion: 'Algo.' })),
  paleta: ['#26262B', '#C0392B'],
  prendasClave: [{ nombre: 'Jean celeste', categoria: 'abajo', colorHex: '#9CC3E6', corte: 'baggy' }],
  cortes: ['baggy'],
  formality: 'casual',
});
const DEL_CATALOGO = ficha('Streetwear', 'La de todos');
const PERSONAL = ficha('Minimal', 'La que armó con sus fotos');

/** Se cuelga hasta que se la suelta: para que dos pedidos se crucen. */
function compuerta() {
  let abrir: () => void = () => undefined;
  const abierta = new Promise<void>((resolve) => (abrir = resolve));
  return { abrir: () => abrir(), abierta };
}

interface Opciones extends Partial<DependenciasReferentes> {
  buscador?: BuscadorDePrueba;
  armar?: ArmarEstiloDeFotos;
  base?: ReturnType<typeof storeEnMemoria>;
}

/** La función entera, con un reloj propio. La IA elige para la ficha las fotos 3, 1 y 2 de las que encontró el buscador: 4 por página. */
function montar({ buscador = crearBuscadorDePrueba(), armar, base = storeEnMemoria(), ...extra }: Opciones = {}) {
  const { fetchImpl, pedidos } = crearWikimediaDePrueba({ personas: [YE, NATHY] });
  const reloj = { hora: HOY.getTime() };
  const armarEstiloDeFotos = jest.fn<ReturnType<ArmarEstiloDeFotos>, Parameters<ArmarEstiloDeFotos>>(
    armar ?? (async () => ({ tipo: 'ficha', ficha: PERSONAL })),
  );
  const bajadas: string[] = [];
  const manejar = createManejador({
    autenticar: async (token) => TOKENS[token] ?? null,
    store: base.store,
    wikimedia: createWikimedia({ fetchImpl, now: () => HOY, sleep: async () => undefined }),
    generarEstilo: async () => ({ tipo: 'ficha', ficha: DEL_CATALOGO }),
    elegirLooks: async () => ({ elegidas: [2, 0, 1], ficha: DEL_CATALOGO }),
    armarEstiloDeFotos,
    mirarPrendas: null,
    buscadorDeFotos: buscador,
    esMiniaturaPropia: esMiniaturaDePrueba,
    // El contenido de cada miniatura es su dirección: así se ve cuáles le llegaron a la IA.
    fetchImpl: (async (url: string) => (bajadas.push(url), respuestaDeImagen({ partes: [new TextEncoder().encode(url)] }).respuesta)) as unknown as typeof fetch,
    now: () => new Date(reloj.hora),
    sleep: () => new Promise((resolve) => setImmediate(resolve)),
    ...extra,
  });
  const pedir = (body: Record<string, unknown>, token = 'token-ana') => manejar({ token, body });
  return {
    ...base,
    pedir,
    armarFicha: (id = 'Q300') => pedir({ accion: 'ficha', id }),
    candidatas: (token?: string, id = 'Q300') => pedir({ accion: 'candidatas', id }, token),
    mas: (token?: string, id = 'Q300') => pedir({ accion: 'mas_candidatas', id }, token),
    version: (fotos: unknown, token?: string, id = 'Q300') => pedir({ accion: 'version', id, fotos }, token),
    armarEstiloDeFotos,
    consultas: buscador.consultas,
    bajadas,
    reloj,
    pedidos,
    estadosDeVersiones: () => base.versionesPedidas.map(({ estado }) => estado),
  };
}

const fotosDe = ({ body }: RespuestaDelManejador) => (body as { candidatas: FotoCandidata[] }).candidatas;
const idsDe = (respuesta: RespuestaDelManejador) => fotosDe(respuesta).map(({ id }) => id);
const puedeBuscarMas = ({ body }: RespuestaDelManejador) => (body as { puedeBuscarMas: boolean }).puedeBuscarMas;
const versionDe = ({ body }: RespuestaDelManejador) => (body as { version: FilaVersion }).version;
const nombres = (fotos: { url: string }[]) => fotos.map(({ url }) => /([\w-]+)\.jpg$/.exec(url)![1]);
const vistas = (armar: { mock: { calls: Parameters<ArmarEstiloDeFotos>[] } }) =>
  armar.mock.calls.map(([fotos]) => fotos.map(({ base64 }) => /tbn:(.+)$/.exec(atob(base64))![1]));
const unTurno = () => new Promise((resolve) => setImmediate(resolve));
const sinCupo = () => new BuscadorDeFotosError('sin_cupo', 'Se acabaron las búsquedas.');
const sinRespuesta = () => new BuscadorDeFotosError('red', 'No contestó.');
/** Que no ande ninguna: al fallar la página 1 no hay 2, y se prueba con el respaldo. */
const todas = (falla: unknown): Partial<Record<OrigenDePrueba, unknown>> => ({ pinterest: falla, google: falla });
/** Con esto la página 1 sola alcanza: no hace falta el respaldo. */
const DE_A_6 = { cantidad: 6 };
const saturada = () => Promise.reject(new GeminiApiError(503, 'The model is overloaded.'));

/** Una foto guardada como la deja el buscador, sin pasar por él. */
const guardada = (n: number): CandidataLook => {
  const { titulo, url, miniatura, paginaUrl, sitio } = fotoDePrueba('google', n, YE.nombre);
  return { titulo, url, miniatura, paginaUrl, sitio };
};
const conFichaVieja = ({ catalogo }: ReturnType<typeof storeEnMemoria>, id = 'Q300') =>
  catalogo.set(id, { wikidata_id: id, nombre: 'Kanye West', estilo: 'Clásico' } as FilaReferente);

let consola: jest.SpyInstance;
beforeEach(() => {
  consola = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'info').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('puede_elegir', () => {
  it('sí, con el SQL y la clave de Gemini; el SQL se comprueba una sola vez', async () => {
    const base = storeEnMemoria();
    const comprobarVersiones = jest.fn(base.store.comprobarVersiones);
    const { pedir } = montar({ base, store: { ...base.store, comprobarVersiones } });
    for (let i = 0; i < 2; i++) expect(await pedir({ accion: 'puede_elegir' })).toEqual({ status: 200, body: { puedeElegir: true } });
    expect(comprobarVersiones).toHaveBeenCalledTimes(1);
    expect((await pedir({ accion: 'puede_elegir' }, 'vencido')).status).toBe(401);
  });

  it.each(['42P01', '42703', '42501', 'PGRST205'])('sin el SQL (%s) contesta que no, sin error', async (code) => {
    const base = storeEnMemoria();
    const { pedir } = montar({ base, store: { ...base.store, comprobarVersiones: () => Promise.reject(new StoreError(code, 'no existe')) } });
    expect(await pedir({ accion: 'puede_elegir' })).toEqual({ status: 200, body: { puedeElegir: false } });
  });

  it('sin la clave de Gemini tampoco; una falla cualquiera no es un "no"', async () => {
    expect((await montar({ armarEstiloDeFotos: null }).pedir({ accion: 'puede_elegir' })).body).toEqual({ puedeElegir: false });
    const base = storeEnMemoria();
    const caida = montar({ base, store: { ...base.store, comprobarVersiones: () => Promise.reject(new StoreError('08006', 'connection failure')) } });
    expect((await caida.pedir({ accion: 'puede_elegir' })).status).toBe(500);
  });
});

describe('las fotos para elegir', () => {
  it('abrir la grilla no gasta búsquedas de SerpApi, ni la segunda vez ni desde otra cuenta', async () => {
    const { armarFicha, candidatas, consultas, pedidos, armarEstiloDeFotos } = montar();
    await armarFicha();
    const [gastadas, aWikimedia] = [consultas.length, pedidos.length];
    const primera = await candidatas();
    expect(primera.status).toBe(200);
    expect(await candidatas()).toEqual(primera);
    expect(await candidatas('token-beto')).toEqual(primera);
    expect(consultas).toHaveLength(gastadas);
    expect(pedidos).toHaveLength(aWikimedia);
    expect(armarEstiloDeFotos).not.toHaveBeenCalled();
  });

  it('están todas las encontradas, primero las que eligió la IA en su orden, sin el título', async () => {
    const { armarFicha, candidatas, looksGuardados } = montar();
    await armarFicha();
    const respuesta = await candidatas();
    const fotos = fotosDe(respuesta);
    expect(nombres(fotos).sort()).toEqual([1, 2, 3, 4].flatMap((n) => [`pinterest-${n}`, `pinterest2-${n}`]).sort());
    expect(nombres(fotos).slice(0, 3)).toEqual(nombres(looksGuardados.get('Q300')!.looks!));
    for (const foto of fotos) expect(Object.keys(foto).sort()).toEqual(['id', 'miniatura', 'paginaUrl', 'sitio', 'url']);
    expect(puedeBuscarMas(respuesta)).toBe(true);
  });

  it('las que vencieron se buscan de nuevo una sola vez, aunque dos cuentas entren a la vez; la ficha y sus looks no cambian', async () => {
    const espera = compuerta();
    const buscador = crearBuscadorDePrueba();
    const buscar = buscador.buscar;
    const { armarFicha, candidatas, consultas, reloj, catalogo, looksGuardados, candidatasGuardadas } = montar({ buscador });
    await armarFicha();
    const antes = JSON.stringify([catalogo.get('Q300'), looksGuardados.get('Q300')]);
    reloj.hora += 26 * DIA;
    buscador.buscar = async (consulta) => (await espera.abierta, buscar(consulta));
    const pedidos = [candidatas(), candidatas('token-beto')];
    for (let i = 0; i < 5; i++) await unTurno();
    espera.abrir();
    const [una, otra] = await Promise.all(pedidos);
    expect(una.status).toBe(200);
    expect(otra).toEqual(una);
    expect(consultas).toHaveLength(2 + 2);
    await candidatas();
    expect(consultas).toHaveLength(4);
    expect(candidatasGuardadas.get('Q300')).toMatchObject({ fecha: new Date(reloj.hora), reservadaHasta: null });
    expect(JSON.stringify([catalogo.get('Q300'), looksGuardados.get('Q300')])).toBe(antes);
  });

  it('una ficha de la que nunca se guardaron fotos las busca al abrir la grilla, una sola vez', async () => {
    const montado = montar();
    conFichaVieja(montado);
    const respuestas = await Promise.all([montado.candidatas(), montado.candidatas('token-beto')]);
    for (const respuesta of respuestas) expect(fotosDe(respuesta)).toHaveLength(8);
    expect(montado.consultas).toHaveLength(2);
  });

  it('si de Pinterest son pocas se suman las del respaldo, una sola vez para todos', async () => {
    const montado = montar({ buscador: crearBuscadorDePrueba({ cantidad: { pinterest: 2, pinterest_2: 1, google: 2, mas: 1 } }) });
    conFichaVieja(montado);
    const respuestas = await Promise.all([montado.candidatas(), montado.candidatas('token-beto')]);
    for (const respuesta of respuestas) expect(fotosDe(respuesta)).toHaveLength(5);
    montado.reloj.hora += DIA;
    await montado.candidatas();
    expect(fotosDe(await montado.mas())).toHaveLength(6); // "Buscar más" no tiene respaldo
    expect(montado.consultas.map(origenDe)).toEqual(['pinterest', 'pinterest_2', 'google', 'mas']);
  });

  it('si la IA está eligiendo los looks de esa ficha, espera esas mismas fotos en vez de buscarlas dos veces', async () => {
    const espera = compuerta();
    const buscador = crearBuscadorDePrueba();
    const buscar = buscador.buscar;
    buscador.buscar = async (consulta) => (await espera.abierta, buscar(consulta));
    const montado = montar({ buscador });
    conFichaVieja(montado);
    const looks = montado.pedir({ accion: 'looks', id: 'Q300' });
    while (!montado.looksGuardados.get('Q300')) await unTurno();
    const grilla = montado.candidatas('token-beto');
    for (let i = 0; i < 5; i++) await unTurno();
    espera.abrir();
    expect(fotosDe(await grilla)).toHaveLength(8);
    expect((await looks).status).toBe(200);
    expect(montado.consultas).toHaveLength(2);
  });

  it('con que una búsqueda salga bien alcanza, y se guarda', async () => {
    const montado = montar({ buscador: crearBuscadorDePrueba({ fallas: { pinterest_2: sinCupo() } }) });
    conFichaVieja(montado);
    expect(nombres(fotosDe(await montado.candidatas()))).toEqual(['pinterest-1', 'pinterest-2', 'pinterest-3', 'pinterest-4']);
    await montado.candidatas();
    expect(montado.consultas).toHaveLength(2);
  });

  it('si faltó una parte, los looks de todos salen de lo que hay y después se pide solo la que falló', async () => {
    const base = storeEnMemoria();
    conFichaVieja(base);
    const aMedias = montar({ base, buscador: crearBuscadorDePrueba({ ...DE_A_6, fallas: { pinterest_2: sinRespuesta() } }) });
    const primeras = idsDe(await aMedias.candidatas());
    expect(primeras).toHaveLength(6);
    const despues = montar({ base, buscador: crearBuscadorDePrueba(DE_A_6) });
    const looks = () => despues.pedir({ accion: 'looks', id: 'Q300' }, 'token-beto');
    expect((await looks()).body).toMatchObject({ looks: [{}, {}, {}], proximoIntento: new Date(HOY.getTime() + 10 * MINUTO).toISOString() });
    expect(despues.consultas).toEqual([]);
    despues.reloj.hora += 10 * MINUTO;
    expect((await looks()).body).toMatchObject({ looks: [{}, {}, {}], proximoIntento: null });
    expect(despues.consultas.map(origenDe)).toEqual(['pinterest_2']);
    const completas = idsDe(await despues.candidatas()); // y la grilla ya tiene las que faltaban
    expect(completas).toHaveLength(12);
    expect(completas).toEqual(expect.arrayContaining(primeras)); // las que alguien pudo elegir siguen estando
    expect((await despues.version(primeras.slice(0, 3))).status).toBe(200);
    expect(despues.consultas).toHaveLength(1);
  });

  it('si al renovarlas falló una parte, al volver a abrir la grilla se repite solo esa, cuando ya se puede', async () => {
    const base = storeEnMemoria();
    const bien = montar({ base });
    await bien.armarFicha(); // los looks de todos ya son definitivos: nadie más va a completar las fotos
    const definitivos = base.looksGuardados.get('Q300');
    const aMedias = montar({ base, buscador: crearBuscadorDePrueba({ ...DE_A_6, fallas: { pinterest_2: sinRespuesta() } }) });
    aMedias.reloj.hora += 26 * DIA;
    expect(fotosDe(await aMedias.candidatas())).toHaveLength(6);
    const despues = montar({ base, buscador: crearBuscadorDePrueba(DE_A_6) });
    despues.reloj.hora = aMedias.reloj.hora + 9 * MINUTO;
    expect(fotosDe(await despues.candidatas())).toHaveLength(6);
    expect(despues.consultas).toEqual([]);
    despues.reloj.hora += MINUTO;
    expect(fotosDe(await despues.candidatas())).toHaveLength(12);
    await despues.candidatas('token-beto');
    expect(despues.consultas.map(origenDe)).toEqual(['pinterest_2']);
    expect(base.looksGuardados.get('Q300')).toEqual(definitivos);
  });

  it('si al repetirla vuelve a fallar, se eligen de las que hay: no es un error', async () => {
    const montado = montar({ buscador: crearBuscadorDePrueba({ ...DE_A_6, fallas: { pinterest_2: sinRespuesta() } }) });
    conFichaVieja(montado);
    const primeras = idsDe(await montado.candidatas());
    montado.reloj.hora += 10 * MINUTO;
    const otraVez = await montado.candidatas();
    expect(otraVez.status).toBe(200);
    expect(idsDe(otraVez)).toEqual(primeras);
    expect(montado.consultas.slice(2).map(origenDe)).toEqual(['pinterest_2']);
  });

  it('si alguien las está buscando para elegir, los looks esperan esas mismas en vez de buscarlas dos veces', async () => {
    const espera = compuerta();
    const buscador = crearBuscadorDePrueba();
    const buscar = buscador.buscar;
    buscador.buscar = async (consulta) => (await espera.abierta, buscar(consulta));
    const montado = montar({ buscador });
    conFichaVieja(montado);
    const grilla = montado.candidatas();
    while (!montado.candidatasGuardadas.get('Q300')?.control.proximo) await unTurno();
    const looks = montado.pedir({ accion: 'looks', id: 'Q300' }, 'token-beto');
    for (let i = 0; i < 5; i++) await unTurno();
    espera.abrir();
    expect(fotosDe(await grilla)).toHaveLength(8);
    expect((await looks).body).toMatchObject({ looks: [{}, {}, {}], proximoIntento: null });
    expect(montado.consultas).toHaveLength(2);
  });

  it('si al armar la ficha falló una búsqueda, abrir la grilla no gasta otras', async () => {
    const montado = montar({ buscador: crearBuscadorDePrueba({ fallas: { pinterest_2: sinCupo() } }) });
    await montado.armarFicha();
    expect(montado.looksGuardados.get('Q300')?.looks).toHaveLength(3);
    expect(fotosDe(await montado.candidatas())).toHaveLength(4);
    expect(montado.consultas).toHaveLength(2);
  });

  it('si la que salió bien no encontró nada y la otra falló, es un error: no queda guardada una grilla vacía', async () => {
    const montado = montar({ buscador: crearBuscadorDePrueba({ cantidad: {}, fallas: { pinterest: sinRespuesta() } }) });
    conFichaVieja(montado);
    expect(await montado.candidatas()).toEqual({ status: 502, body: { error: 'error' } });
    expect(montado.candidatasGuardadas.get('Q300')).toMatchObject({ fecha: new Date(0), reservadaHasta: null });
  });

  it('si el buscador no contesta, por 10 minutos no se gasta otra, y se dice enseguida', async () => {
    const base = storeEnMemoria();
    conFichaVieja(base);
    const sleep = jest.fn(async () => undefined);
    const mal = montar({ base, buscador: crearBuscadorDePrueba({ fallas: todas(sinRespuesta()) }) });
    expect(await mal.candidatas()).toEqual({ status: 502, body: { error: 'error' } });
    const otra = montar({ base, sleep });
    expect(await otra.candidatas('token-beto')).toEqual({ status: 503, body: { error: 'error' } });
    expect(otra.consultas).toEqual([]);
    expect(sleep).not.toHaveBeenCalled();
    otra.reloj.hora += 9 * MINUTO; // aunque falte poco: no es alguien buscándolas
    expect((await otra.candidatas('token-beto')).status).toBe(503);
    expect(sleep).not.toHaveBeenCalled();
    otra.reloj.hora += MINUTO;
    expect(fotosDe(await otra.candidatas('token-beto'))).toHaveLength(8);
  });

  it('el cuarto intento del día no gasta nada por ningún camino, y al otro día sí', async () => {
    const fallas = todas(sinRespuesta());
    const montado = montar({ buscador: crearBuscadorDePrueba({ fallas }) });
    conFichaVieja(montado);
    const looks = () => montado.pedir({ accion: 'looks', id: 'Q300' });
    // Uno al abrir la ficha y dos al elegir fotos, de dos cuentas: es un solo contador.
    await looks();
    for (const token of ['token-ana', 'token-beto']) {
      montado.reloj.hora += 10 * MINUTO;
      expect((await montado.candidatas(token)).status).toBe(502);
    }
    expect(montado.consultas).toHaveLength(6);
    for (const origen of ['pinterest', 'google'] as const) delete fallas[origen];
    montado.reloj.hora += HORA;
    const topeDelDia = { status: 429, body: { error: 'limite_diario' } };
    expect(await montado.candidatas()).toEqual(topeDelDia);
    expect(await montado.mas('token-beto')).toEqual(topeDelDia);
    expect((await looks()).body).toEqual({ looks: [], ficha: null, proximoIntento: '2026-12-29T03:00:00.000Z' });
    expect(montado.consultas).toHaveLength(6);
    montado.reloj.hora = new Date('2026-12-29T03:00:00Z').getTime();
    expect(fotosDe(await montado.candidatas())).toHaveLength(8);
  });

  it('las fotos guardadas se ven aunque ya no se pueda buscar más; "Buscar más" cuenta en el mismo tope', async () => {
    const montado = montar();
    await montado.armarFicha();
    const guardadas = montado.candidatasGuardadas.get('Q300')!;
    await montado.store.guardarCandidatas('Q300', { ...guardadas, control: { ...guardadas.control, intentos: 3 } });
    expect(fotosDe(await montado.candidatas())).toHaveLength(8);
    expect(await montado.mas()).toEqual({ status: 429, body: { error: 'limite_diario' } });
    expect(montado.consultas).toHaveLength(2);
    montado.reloj.hora += DIA;
    expect(fotosDe(await montado.mas())).toHaveLength(12);
    expect(montado.candidatasGuardadas.get('Q300')?.control).toEqual({ faltan: [], dia: '2026-12-29', intentos: 1, proximo: null });
  });

  it('el control de las búsquedas no es una foto: no aparece en la grilla ni se le manda a la IA', async () => {
    const montado = montar();
    await montado.armarFicha();
    expect(JSON.stringify(montado.filasDeBusquedas.get('Q300')!.candidatas)).toContain('"control"');
    const grilla = await montado.mas();
    expect(fotosDe(grilla)).toHaveLength(12);
    const armada = await montado.version(idsDe(grilla).slice(0, 6));
    expect(JSON.stringify([grilla, armada, montado.armarEstiloDeFotos.mock.calls])).not.toMatch(/control|intentos|faltan/);
  });

  it('si fallan todas es un error, quedan las viejas con su fecha y se puede volver a intentar', async () => {
    const base = storeEnMemoria();
    const bien = montar({ base });
    await bien.armarFicha();
    const viejas = base.candidatasGuardadas.get('Q300')!.candidatas;
    const mal = montar({ base, buscador: crearBuscadorDePrueba({ fallas: todas(sinCupo()) }) });
    mal.reloj.hora += 26 * DIA;
    expect(await mal.candidatas()).toEqual({ status: 502, body: { error: 'error' } });
    expect(base.candidatasGuardadas.get('Q300')).toMatchObject({ candidatas: viejas, fecha: HOY, reservadaHasta: null });
    bien.reloj.hora += 26 * DIA + 20 * HORA; // fue por falta de cupo
    expect(fotosDe(await bien.candidatas())).toHaveLength(8);
  });

  it('sin la clave de SerpApi se ven las vigentes, sin "Buscar más"; vencidas, "no disponible"', async () => {
    const base = storeEnMemoria();
    await montar({ base }).armarFicha();
    const sinClave = montar({ base, buscadorDeFotos: null });
    const respuesta = await sinClave.candidatas();
    expect(fotosDe(respuesta)).toHaveLength(8);
    expect(puedeBuscarMas(respuesta)).toBe(false);
    expect((await sinClave.version(idsDe(respuesta).slice(0, 3))).status).toBe(200); // y con esas se arma igual
    expect(await sinClave.mas()).toEqual({ status: 503, body: { error: 'no_disponible' } });
    sinClave.reloj.hora += 26 * DIA;
    expect(await sinClave.candidatas()).toEqual({ status: 503, body: { error: 'no_disponible' } });
  });

  it('quien no tiene ficha, o ya no pasa la revisión, no tiene fotos para elegir', async () => {
    const montado = montar();
    expect(await montado.candidatas()).toEqual({ status: 422, body: { error: 'no_encontrado' } });
    conFichaVieja(montado, 'Q999');
    expect(await montado.candidatas('token-ana', 'Q999')).toEqual({ status: 422, body: { error: 'no_encontrado' } });
    expect(montado.candidatasGuardadas.get('Q999')?.reservadaHasta).toBeNull();
    expect(montado.consultas).toEqual([]);
  });

  it('si quien las está buscando no termina nunca, deja de esperar; la reserva colgada vence a los 2 minutos', async () => {
    const montado = montar();
    conFichaVieja(montado);
    await montado.store.reservarRenovacion('Q300', HOY, HOY, new Date(HOY.getTime() + 2 * 60_000));
    expect(await montado.candidatas()).toEqual({ status: 503, body: { error: 'error' } });
    expect(montado.consultas).toEqual([]);
    montado.reloj.hora += 2 * 60_000;
    expect(fotosDe(await montado.candidatas())).toHaveLength(8);
  });
});

describe('buscar más fotos', () => {
  it('es una sola búsqueda entre dos cuentas, aunque la pidan a la vez, y nunca más', async () => {
    const espera = compuerta();
    const buscador = crearBuscadorDePrueba();
    const buscar = buscador.buscar;
    const { armarFicha, candidatas, mas, consultas, reloj } = montar({ buscador });
    await armarFicha();
    const antes = await candidatas();
    buscador.buscar = async (consulta) => (await espera.abierta, buscar(consulta));
    const pedidos = [mas(), mas('token-beto')];
    for (let i = 0; i < 5; i++) await unTurno();
    espera.abrir();
    const [una, otra] = await Promise.all(pedidos);
    expect(otra).toEqual(una);
    expect(consultas.slice(2)).toEqual([masLooksEnPinterest(YE as { nombre: string; alias: string[] })]); // una página, sin respaldo
    expect(fotosDe(una).slice(0, 8)).toEqual(fotosDe(antes)); // las nuevas van al final
    expect(nombres(fotosDe(una)).slice(8)).toEqual(['mas-1', 'mas-2', 'mas-3', 'mas-4']);
    expect(puedeBuscarMas(una)).toBe(false);

    expect(await mas('token-beto')).toEqual(una);
    expect(await candidatas()).toEqual(una);
    reloj.hora += 26 * DIA; // vencen con las otras, pero el botón no vuelve
    const despues = await candidatas();
    expect(nombres(fotosDe(despues))).toEqual(nombres(fotosDe(antes)));
    expect(puedeBuscarMas(despues)).toBe(false);
    await mas();
    expect(consultas).toHaveLength(2 + 1 + 2);
  });

  it('las que ya estaban no se repiten, y si no había ninguna nueva también queda usada', async () => {
    const buscador = crearBuscadorDePrueba();
    const { armarFicha, mas, consultas, candidatasGuardadas } = montar({ buscador });
    await armarFicha();
    buscador.buscar = async (consulta) => (
      consultas.push(consulta), { fotos: [1, 2, 3].map((n) => fotoDePrueba('pinterest', n, YE.nombre)), siguiente: 'otra', corregida: false }
    );
    const respuesta = await mas();
    expect(fotosDe(respuesta)).toHaveLength(8);
    expect(puedeBuscarMas(respuesta)).toBe(false);
    expect(candidatasGuardadas.get('Q300')?.extra).toEqual([]);
    await mas();
    expect(consultas).toHaveLength(3);
  });

  it('si falla no queda usada: se puede volver a intentar', async () => {
    const buscador = crearBuscadorDePrueba();
    const buscar = buscador.buscar;
    const { armarFicha, candidatas, mas, candidatasGuardadas, reloj } = montar({ buscador });
    await armarFicha();
    buscador.buscar = () => Promise.reject(sinCupo());
    expect(await mas()).toEqual({ status: 502, body: { error: 'error' } });
    expect(candidatasGuardadas.get('Q300')).toMatchObject({ extra: null, reservadaHasta: null });
    expect(puedeBuscarMas(await candidatas())).toBe(true);
    buscador.buscar = buscar;
    reloj.hora += 19 * HORA;
    expect(await mas()).toEqual({ status: 503, body: { error: 'error' } }); // sin cupo se esperan 20 horas
    reloj.hora += HORA;
    expect(fotosDe(await mas())).toHaveLength(12);
  });

  it('no cambia lo que faltaba de la tanda: después se pide igual', async () => {
    const montado = montar({ buscador: crearBuscadorDePrueba({ ...DE_A_6, fallas: { pinterest_2: sinRespuesta() } }) });
    await montado.armarFicha();
    const falta = { faltan: ['pinterest_2'], siguiente: 'pagina-2' };
    expect(montado.candidatasGuardadas.get('Q300')!.control).toMatchObject(falta);
    montado.reloj.hora += 10 * MINUTO;
    montado.consultas.length = 0;
    // Primero se repite la que faltaba. Vuelve a fallar, y mientras se espera tampoco se piden más.
    expect(fotosDe(await montado.candidatas())).toHaveLength(6);
    expect((await montado.mas()).status).toBe(503);
    montado.reloj.hora += 10 * MINUTO;
    expect(fotosDe(await montado.mas())).toHaveLength(12);
    expect(montado.consultas.map(origenDe)).toEqual(['pinterest_2', 'mas']);
    expect(montado.candidatasGuardadas.get('Q300')!.control).toMatchObject({ ...falta, intentos: 3 });
  });

  it('si el buscador no contesta, por unos minutos no se gasta otra; las fotos que ya había se siguen viendo', async () => {
    const buscador = crearBuscadorDePrueba();
    const buscar = buscador.buscar;
    const { armarFicha, candidatas, mas, consultas, reloj } = montar({ buscador });
    await armarFicha();
    buscador.buscar = () => Promise.reject(sinRespuesta());
    expect(await mas()).toEqual({ status: 502, body: { error: 'error' } });
    buscador.buscar = buscar;
    expect(await mas('token-beto')).toEqual({ status: 503, body: { error: 'error' } });
    expect(consultas).toHaveLength(2);
    expect(fotosDe(await candidatas())).toHaveLength(8);
    reloj.hora += 10 * 60_000;
    expect(fotosDe(await mas())).toHaveLength(12);
  });
});

describe('la versión personal', () => {
  it('la versión de una cuenta no cambia lo que ve otra, ni el catálogo', async () => {
    const { armarFicha, candidatas, version, versiones, catalogo, looksGuardados, armarEstiloDeFotos } = montar();
    await armarFicha();
    const deTodos = JSON.stringify([...catalogo, ...looksGuardados]);
    const ids = idsDe(await candidatas());
    const deAna = [ids[7], ids[0], ids[4]];
    const deBeto = ids.slice(2, 8);
    armarEstiloDeFotos.mockResolvedValueOnce({ tipo: 'ficha', ficha: ficha('Vanguardia', 'La de Ana') });
    const una = await version(deAna);
    const otra = await version(deBeto, 'token-beto');

    expect(una).toMatchObject({ status: 200, body: { version: { wikidata_id: 'Q300', estilo: 'Vanguardia', descripcion: 'La de Ana', formalidad: 'casual', confianza: 'media' } } });
    expect(versionDe(una).looks.map(({ url }) => idDeFoto(url))).toEqual(deAna); // en el orden elegido
    for (const look of versionDe(una).looks) expect(Object.keys(look).sort()).toEqual(['miniatura', 'paginaUrl', 'sitio', 'url']);
    expect([...versiones.keys()]).toEqual(['ana Q300', 'beto Q300']);
    expect(versiones.get('ana Q300')).toEqual(versionDe(una));
    expect(versiones.get('beto Q300')).toEqual(versionDe(otra));
    expect(versionDe(otra)).toMatchObject({ estilo: 'Minimal' });
    expect(versionDe(otra).looks.map(({ url }) => idDeFoto(url))).toEqual(deBeto);
    expect(JSON.stringify([...catalogo, ...looksGuardados])).toBe(deTodos);
    expect((await armarFicha()).body).toMatchObject({ ficha: { descripcion: 'La de todos' } });
  });

  it('a la IA le llegan solo las elegidas, en una consulta y sin decir de quién son', async () => {
    const { armarFicha, candidatas, version, armarEstiloDeFotos, bajadas, consultas, estadosDeVersiones } = montar();
    await armarFicha();
    const fotos = fotosDe(await candidatas());
    const [elegidas, gastadas] = [[fotos[7], fotos[2], fotos[5]], consultas.length];
    bajadas.length = 0;
    await version(elegidas.map(({ id }) => id));
    expect(vistas(armarEstiloDeFotos)).toEqual([nombres(elegidas)]);
    expect(armarEstiloDeFotos.mock.calls[0]).toHaveLength(1);
    expect(bajadas.sort()).toEqual(elegidas.map(({ miniatura }) => miniatura).sort());
    expect(consultas).toHaveLength(gastadas);
    expect(estadosDeVersiones()).toEqual(['guardada']);
  });

  it('no se puede analizar una foto que no sea candidata de ese artista: no llega a Gemini ni gasta cupo', async () => {
    const montado = montar();
    const { armarFicha, candidatas, version, armarEstiloDeFotos, versionesPedidas, versiones, bajadas } = montado;
    await armarFicha();
    conFichaVieja(montado, 'Q5');
    await montado.store.guardarCandidatas('Q5', { candidatas: [50, 51, 52].map(guardada), fecha: HOY, control: SIN_INTENTOS });
    const ids = idsDe(await candidatas());
    const deOtra = idsDe(await candidatas('token-ana', 'Q5'));
    expect(deOtra).toHaveLength(3);
    bajadas.length = 0;
    for (const fotos of [deOtra, [ids[0], ids[1], deOtra[0]]]) {
      expect(await version(fotos)).toEqual({ status: 422, body: { error: 'foto_desconocida' } });
    }
    // Una dirección no entra nunca, ni siquiera la de una candidata.
    const direcciones = fotosDe(await candidatas()).slice(0, 3).map(({ url }) => url);
    for (const fotos of [direcciones, [ids[0], ids[1], 'https://malo.com/a.jpg'], [ids[0], ids[1], { url: direcciones[0] }]]) {
      expect(await version(fotos)).toEqual({ status: 400, body: { error: 'pedido_invalido' } });
    }
    expect(armarEstiloDeFotos).not.toHaveBeenCalled();
    expect(bajadas).toEqual([]);
    expect(versionesPedidas).toEqual([]);
    expect(versiones.size).toBe(0);
  });

  it('con menos de 3, más de 6 o repetidas no se hace nada', async () => {
    const { armarFicha, candidatas, version, armarEstiloDeFotos, versionesPedidas, bajadas } = montar();
    await armarFicha();
    const ids = idsDe(await candidatas());
    bajadas.length = 0;
    for (const fotos of [[], ids.slice(0, 2), ids.slice(0, 7), [ids[0], ids[1], ids[1]], ids[0], undefined, null, { length: 3 }]) {
      expect(await version(fotos)).toEqual({ status: 400, body: { error: 'pedido_invalido' } });
    }
    expect(await version(ids.slice(0, 3), 'token-ana', 'drake')).toMatchObject({ status: 400 });
    expect([armarEstiloDeFotos.mock.calls, versionesPedidas, bajadas]).toEqual([[], [], []]);
    expect((await version(ids.slice(0, 3))).status).toBe(200);
    expect((await version(ids.slice(0, 6))).status).toBe(200);
  });

  it('valen las de "Buscar más" y las vencidas: elegirlas nunca gasta una búsqueda', async () => {
    const { armarFicha, mas, version, consultas, reloj } = montar();
    await armarFicha();
    const ids = idsDe(await mas());
    const gastadas = consultas.length;
    reloj.hora += 40 * DIA;
    const elegidas = [ids[9], ids[0], ids[11]];
    const respuesta = await version(elegidas);
    expect(versionDe(respuesta).looks.map(({ url }) => idDeFoto(url))).toEqual(elegidas);
    expect(nombres(versionDe(respuesta).looks)).toEqual(['mas-2', expect.stringContaining('pinterest'), 'mas-4']);
    expect(consultas).toHaveLength(gastadas);
  });

  it(`deja armar ${LIMITE_VERSIONES_POR_DIA} por cuenta y por día, contando las que reemplazan a otra; no gasta el límite de las fichas`, async () => {
    const { armarFicha, candidatas, version, armarEstiloDeFotos, estados } = montar();
    await armarFicha();
    const ids = idsDe(await candidatas()).slice(0, 3);
    for (let i = 0; i < LIMITE_VERSIONES_POR_DIA; i++) expect((await version(ids)).status).toBe(200);
    expect(await version(ids)).toEqual({ status: 429, body: { error: 'limite_diario' } });
    expect(armarEstiloDeFotos).toHaveBeenCalledTimes(LIMITE_VERSIONES_POR_DIA);
    expect((await version(ids, 'token-beto')).status).toBe(200); // el límite es de cada cuenta
    expect(estados()).toEqual(['guardada']);
    expect((await armarFicha('Q5')).status).toBe(200);
  });

  it('si la IA falla, queda la versión anterior y no gasta cupo', async () => {
    const { armarFicha, candidatas, version, armarEstiloDeFotos, versiones, estadosDeVersiones } = montar();
    await armarFicha();
    const ids = idsDe(await candidatas());
    await version(ids.slice(0, 3));
    const anterior = versiones.get('ana Q300');
    armarEstiloDeFotos.mockImplementation(saturada);
    for (let i = 0; i < LIMITE_VERSIONES_POR_DIA + 2; i++) {
      expect(await version(ids.slice(2, 8))).toEqual({ status: 503, body: { error: 'error' } });
    }
    expect(versiones.get('ana Q300')).toBe(anterior);
    expect(new Set(estadosDeVersiones().slice(1))).toEqual(new Set(['fallida']));
    armarEstiloDeFotos.mockResolvedValue({ tipo: 'ficha', ficha: PERSONAL });
    expect((await version(ids.slice(2, 8))).status).toBe(200);
  });

  it('una respuesta que no sirve, o que no se pudo guardar, tampoco la pisa; esas sí cuentan', async () => {
    const base = storeEnMemoria();
    const guardarVersion = jest.fn(base.store.guardarVersion);
    const { armarFicha, candidatas, version, armarEstiloDeFotos, versiones, estadosDeVersiones } = montar({ base, store: { ...base.store, guardarVersion } });
    await armarFicha();
    const ids = idsDe(await candidatas());
    await version(ids.slice(0, 3));
    const anterior = versiones.get('ana Q300');
    armarEstiloDeFotos.mockResolvedValueOnce({ tipo: 'invalida' });
    expect(await version(ids.slice(3, 6))).toEqual({ status: 422, body: { error: 'sin_informacion' } });
    guardarVersion.mockRejectedValueOnce(new StoreError('23514', 'violates check constraint'));
    expect(await version(ids.slice(3, 6))).toEqual({ status: 500, body: { error: 'error' } });
    expect(versiones.get('ana Q300')).toBe(anterior);
    expect(estadosDeVersiones()).toEqual(['guardada', 'invalida', 'invalida']);
  });

  it('si no se bajan al menos 3 miniaturas no se le pregunta a la IA ni se gasta cupo; con 3 de 6 alcanza', async () => {
    let queFallan = 4;
    const fetchImpl = (async () => (queFallan-- > 0 ? Promise.reject(new TypeError('fetch failed')) : respuestaDeImagen().respuesta)) as unknown as typeof fetch;
    const base = storeEnMemoria();
    await montar({ base }).armarFicha();
    const { candidatas, version, armarEstiloDeFotos, estadosDeVersiones } = montar({ base, fetchImpl });
    const ids = idsDe(await candidatas()).slice(0, 6);
    expect(await version(ids)).toEqual({ status: 502, body: { error: 'error' } });
    expect(armarEstiloDeFotos).not.toHaveBeenCalled();
    expect(estadosDeVersiones()).toEqual(['fallida']);
    queFallan = 3;
    expect(versionDe(await version(ids)).looks).toHaveLength(6); // se guardan las seis: la que no se bajó puede andar en el teléfono
    expect(armarEstiloDeFotos.mock.calls[0][0]).toHaveLength(3);
  });

  it('una miniatura guardada que no es del buscador no se baja', async () => {
    const montado = montar();
    conFichaVieja(montado);
    const ajena = { ...guardada(4), miniatura: 'https://169.254.169.254/latest/meta-data' };
    await montado.store.guardarCandidatas('Q300', { candidatas: [guardada(1), guardada(2), guardada(3), ajena], fecha: HOY, control: SIN_INTENTOS });
    const ids = idsDe(await montado.candidatas());
    expect((await montado.version(ids)).status).toBe(200);
    expect(montado.bajadas).toHaveLength(3);
    expect(montado.bajadas.every(esMiniaturaDePrueba)).toBe(true);
  });

  it('si la IA se cuelga se corta a los 48 segundos, con la reserva cerrada', async () => {
    jest.useFakeTimers({ now: HOY });
    try {
      const { armarFicha, candidatas, version, estadosDeVersiones } = montar({ armar: () => new Promise(() => undefined), now: () => new Date() });
      await armarFicha();
      const colgada = version(idsDe(await candidatas()).slice(0, 3));
      await jest.advanceTimersByTimeAsync(48_000);
      expect(await colgada).toEqual({ status: 503, body: { error: 'error' } });
      expect(estadosDeVersiones()).toEqual(['fallida']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('sin ficha en el catálogo, sin la clave de Gemini o sin el SQL no se arma nada', async () => {
    const ids = [1, 2, 3].map((n) => idDeFoto(guardada(n).url));
    const sinFicha = montar();
    expect(await sinFicha.version(ids)).toEqual({ status: 422, body: { error: 'no_encontrado' } });
    const base = storeEnMemoria();
    await montar({ base }).armarFicha();
    expect(await montar({ base, armarEstiloDeFotos: null }).version(ids)).toEqual({ status: 503, body: { error: 'no_disponible' } });
    const store = { ...base.store, comprobarVersiones: () => Promise.reject(new StoreError('PGRST205', 'no existe')) };
    const sinSql = montar({ base, store });
    expect(await sinSql.version(ids)).toEqual({ status: 503, body: { error: 'no_disponible' } });
    expect(sinSql.armarEstiloDeFotos).not.toHaveBeenCalled();
    expect(base.versionesPedidas).toEqual([]);
  });

  it('nada de lo que se registra lleva la cuenta, el token ni las fotos', async () => {
    const { armarFicha, candidatas, version } = montar({ armar: saturada });
    await armarFicha();
    await version(idsDe(await candidatas()).slice(0, 3));
    const logs = JSON.stringify(consola.mock.calls);
    expect(logs).toContain('overloaded');
    expect(logs).not.toMatch(/token-ana|"ana"|https?:|Kanye/);
  });
});

it('sin el SQL nuevo lo de antes anda igual: buscar, la ficha y sus looks', async () => {
  const base = storeEnMemoria();
  const falta = () => Promise.reject(new StoreError('42703', 'no existe'));
  const store: ReferentesStore = {
    ...base.store,
    comprobarVersiones: falta,
    getFotosGuardadas: falta,
    reservarRenovacion: falta,
    reservarMasFotos: falta,
    guardarMasFotos: falta,
    soltarBusqueda: falta,
    reservarVersion: falta,
    cerrarVersion: falta,
    guardarVersion: falta,
  };
  const { pedir, armarFicha, candidatas, mas, consultas } = montar({ base, store });
  expect((await pedir({ accion: 'buscar', texto: 'kanye' })).status).toBe(200);
  expect((await armarFicha()).body).toMatchObject({ ficha: { descripcion: 'La de todos' } });
  expect((await pedir({ accion: 'looks', id: 'Q300' })).body).toMatchObject({ looks: [{}, {}, {}] });
  const gastadas = consultas.length;
  for (const respuesta of [await candidatas(), await mas()]) expect(respuesta).toEqual({ status: 503, body: { error: 'no_disponible' } });
  expect(consultas).toHaveLength(gastadas);
});

it('la clave del buscador no aparece en respuestas ni registros cuando falla al abrir la grilla', async () => {
  const conClave = 'https://serpapi.com/search?engine=pinterest&api_key=clave0secreta0';
  const buscadorDeFotos: BuscadorDeFotos = { buscar: () => Promise.reject(new TypeError(`falló ${conClave}`)) };
  const montado = montar({ buscadorDeFotos });
  conFichaVieja(montado);
  const respuesta = await montado.candidatas();
  expect(respuesta).toEqual({ status: 502, body: { error: 'error' } });
  expect(consola).toHaveBeenCalled();
  expect(JSON.stringify([respuesta, consola.mock.calls])).not.toMatch(/clave0secreta0|serpapi\.com/);
});
