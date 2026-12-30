import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import type { LookReferente } from '../../domain/entities/Referente';
import { GetLooksReferente } from '../../domain/usecases/GetLooksReferente';
import { OcultarLook } from '../../domain/usecases/OcultarLook';
import type { FilaReferente, PedidoReferentes } from '../../server/referentes/contract';
import { SupabaseReferenteCatalogRepository } from './SupabaseReferenteCatalogRepository';

interface Consulta {
  tabla: string;
  accion: 'select' | 'upsert' | 'delete';
  columnas?: string;
  filtros: Record<string, unknown>;
  datos?: unknown;
  opciones?: unknown;
}
interface Respuesta {
  data?: unknown;
  error: { code?: string; message?: string } | null;
  status: number;
}

const SIN_RED: Respuesta = { data: null, error: { code: '', message: 'TypeError: Network request failed' }, status: 0 };
const SIN_TABLA: Respuesta = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.user_referentes'" }, status: 404 };
const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';

const fila = (id: string, nombre = `Persona ${id}`): FilaReferente => ({
  wikidata_id: id,
  nombre,
  genero: 'unisex',
  descripcion: 'Resumen',
  estilo: 'Minimal',
  estilos: ['Minimal'],
  paleta: ['#26262B'],
  cortes: [],
  prendas: [{ nombre: 'Remera negra', categoria: 'arriba', colorHex: '#26262B' }],
  claves: [],
  formalidad: null,
  formalidad_min: null,
  formalidad_max: null,
  tolerancia_estampas: null,
  foto_url: null,
  foto_autor: null,
  foto_licencia: null,
  foto_licencia_url: null,
  foto_pagina_url: null,
  confianza: 'media',
});

interface FotoOculta {
  user_id: string;
  referente_id: string;
  foto_url: string;
}

