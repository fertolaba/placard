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
  const consultas: Consulta[] = [];
  const pedidos: PedidoReferentes[] = [];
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
      return { data: suya ? { ...suya, looks_web: looks.get(id) ?? null } : null, error: null, status: 200 };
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
      async invoke(_nombre: string, { body }: { body: PedidoReferentes }) {
        pedidos.push(body);
        try {
          return { data: await control.funcion(body), error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
    },
  };
  return { client: client as unknown as SupabaseClient, catalogo, consultas, pedidos, control, sumados, ocultas, looks };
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
    await expect(repository.getLooks('Q1')).resolves.toMatchObject({ looks: [LOOK] });
    await expect(repository.getLooks('Q2')).resolves.toMatchObject({ looks: [] });
    await repository.getLooks('Q1');
    await repository.getLooks('Q2');
    expect(consultas).toMatchObject([
      { tabla: 'referentes_catalogo', filtros: { wikidata_id: 'Q1' } },
      { tabla: 'referentes_catalogo', filtros: { wikidata_id: 'Q2' } },
    ]);
    expect(pedidos).toEqual([]);
  });

  it('si no se buscaron se los pide a la función, y los que ya vinieron no se piden de nuevo hasta cerrar sesión', async () => {
    const { repository, control, pedidos, consultas } = crear();
    control.funcion = () => ({ looks: [LOOK], ficha: null });
    const [unos, otros] = await Promise.all([repository.getLooks('Q1'), repository.getLooks('Q1')]);
    expect(unos).toEqual({ looks: [LOOK], ficha: null });
    expect(otros).toBe(unos);
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [LOOK], ficha: null });
    expect(pedidos).toEqual([{ accion: 'looks', id: 'Q1' }]);
    expect(consultas).toHaveLength(1);
    repository.clear();
    await repository.getLooks('Q1');
    expect(pedidos).toHaveLength(2);
  });

  it('una lista vacía de la función no se recuerda: puede ser que hoy no pudo', async () => {
    const { repository, control, looks } = crear();
    control.funcion = () => ({ looks: [], ficha: null });
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [], ficha: null });
    looks.set('Q1', [LOOK]);
    await expect(repository.getLooks('Q1')).resolves.toMatchObject({ looks: [LOOK] });
  });

  it('la ficha viene solo si cambió desde la última que se devolvió, y desde ahí esa es la última', async () => {
    const { repository, control, catalogo, sumados } = crear();
    const rehecha = { ...fila('Q1'), estilo: 'Vanguardia' };
    sumados.push({ user_id: ANA, wikidata_id: 'Q1' });
    await expect(repository.getMisReferentes()).resolves.toMatchObject([{ estilo: 'Minimal' }]);
    control.funcion = () => ({ looks: [], ficha: fila('Q1') });
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [], ficha: null }); // es la misma

    control.funcion = () => ({ looks: [LOOK], ficha: rehecha });
    await expect(repository.getLooks('Q1')).resolves.toMatchObject({ ficha: { id: 'Q1', estilo: 'Vanguardia' } });
    await expect(repository.getFicha('Q1')).resolves.toMatchObject({ estilo: 'Vanguardia' });
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [LOOK], ficha: null });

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
    await expect(lectura).resolves.toEqual({ looks: [LOOK], ficha: null });
    expect(pedidos).toEqual([{ accion: 'ficha', id: 'Q1' }]);
  });

  it('quien no tiene ficha no tiene looks, y no se le piden a la función', async () => {
    const { repository, pedidos } = crear();
    await expect(repository.getLooks('Q999')).resolves.toEqual({ looks: [], ficha: null });
    expect(pedidos).toEqual([]);
  });

  it('los de Commons que mande una función vieja se descartan', async () => {
    const { repository, control } = crear();
    control.funcion = () => ({ looks: [LOOK_DE_COMMONS] });
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [], ficha: null });
  });

  it.each(['42703', '42P01', '42501', 'PGRST205'])('sin el SQL nuevo (%s) no hay fotos ni se llama a la función', async (code) => {
    const { repository, control, pedidos } = crear();
    control.tabla = (consulta) => (pideLooks(consulta) ? { ...SIN_COLUMNA, error: { code, message: 'no existe' } } : null);
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [], ficha: null });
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
  ])('si la función %s, no hay fotos y no es un error', async (_, error) => {
    const { repository, control } = crear();
    control.funcion = lanzar(error);
    await expect(repository.getLooks('Q1')).resolves.toEqual({ looks: [], ficha: null });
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
    control.funcion = () => ({ resultados: [{ id: 'Q615', nombre: 'Lionel Messi', ocupacion: 'futbolista', fotoUrl: null }, { id: 'x' }] });
    await expect(repository.buscar('messi')).resolves.toEqual([{ id: 'Q615', nombre: 'Lionel Messi', ocupacion: 'futbolista', fotoUrl: null }]);
    control.funcion = cortada;
    await expect(repository.buscar('messi')).rejects.toMatchObject({ motivo: 'error' });
  });
});