/** Un Supabase de mentira: el catálogo compartido y lo de cada cuenta, como las tablas de verdad. */
function supabaseDePrueba(catalogo: FilaReferente[] = [fila('Q1'), fila('Q2'), fila('Q3')]) {
  const sumados: { user_id: string; wikidata_id: string }[] = []; // del más viejo al más nuevo
  const ocultas: FotoOculta[] = [];
  const looks = new Map<string, unknown>(); // la columna `looks_web` de cada ficha
  const proximos = new Map<string, string>(); // y la de cuándo se puede volver a buscar
  const consultas: Consulta[] = [];
  const pedidos: PedidoReferentes[] = [];
  const senales: (AbortSignal | undefined)[] = [];
  const control: { tabla: ((consulta: Consulta) => Respuesta | null) | null; funcion: (pedido: PedidoReferentes) => unknown } = {
    tabla: null, // si devuelve algo, esa es la respuesta en lugar de la normal
    funcion: (pedido) => (pedido.accion === 'ficha' ? { ficha: catalogo.find((una) => una.wikidata_id === pedido.id) } : { resultados: [] }),
  };

  const contestar = (consulta: Consulta): Respuesta => {
    const forzada = control.tabla?.(consulta);
    if (forzada) return forzada;
    const { accion, filtros } = consulta;
    if (consulta.tabla === 'user_referente_fotos_ocultas') {
      const cumple = (una: FotoOculta, valores: object) => Object.entries(valores).every(([clave, valor]) => una[clave as keyof FotoOculta] === valor);
      if (accion === 'select') return { data: ocultas.filter((una) => cumple(una, filtros)), error: null, status: 200 };
      const nueva = consulta.datos as FotoOculta;
      if (!ocultas.some((una) => cumple(una, nueva))) ocultas.push(nueva);
      return { error: null, status: 201 };
    }
    if (accion === 'upsert') {
      const nuevo = consulta.datos as (typeof sumados)[number];
      if (!catalogo.some((una) => una.wikidata_id === nuevo.wikidata_id)) return { error: { code: '23503', message: 'foreign key' }, status: 409 };
      if (!sumados.some((una) => una.user_id === nuevo.user_id && una.wikidata_id === nuevo.wikidata_id)) sumados.push(nuevo);
      return { error: null, status: 201 };
    }
    const coincide = (una: (typeof sumados)[number]) => Object.entries(filtros).every(([clave, valor]) => una[clave as keyof typeof una] === valor);
    if (accion === 'delete') {
      sumados.splice(0, sumados.length, ...sumados.filter((una) => !coincide(una)));
      return { error: null, status: 204 };
    }
    if (consulta.tabla === 'referentes_catalogo') {
      if (!pideLooks(consulta)) return { data: [], error: null, status: 200 };
      const id = filtros.wikidata_id as string;
      const suya = catalogo.find((una) => una.wikidata_id === id);
      const deLooks = { looks_web: looks.get(id) ?? null, looks_web_proximo_intento: proximos.get(id) ?? null };
      return { data: suya ? { ...suya, ...deLooks } : null, error: null, status: 200 };
    }
    const data = sumados.filter(coincide).reverse().map((una) => ({ ficha: catalogo.find((otra) => otra.wikidata_id === una.wikidata_id) }));
    return { data, error: null, status: 200 };
  };

  const client = {
    from(tabla: string) {
      const consulta: Consulta = { tabla, accion: 'select', filtros: {} };
      const builder: Record<string, unknown> = {
        upsert: (datos: unknown, opciones: unknown) => Object.assign(consulta, { accion: 'upsert', datos, opciones }) && builder,
        delete: () => Object.assign(consulta, { accion: 'delete' }) && builder,
        eq: (columna: string, valor: unknown) => Object.assign(consulta.filtros, { [columna]: valor }) && builder,
        then: (resolve: (respuesta: Respuesta) => unknown, reject: (error: unknown) => unknown) => {
          consultas.push(consulta);
          return Promise.resolve().then(() => contestar(consulta)).then(resolve, reject);
        },
      };
      builder.select = (columnas: string) => Object.assign(consulta, { columnas }) && builder;
      for (const metodo of ['order', 'limit', 'abortSignal', 'retry', 'maybeSingle']) builder[metodo] = () => builder;
      return builder;
    },
    functions: {
      async invoke(_nombre: string, { body, signal }: { body: PedidoReferentes; signal?: AbortSignal }) {
        pedidos.push(body);
        senales.push(signal);
        try {
          return { data: await control.funcion(body), error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
    },
  };
  return { client: client as unknown as SupabaseClient, catalogo, consultas, pedidos, senales, control, sumados, ocultas, looks, proximos };
}

const pideLooks = ({ columnas }: Consulta) => columnas?.includes('looks_web') ?? false;

const LOOK: LookReferente = {
  url: 'https://i.pinimg.com/originals/a.jpg',
  miniatura: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:a',
  paginaUrl: 'https://www.pinterest.com/pin/1/',
  sitio: 'Pinterest',
};
/** Un look de los de antes: de Commons, sin miniatura ni sitio. */
const LOOK_DE_COMMONS = { url: 'https://upload.wikimedia.org/A.jpg', autor: 'Ana', licencia: 'CC BY 2.0', paginaUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' };

const httpError = (status: number, body: unknown) =>
  new FunctionsHttpError({ status, json: async () => (body === undefined ? Promise.reject(new Error('no es JSON')) : body) });
/** "No pudimos cargarlos, se puede reintentar ya": no es lo mismo que no haya. */
const NO_SE_PUDO = { looks: [], ficha: null, proximoIntento: expect.any(Date) };
const lanzar = (error: unknown) => () => {
  throw error;
};
const ids = (referentes: { id: string }[]) => referentes.map(({ id }) => id);

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  warn.mockRestore();
  jest.restoreAllMocks();
});

describe('mis referentes', () => {
  it('agregar y quitar actualiza la lista, del más nuevo al más viejo y sin repetir', async () => {
    const { client, consultas } = supabaseDePrueba();
    const repository = new SupabaseReferenteCatalogRepository(client, async () => ANA);
    await expect(repository.getMisReferentes()).resolves.toEqual([]);
    expect(ids(await repository.agregar('Q1'))).toEqual(['Q1']);
    expect(ids(await repository.agregar('Q2'))).toEqual(['Q2', 'Q1']);
    expect(ids(await repository.agregar('Q1'))).toEqual(['Q2', 'Q1']); // ya estaba
    expect(consultas.find(({ accion }) => accion === 'upsert')).toMatchObject({
      tabla: 'user_referentes',
      datos: { user_id: ANA, wikidata_id: 'Q1' },
      opciones: { onConflict: 'user_id,wikidata_id', ignoreDuplicates: true },
    });
    expect(ids(await repository.quitar('Q2'))).toEqual(['Q1']);
    expect(consultas.find(({ accion }) => accion === 'delete')?.filtros).toEqual({ user_id: ANA, wikidata_id: 'Q2' });
  });

  it('otra cuenta no ve los de la anterior', async () => {
    const { client, sumados } = supabaseDePrueba();
    let cuenta = ANA;
    const repository = new SupabaseReferenteCatalogRepository(client, async () => cuenta);
    await repository.agregar('Q1');
    repository.clear();
    cuenta = BETO;
    await expect(repository.getMisReferentes()).resolves.toEqual([]);
    expect(ids(await repository.agregar('Q2'))).toEqual(['Q2']);
    await repository.quitar('Q1'); // no toca el de la otra cuenta
    expect(sumados).toContainEqual({ user_id: ANA, wikidata_id: 'Q1' });
  });

  it('lo que llega después de cerrar la sesión se descarta', async () => {
    const { client, sumados } = supabaseDePrueba();
    sumados.push({ user_id: ANA, wikidata_id: 'Q1' });
    const repository = new SupabaseReferenteCatalogRepository(client, async () => ANA);
    const lectura = repository.getMisReferentes();
    repository.clear();
    await expect(lectura).resolves.toEqual([]);
  });

  it.each(['PGRST205', 'PGRST200', '42P01', '42501'])('sin las tablas (%s) la lista es vacía y avisa una sola vez', async (code) => {
    const { client, control } = supabaseDePrueba();
    control.tabla = () => ({ ...SIN_TABLA, error: { code, message: 'no existe' } });
    const repository = new SupabaseReferenteCatalogRepository(client, async () => ANA);
    await expect(repository.getMisReferentes()).resolves.toEqual([]);
    await expect(repository.getMisReferentes()).resolves.toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('20261228000000_referentes.sql');
    await expect(repository.agregar('Q1')).rejects.toMatchObject({ motivo: 'no-disponible' });
    await expect(repository.quitar('Q1')).rejects.toMatchObject({ motivo: 'no-disponible' });
  });

  it('sin internet falla con "sin conexión"; sin ficha en el catálogo, con "no encontrado"', async () => {
    const { client, control } = supabaseDePrueba();
    const repository = new SupabaseReferenteCatalogRepository(client, async () => ANA);
    await expect(repository.agregar('Q999')).rejects.toMatchObject({ motivo: 'no-encontrado' });
    control.tabla = () => SIN_RED;
    await expect(repository.getMisReferentes()).rejects.toMatchObject({ motivo: 'sin-conexion' });
    await expect(repository.agregar('Q1')).rejects.toMatchObject({ motivo: 'sin-conexion' });
  });

  it('una ficha dañada no rompe la lista', async () => {
    const { client, control } = supabaseDePrueba();
    control.tabla = () => ({ data: [{ ficha: { ...fila('Q1'), prendas: null } }, { ficha: null }, { ficha: fila('Q2') }], error: null, status: 200 });
    const repository = new SupabaseReferenteCatalogRepository(client, async () => ANA);
    expect(ids(await repository.getMisReferentes())).toEqual(['Q2']);
  });
});

describe('fichas', () => {
  it('la que ya se vio (o está en mis referentes) no se vuelve a pedir, hasta cerrar sesión', async () => {
    const { client, pedidos, sumados } = supabaseDePrueba();
    sumados.push({ user_id: ANA, wikidata_id: 'Q2' });
    const repository = new SupabaseReferenteCatalogRepository(client, async () => ANA);
    const [una, otra] = await Promise.all([repository.getFicha('Q1'), repository.getFicha('Q1')]);
    expect(una).toBe(otra);
    await repository.getFicha('Q1');
    await repository.getMisReferentes();
    await repository.getFicha('Q2');
    expect(pedidos).toEqual([{ accion: 'ficha', id: 'Q1' }]);
    repository.clear();
    await repository.getFicha('Q1');
    expect(pedidos).toHaveLength(2);
  });

  it('si falla, el próximo intento la vuelve a pedir', async () => {
    const { client, control, pedidos } = supabaseDePrueba();
    const repository = new SupabaseReferenteCatalogRepository(client, async () => ANA);
    const normal = control.funcion;
    control.funcion = lanzar(httpError(503, { error: 'error' }));
    await expect(repository.getFicha('Q1')).rejects.toMatchObject({ motivo: 'error' });
    control.funcion = normal;
    await expect(repository.getFicha('Q1')).resolves.toMatchObject({ id: 'Q1' });
    expect(pedidos).toHaveLength(2);
  });

  it('una respuesta incompleta es un error', async () => {
    const { client, control } = supabaseDePrueba();
    const repository = new SupabaseReferenteCatalogRepository(client, async () => ANA);
    control.funcion = () => ({ ficha: { wikidata_id: 'Q1' } });
    await expect(repository.getFicha('Q1')).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'error' });
    control.funcion = () => 'hola';
    await expect(repository.buscar('messi')).rejects.toMatchObject({ motivo: 'error' });
  });
});

describe('looks', () => {
  const SIN_COLUMNA: Respuesta = { data: null, error: { code: '42703', message: 'column referentes_catalogo.looks does not exist' }, status: 400 };
  const crear = () => {
    const prueba = supabaseDePrueba();
    return { ...prueba, repository: new SupabaseReferenteCatalogRepository(prueba.client, async () => ANA) };
  };

  it('si ya están guardados no llama a la función, tampoco si se buscaron y no hay ninguno', async () => {
    const { repository, looks, pedidos, consultas } = crear();
    looks.set('Q1', [LOOK]);
    looks.set('Q2', []);
    for (let i = 0; i < 2; i++) {
      // null = está todo. En Q2 es que de verdad no hay, y la segunda vez sale de la memoria.
      await expect(repository.getLooks('Q1')).resolves.toMatchObject({ looks: [LOOK], proximoIntento: null });
      await expect(repository.getLooks('Q2')).resolves.toMatchObject({ looks: [], proximoIntento: null });
    }
    expect(consultas).toMatchObject([
      { tabla: 'referentes_catalogo', filtros: { wikidata_id: 'Q1' } },
      { tabla: 'referentes_catalogo', filtros: { wikidata_id: 'Q2' } },
    ]);
    expect(pedidos).toEqual([]);
  });

  it('si no se buscaron se los pide a la función, y los que ya vinieron no se piden de nuevo hasta cerrar sesión', async () => {
    const { repository, control, pedidos, consultas } = crear();
    control.funcion = () => ({ looks: [LOOK], ficha: null, proximoIntento: null });
    const [unos, otros] = await Promise.all([repository.getLooks('Q1'), repository.getLooks('Q1')]);
    expect(unos).toEqual({ looks: [LOOK], ficha: null, proximoIntento: null });
    expect(otros).toBe(unos);
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [LOOK], ficha: null, proximoIntento: null });
    expect(pedidos).toEqual([{ accion: 'looks', id: 'Q1' }]);
    expect(consultas).toHaveLength(1);
    repository.clear();
    await repository.getLooks('Q1');
    expect(pedidos).toHaveLength(2);
  });

  const EN_10_MINUTOS = () => new Date(Date.now() + 10 * 60_000);
  const HACE_UN_RATO = '2026-01-01T00:00:00+00:00';

  it('si algo falló dice desde cuándo reintentar, y no se recuerda: la próxima se vuelve a preguntar', async () => {
    const { repository, control, pedidos, looks } = crear();
    const proximoIntento = EN_10_MINUTOS();
    control.funcion = () => ({ looks: [], ficha: null, proximoIntento: proximoIntento.toISOString() });
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [], ficha: null, proximoIntento });
    await repository.getLooks('Q1');
    expect(pedidos).toHaveLength(2);
    looks.set('Q1', [LOOK]);
    await expect(repository.getLooks('Q1')).resolves.toMatchObject({ looks: [LOOK], proximoIntento: null });
  });

  it('si la función dice que de verdad no hay, se recuerda; una anterior no lo dice, y se puede reintentar', async () => {
    const { repository, control, pedidos } = crear();
    control.funcion = () => ({ looks: [], ficha: null });
    await expect(repository.getLooks('Q1')).resolves.toEqual(NO_SE_PUDO);
    control.funcion = () => ({ looks: [], ficha: null, proximoIntento: 'cualquier cosa' });
    await expect(repository.getLooks('Q1')).resolves.toEqual(NO_SE_PUDO);
    control.funcion = () => ({ looks: [], ficha: null, proximoIntento: null });
    for (let i = 0; i < 2; i++) await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [], ficha: null, proximoIntento: null });
    expect(pedidos).toHaveLength(3);
  });

  describe('incompletos', () => {
    const conIncompletos = (proximo: string) => {
      const prueba = crear();
      prueba.looks.set('Q1', [LOOK]);
      prueba.proximos.set('Q1', proximo);
      return prueba;
    };

    it('hasta su fecha se ven sin llamar a la función, y se vuelven a mirar cada vez', async () => {
      const proximoIntento = EN_10_MINUTOS();
      const { repository, pedidos, consultas, looks, proximos } = conIncompletos(proximoIntento.toISOString());
      await expect(repository.getLooks('Q1')).resolves.toMatchObject({ looks: [LOOK], proximoIntento });
      expect(pedidos).toEqual([]);
      const completos = [LOOK, { ...LOOK, url: 'https://i.pinimg.com/originals/b.jpg' }];
      looks.set('Q1', completos);
      proximos.delete('Q1'); // los completó otra persona
      await expect(repository.getLooks('Q1')).resolves.toMatchObject({ looks: completos, proximoIntento: null });
      expect(consultas).toHaveLength(2);
    });

    it('pasada la fecha se ven enseguida y se completan aparte, de a un pedido; lo nuevo se ve la próxima vez', async () => {
      const { repository, control, pedidos, looks, proximos } = conIncompletos(HACE_UN_RATO);
      let terminar: () => void = () => undefined;
      control.funcion = () => new Promise((resolve) => (terminar = () => resolve({ looks: [], ficha: null, proximoIntento: null })));
      for (let i = 0; i < 2; i++) {
        await expect(repository.getLooks('Q1')).resolves.toMatchObject({ looks: [LOOK], proximoIntento: new Date(HACE_UN_RATO) });
      }
      expect(pedidos).toEqual([{ accion: 'looks', id: 'Q1' }]);
      looks.set('Q1', [LOOK, { ...LOOK, url: 'https://i.pinimg.com/originals/b.jpg' }]);
      proximos.delete('Q1');
      terminar();
      const completos = await repository.getLooks('Q1');
      expect(completos.looks).toHaveLength(2);
      expect(pedidos).toHaveLength(1);
    });

    it('si no se pueden completar no se nota, y la próxima se prueba de nuevo', async () => {
      const { repository, control, pedidos } = conIncompletos(HACE_UN_RATO);
      for (const error of [httpError(503, { error: 'error' }), new FunctionsFetchError(new TypeError('Failed to fetch'))]) {
        control.funcion = lanzar(error);
        await expect(repository.getLooks('Q1')).resolves.toMatchObject({ looks: [LOOK] });
        await new Promise((resolve) => setImmediate(resolve));
      }
      expect(pedidos).toHaveLength(2);
    });
  });

  it('la ficha viene solo si cambió desde la última que se devolvió, y desde ahí esa es la última', async () => {
    const { repository, control, catalogo, sumados } = crear();
    const rehecha = { ...fila('Q1'), estilo: 'Vanguardia' };
    sumados.push({ user_id: ANA, wikidata_id: 'Q1' });
    await expect(repository.getMisReferentes()).resolves.toMatchObject([{ estilo: 'Minimal' }]);
    control.funcion = () => ({ looks: [], ficha: fila('Q1') });
    await expect(repository.getLooks('Q1')).resolves.toEqual(NO_SE_PUDO); // sin ficha: es la misma

    control.funcion = () => ({ looks: [LOOK], ficha: rehecha });
    await expect(repository.getLooks('Q1')).resolves.toMatchObject({ ficha: { id: 'Q1', estilo: 'Vanguardia' } });
    await expect(repository.getFicha('Q1')).resolves.toMatchObject({ estilo: 'Vanguardia' });
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [LOOK], ficha: null, proximoIntento: null });

    // Otra persona la rehízo mientras tanto: ya está todo en la tabla.
    const { repository: otro, control: otroControl, looks } = crear();
    otroControl.funcion = () => ({ ficha: fila('Q1') });
    await otro.getFicha('Q1');
    otroControl.tabla = (consulta) => (pideLooks(consulta) ? { data: { ...rehecha, looks_web: [LOOK] }, error: null, status: 200 } : null);
    await expect(otro.getLooks('Q1')).resolves.toMatchObject({ looks: [LOOK], ficha: { estilo: 'Vanguardia' } });
    expect(looks.size).toBe(0);
    expect(catalogo[0].estilo).toBe('Minimal');
  });

  it('si la ficha todavía está en camino la espera: sus looks se guardan con ella', async () => {
    const { repository, control, looks, pedidos } = crear();
    let terminar: () => void = () => undefined;
    control.funcion = () => new Promise((resolve) => (terminar = () => resolve({ ficha: fila('Q1') })));
    const ficha = repository.getFicha('Q1');
    const lectura = repository.getLooks('Q1');
    await new Promise((resolve) => setImmediate(resolve));
    looks.set('Q1', [LOOK]);
    terminar();
    await ficha;
    await expect(lectura).resolves.toEqual({ looks: [LOOK], ficha: null, proximoIntento: null });
    expect(pedidos).toEqual([{ accion: 'ficha', id: 'Q1' }]);
  });

  it('quien no tiene ficha no tiene looks, y no se le piden a la función', async () => {
    const { repository, pedidos } = crear();
    await expect(repository.getLooks('Q999')).resolves.toEqual(NO_SE_PUDO);
    expect(pedidos).toEqual([]);
  });

  it('los de Commons que mande una función vieja se descartan', async () => {
    const { repository, control } = crear();
    control.funcion = () => ({ looks: [LOOK_DE_COMMONS] });
    await expect(repository.getLooks('Q1')).resolves.toEqual(NO_SE_PUDO);
  });

  it.each(['42703', '42P01', '42501', 'PGRST205'])('sin el SQL nuevo (%s) no hay fotos ni se llama a la función', async (code) => {
    const { repository, control, pedidos } = crear();
    control.tabla = (consulta) => (pideLooks(consulta) ? { ...SIN_COLUMNA, error: { code, message: 'no existe' } } : null);
    await expect(repository.getLooks('Q1')).resolves.toEqual(NO_SE_PUDO);
    await repository.getLooks('Q1');
    expect(pedidos).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('20261228020000_referentes_looks_web.sql');
    await expect(repository.getFicha('Q1')).resolves.toMatchObject({ id: 'Q1' });
  });

  it.each<[string, unknown]>([
    ['es la versión anterior', httpError(400, { error: 'pedido_invalido' })],
    ['no está publicada', httpError(404, { code: 'NOT_FOUND' })],
    ['no está publicada (en la web)', new FunctionsFetchError(new TypeError('Failed to fetch'))],
    ['le falta el SQL o la clave', httpError(503, { error: 'no_disponible' })],
  ])('si la función %s, no hay fotos y no es un error, pero tampoco se dice que no haya', async (_, error) => {
    const { repository, control } = crear();
    control.funcion = lanzar(error);
    await expect(repository.getLooks('Q1')).resolves.toEqual(NO_SE_PUDO);
  });

  it('cualquier otra falla se avisa con ReferentesError y se puede reintentar', async () => {
    const { repository, control } = crear();
    control.funcion = lanzar(httpError(503, { error: 'error' }));
    await expect(repository.getLooks('Q1')).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'error' });
    control.tabla = () => SIN_RED;
    await expect(repository.getLooks('Q1')).rejects.toMatchObject({ motivo: 'sin-conexion' });
    control.tabla = null;
    control.funcion = () => ({ looks: [LOOK] });
    await expect(repository.getLooks('Q1')).resolves.toMatchObject({ looks: [LOOK] });
  });

  it('que fallen no cambia lo que se entiende de "ficha" y "buscar"', async () => {
    const { repository, control } = crear();
    control.funcion = lanzar(httpError(400, { error: 'pedido_invalido' }));
    await repository.getLooks('Q1');
    await expect(repository.getFicha('Q1')).rejects.toMatchObject({ motivo: 'error' });
    const { repository: otro, control: otroControl } = crear();
    otroControl.funcion = lanzar(httpError(503, { error: 'error' }));
    await expect(otro.getLooks('Q1')).rejects.toMatchObject({ motivo: 'error' });
    otroControl.funcion = lanzar(new FunctionsFetchError(new TypeError('Failed to fetch')));
    await expect(otro.buscar('messi')).rejects.toMatchObject({ motivo: 'no-disponible' }); // igual que sin pedir looks
  });

  it('los que llegan después de cerrar sesión no quedan en memoria', async () => {
    const { repository, control, consultas } = crear();
    control.funcion = () => ({ looks: [LOOK] });
    const lectura = repository.getLooks('Q1');
    repository.clear();
    await lectura;
    await repository.getLooks('Q1');
    expect(consultas).toHaveLength(2);
  });
});

describe('ocultar un look', () => {
  const OTRO: LookReferente = { ...LOOK, url: 'https://i.pinimg.com/originals/b.jpg' };

  /** Los casos de uso con una cuenta que se puede cambiar, como en la app. */
  function conCuentas() {
    const prueba = supabaseDePrueba();
    prueba.looks.set('Q1', [LOOK, OTRO]);
    prueba.looks.set('Q2', [LOOK]);
    const sesion = { cuenta: ANA };
    const repository = new SupabaseReferenteCatalogRepository(prueba.client, async () => sesion.cuenta);
    const entrar = (cuenta: string) => {
      repository.clear();
      sesion.cuenta = cuenta;
    };
    const ver = async (id: string) => (await new GetLooksReferente(repository).execute(id)).looks;
    const ocultar = (id: string, look: LookReferente) => new OcultarLook(repository).execute(id, look);
    return { ...prueba, repository, sesion, entrar, ver, ocultar };
  }

  it('ocultar una foto no cambia lo que ve otra cuenta', async () => {
    const { entrar, ver, ocultar, looks, consultas } = conCuentas();
    await ocultar('Q1', LOOK);
    expect(await ver('Q1')).toEqual([OTRO]);
    expect(await ver('Q2')).toEqual([LOOK]); // y solo se oculta en esa ficha
    entrar(BETO);
    expect(await ver('Q1')).toEqual([LOOK, OTRO]);
    entrar(ANA);
    expect(await ver('Q1')).toEqual([OTRO]); // la recuerda
    expect(looks.get('Q1')).toEqual([LOOK, OTRO]); // el catálogo compartido no cambió
    const lecturas = consultas.filter(({ tabla, accion }) => tabla === 'user_referente_fotos_ocultas' && accion === 'select');
    expect(new Set(lecturas.map(({ filtros }) => filtros.user_id))).toEqual(new Set([ANA, BETO])); // siempre filtra por la cuenta
  });

  it('ocultar dos veces la misma no falla', async () => {
    const { ocultar, ocultas, consultas } = conCuentas();
    await ocultar('Q1', LOOK);
    await expect(ocultar('Q1', LOOK)).resolves.toBeUndefined();
    expect(ocultas).toEqual([{ user_id: ANA, referente_id: 'Q1', foto_url: LOOK.url }]);
    expect(consultas[0].opciones).toEqual({ onConflict: 'user_id,referente_id,foto_url', ignoreDuplicates: true });
  });

  it('si la cuenta cambia mientras se leen, las de una no aparecen en la otra', async () => {
    const { repository, ocultar, entrar, sesion } = conCuentas();
    await ocultar('Q1', LOOK);
    const lectura = repository.getLooksOcultos('Q1');
    entrar(BETO);
    await expect(lectura).resolves.toEqual(new Set());
    sesion.cuenta = ANA;
    const otra = repository.getLooksOcultos('Q1');
    await Promise.resolve();
    sesion.cuenta = BETO; // cambió la sesión y el aviso todavía no llegó
    await expect(otra).resolves.toEqual(new Set());
  });

  it('sin la tabla no hay ninguna oculta, y ocultar avisa que no se puede', async () => {
    const { repository, control, ver, ocultar } = conCuentas();
    control.tabla = ({ tabla }) => (tabla === 'user_referente_fotos_ocultas' ? SIN_TABLA : null);
    await expect(repository.getLooksOcultos('Q1')).resolves.toEqual(new Set());
    expect(await ver('Q1')).toEqual([LOOK, OTRO]);
    await expect(ocultar('Q1', LOOK)).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'no-disponible' });
  });

  it('si no se pueden leer, falla: es mejor que volver a mostrar lo que alguien ocultó', async () => {
    const { control, ver, ocultar } = conCuentas();
    control.tabla = ({ tabla }) => (tabla === 'user_referente_fotos_ocultas' ? SIN_RED : null);
    await expect(ver('Q1')).rejects.toMatchObject({ motivo: 'sin-conexion' });
    await expect(ocultar('Q1', LOOK)).rejects.toMatchObject({ motivo: 'sin-conexion' });
  });
});

const MESSI = { id: 'Q615', nombre: 'Lionel Messi', ocupacion: 'futbolista', fotoUrl: null };
const RAUW = { id: 'Q61586861', nombre: 'Rauw Alejandro', ocupacion: 'cantante', fotoUrl: 'https://thumb.wikimedia.org/a.jpg' };
const sinRespuesta = () => new FunctionsFetchError(new TypeError('Failed to fetch'));

describe('buscar', () => {
  const crear = () => {
    const prueba = supabaseDePrueba();
    return { ...prueba, repository: new SupabaseReferenteCatalogRepository(prueba.client, async () => ANA) };
  };

  it('devuelve los resultados, cuáles son exactos y si son parecidas; una función anterior no lo dice', async () => {
    const { repository, control } = crear();
    control.funcion = () => ({ resultados: [RAUW, { id: 'x' }], exactos: [RAUW.id, 7, null], parecidas: true });
    await expect(repository.buscar('rauw')).resolves.toEqual({ resultados: [RAUW], exactos: [RAUW.id], parecidas: true });
    control.funcion = () => ({ resultados: [RAUW] });
    await expect(repository.buscar('rauw')).resolves.toEqual({ resultados: [RAUW], exactos: [], parecidas: false });
  });

  it('manda quién busca y un turno que sube, para que la función corte la búsqueda anterior', async () => {
    const { repository, client, pedidos } = crear();
    await repository.buscar('rau');
    await repository.buscar('rauw');
    await new SupabaseReferenteCatalogRepository(client, async () => ANA).buscar('otro teléfono');
    const [una, dos, otra] = pedidos as Extract<PedidoReferentes, { accion: 'buscar' }>[];
    expect([una, dos, otra]).toMatchObject([{ texto: 'rau', turno: 1 }, { texto: 'rauw', turno: 2 }, { turno: 1 }]);
    expect(una.sesion).toMatch(/^[\w-]{8,40}$/);
    expect(dos.sesion).toBe(una.sesion);
    expect(otra.sesion).not.toBe(una.sesion);
  });

  it('si se cancela, corta el pedido y falla sin mirar si hay internet ni sacar conclusiones de la función', async () => {
    const { repository, control, senales, consultas } = crear();
    const corte = new AbortController();
    control.funcion = () => {
      corte.abort();
      throw sinRespuesta();
    };
    await expect(repository.buscar('rauw', corte.signal)).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'error' });
    expect(senales).toEqual([corte.signal]);
    expect(consultas).toEqual([]);
    control.funcion = lanzar(httpError(499, { error: 'error' })); // la función la cortó y la app ya no esperaba
    const otro = new AbortController();
    const busqueda = repository.buscar('rauw', otro.signal);
    otro.abort();
    await expect(busqueda).rejects.toMatchObject({ motivo: 'error' });
    control.funcion = lanzar(sinRespuesta());
    await expect(repository.buscar('rauw')).rejects.toMatchObject({ motivo: 'no-disponible' }); // sigue sin saber si existe
  });

  it('con la señal ya cortada ni la llama', async () => {
    const { repository, pedidos } = crear();
    await expect(repository.buscar('rauw', AbortSignal.abort())).rejects.toMatchObject({ name: 'ReferentesError' });
    expect(pedidos).toEqual([]);
  });
});

describe('cuando la función no contesta bien', () => {
  const buscarCon = (error: unknown, tabla?: Respuesta) => {
    const prueba = supabaseDePrueba();
    prueba.control.funcion = lanzar(error);
    if (tabla) prueba.control.tabla = () => tabla;
    return { ...prueba, repository: new SupabaseReferenteCatalogRepository(prueba.client, async () => ANA) };
  };

  it.each([
    [429, 'limite_diario', 'limite-diario'],
    [422, 'sin_informacion', 'sin-informacion'],
    [422, 'no_encontrado', 'no-encontrado'],
    [503, 'no_disponible', 'no-disponible'],
    [401, 'no_autorizado', 'error'],
    [502, 'error', 'error'],
  ])('%i %s → %s', async (status, codigo, motivo) => {
    const { repository, consultas } = buscarCon(httpError(status, { error: codigo }));
    await expect(repository.buscar('messi')).rejects.toMatchObject({ motivo });
    expect(consultas).toHaveLength(0);
  });

  it('un 404 de Supabase es que la función no está publicada; otro error sin nuestro formato, no', async () => {
    await expect(buscarCon(httpError(404, { code: 'NOT_FOUND' })).repository.buscar('messi')).rejects.toMatchObject({ motivo: 'no-disponible' });
    await expect(buscarCon(httpError(500, undefined)).repository.buscar('messi')).rejects.toMatchObject({ motivo: 'error' });
    await expect(buscarCon(httpError(401, { message: 'Invalid JWT' })).repository.buscar('messi')).rejects.toMatchObject({ motivo: 'error' });
  });

  it('en la web, sin función publicada falla la red pero hay internet: "no disponible", aunque falten las tablas', async () => {
    const corsBloqueado = new FunctionsFetchError(new TypeError('Failed to fetch'));
    await expect(buscarCon(corsBloqueado).repository.buscar('messi')).rejects.toMatchObject({ motivo: 'no-disponible' });
    await expect(buscarCon(corsBloqueado, SIN_TABLA).repository.buscar('messi')).rejects.toMatchObject({ motivo: 'no-disponible' });
  });

  it('sin internet: "sin conexión"', async () => {
    const { repository } = buscarCon(new FunctionsFetchError(new TypeError('Network request failed')), SIN_RED);
    await expect(repository.buscar('messi')).rejects.toMatchObject({ motivo: 'sin-conexion' });
  });

  it('si la función ya contestó antes, o el pedido se cortó después de un rato, es un error para reintentar', async () => {
    const { repository, control } = buscarCon(new FunctionsFetchError(new TypeError('Failed to fetch')));
    const reloj = jest.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(25_000);
    await expect(repository.buscar('messi')).rejects.toMatchObject({ motivo: 'error' });
    reloj.mockRestore();

    const cortada = control.funcion;
    control.funcion = () => ({ resultados: [MESSI, { id: 'x' }] });
    await expect(repository.buscar('messi')).resolves.toMatchObject({ resultados: [MESSI] });
    control.funcion = cortada;
    await expect(repository.buscar('messi')).rejects.toMatchObject({ motivo: 'error' });
  });
});
