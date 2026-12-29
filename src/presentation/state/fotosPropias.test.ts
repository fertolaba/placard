import type { FotoPropia } from '../../domain/entities/Referente';

// La base en memoria detrás del contenedor: cada cuenta solo lee y escribe lo suyo. null = falta correr el SQL.
let mockCuenta: string | null = 'ana';
let mockBase: Record<string, FotoPropia[]> | null = {};
let mockFallan: Record<string, Error> = {}; // por uri al subir, por id al borrar
let mockFallaAlLeer: Error | null = null;
let mockEspera: Promise<void> | null = null; // demora las respuestas hasta que el test la suelta
let mockSubidas = 0;
const mockDeLaCuenta = (referenteId: string) =>
  mockBase === null ? null : (mockBase[mockCuenta ?? ''] ?? []).filter((foto) => foto.referenteId === referenteId);

jest.mock('../../core/di/container', () => ({
  container: {
    getSession: { execute: jest.fn(async () => (mockCuenta === null ? null : { id: mockCuenta })) },
    getFotosPropias: {
      execute: jest.fn(async (referenteId: string) => {
        const fotos = mockDeLaCuenta(referenteId); // lo que había al pedirlas, aunque la respuesta tarde
        const falla = mockFallaAlLeer;
        await mockEspera;
        if (falla) throw falla;
        return fotos;
      }),
    },
    agregarFotoPropia: {
      execute: jest.fn(async (referenteId: string, uri: string) => {
        const cuenta = mockCuenta ?? '';
        await mockEspera;
        if (mockFallan[uri]) throw mockFallan[uri];
        const foto = { id: `f${(mockSubidas += 1)}`, referenteId, uri: `https://firmada/${uri}` };
        if (mockBase) mockBase[cuenta] = [foto, ...(mockBase[cuenta] ?? [])];
        return foto;
      }),
    },
    quitarFotoPropia: {
      execute: jest.fn(async ({ id }: FotoPropia) => {
        const cuenta = mockCuenta ?? '';
        await mockEspera;
        if (mockFallan[id]) throw mockFallan[id];
        if (mockBase) mockBase[cuenta] = (mockBase[cuenta] ?? []).filter((foto) => foto.id !== id);
      }),
    },
  },
}));

type Store = typeof import('./fotosPropias');
let store: Store;
let container: (typeof import('../../core/di/container'))['container'];
let ReferentesError: (typeof import('../../domain/repositories/ReferenteCatalogRepository'))['ReferentesError'];

const ROCKY = 'asap-rocky';
const ANUEL = 'Q28114571';
const guardada = (id: string, referenteId = ROCKY): FotoPropia => ({ id, referenteId, uri: `https://firmada/${id}` });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const abrir = (cuenta: string, referenteId = ROCKY) => store.subscribeFotosPropias(cuenta, referenteId, () => undefined);
const fase = (cuenta: string, referenteId = ROCKY) => store.fotosPropiasSnapshot(cuenta, referenteId).fase;
const uris = (cuenta: string, referenteId = ROCKY) => store.fotosPropiasSnapshot(cuenta, referenteId).fotos.map(({ uri }) => uri);

/** Deja las respuestas en el aire hasta llamar a la función que devuelve. */
function demorar(): () => Promise<unknown> {
  let soltar: () => void = () => undefined;
  mockEspera = new Promise((resolve) => (soltar = resolve));
  return () => {
    mockEspera = null;
    soltar();
    return flush();
  };
}

beforeEach(() => {
  mockCuenta = 'ana';
  mockBase = {};
  mockFallan = {};
  mockFallaAlLeer = null;
  mockEspera = null;
  mockSubidas = 0;
  jest.resetModules(); // cada test arranca con la app recién abierta
  /* eslint-disable @typescript-eslint/no-require-imports */
  store = require('./fotosPropias') as Store;
  ({ container } = require('../../core/di/container') as typeof import('../../core/di/container'));
  ({ ReferentesError } = require('../../domain/repositories/ReferenteCatalogRepository') as typeof import('../../domain/repositories/ReferenteCatalogRepository'));
  /* eslint-enable @typescript-eslint/no-require-imports */
  jest.clearAllMocks();
});

describe('fotos propias en la ficha de un referente', () => {
  it('las nuevas se ven enseguida, primero, y quedan guardadas en el mismo orden', async () => {
    mockBase = { ana: [guardada('vieja')] };
    abrir('ana');
    await flush();
    const subida = store.agregarFotosPropias('ana', ROCKY, ['a.jpg', 'b.jpg']);
    expect(uris('ana')).toEqual(['a.jpg', 'b.jpg', 'https://firmada/vieja']);
    expect(store.fotosPropiasSnapshot('ana', ROCKY).fotos.map(({ foto }) => foto === null)).toEqual([true, true, false]);

    expect(await subida).toEqual({ fallaron: 0, motivo: null });
    expect(uris('ana')).toEqual(['a.jpg', 'b.jpg', 'https://firmada/vieja']); // la misma imagen: no parpadea
    expect(store.fotosPropiasSnapshot('ana', ROCKY).fotos.every(({ foto }) => foto !== null)).toBe(true);
    expect(mockBase.ana.map(({ uri }) => uri)).toEqual(['https://firmada/a.jpg', 'https://firmada/b.jpg', 'https://firmada/vieja']);
  });

  it('una que falla no arrastra a las demás, y dice cuántas y por qué', async () => {
    abrir('ana');
    await flush();
    mockFallan = { 'b.jpg': new ReferentesError('sin-conexion') };
    expect(await store.agregarFotosPropias('ana', ROCKY, ['a.jpg', 'b.jpg', 'c.jpg'])).toEqual({ fallaron: 1, motivo: 'sin-conexion' });
    expect(uris('ana')).toEqual(['a.jpg', 'c.jpg']);
    expect(mockBase?.ana).toHaveLength(2);
  });

  it('borrar la saca al instante; si falla, vuelve a su lugar', async () => {
    mockBase = { ana: [guardada('1'), guardada('2'), guardada('3')] };
    abrir('ana');
    await flush();
    mockFallan = { 2: new Error('se cortó') };
    const intento = store.quitarFotoPropia('ana', ROCKY, '2');
    expect(uris('ana')).toEqual(['https://firmada/1', 'https://firmada/3']);
    expect(await intento).toBe('error');
    expect(uris('ana')).toEqual(['https://firmada/1', 'https://firmada/2', 'https://firmada/3']);

    mockFallan = {};
    expect(await store.quitarFotoPropia('ana', ROCKY, '2')).toBeNull();
    expect(uris('ana')).toEqual(['https://firmada/1', 'https://firmada/3']);
    expect(mockBase.ana.map(({ id }) => id)).toEqual(['1', '3']);
  });

  it('mientras se sube no se puede borrar', async () => {
    abrir('ana');
    await flush();
    const seguir = demorar();
    const subida = store.agregarFotosPropias('ana', ROCKY, ['a.jpg']);
    const [{ clave }] = store.fotosPropiasSnapshot('ana', ROCKY).fotos;
    expect(await store.quitarFotoPropia('ana', ROCKY, clave)).toBeNull();
    expect(container.quitarFotoPropia.execute).not.toHaveBeenCalled();
    await seguir();
    await subida;
    expect(await store.quitarFotoPropia('ana', ROCKY, clave)).toBeNull(); // ya subida, sí
    expect(mockBase?.ana).toEqual([]);
  });

  it('otra cuenta no las ve, ni siquiera con la ficha abierta', async () => {
    mockBase = { ana: [guardada('de-ana')] };
    const cerrar = abrir('ana');
    await flush();
    mockCuenta = 'beto';
    expect(store.fotosPropiasSnapshot('beto', ROCKY)).toEqual({ fase: 'cargando', fotos: [] }); // antes de pedir nada
    abrir('beto');
    cerrar();
    await flush();
    expect(uris('beto')).toEqual([]);
    expect(uris('ana')).toEqual([]);
  });

  it('una respuesta que llega tarde no aparece en otra cuenta ni en otro referente', async () => {
    mockBase = { ana: [guardada('de-rocky'), guardada('de-anuel', ANUEL)], beto: [] };
    const seguir = demorar();
    const cerrarRocky = abrir('ana', ROCKY);
    cerrarRocky(); // salió antes de que llegaran
    abrir('ana', ANUEL);
    mockCuenta = 'beto';
    abrir('beto', ROCKY);
    await seguir();
    expect(uris('ana', ANUEL)).toEqual(['https://firmada/de-anuel']);
    expect(uris('ana', ROCKY)).toEqual([]);
    expect(uris('beto', ROCKY)).toEqual([]);
  });

  it('lo que quedó en espera no se sube a la cuenta que entró después', async () => {
    const cerrar = abrir('ana');
    await flush();
    const seguir = demorar();
    const subida = store.agregarFotosPropias('ana', ROCKY, ['a.jpg', 'b.jpg']);
    await flush();
    cerrar();
    mockCuenta = 'beto';
    abrir('beto');
    await seguir();
    expect(await subida).toEqual({ fallaron: 1, motivo: 'error' });
    expect(mockBase?.beto).toBeUndefined();
    expect(uris('beto')).toEqual([]);
  });

  it('si se cierra la ficha se siguen subiendo, y al volver a entrar están', async () => {
    const cerrar = abrir('ana');
    await flush();
    const seguir = demorar();
    const subida = store.agregarFotosPropias('ana', ROCKY, ['a.jpg', 'b.jpg']);
    cerrar();
    const cerrarDeNuevo = abrir('ana');
    expect(uris('ana')).toEqual(['a.jpg', 'b.jpg']);
    cerrarDeNuevo();
    await seguir();
    await subida;
    expect(mockBase?.ana).toHaveLength(2);

    abrir('ana');
    await flush();
    expect(uris('ana')).toEqual(['https://firmada/a.jpg', 'https://firmada/b.jpg']);
  });

  it('sin el SQL no están disponibles, y la próxima ficha ya lo sabe', async () => {
    mockBase = null;
    abrir('ana');
    expect(fase('ana')).toBe('cargando');
    await flush();
    expect(fase('ana')).toBe('no-disponible');
    expect(await store.agregarFotosPropias('ana', ROCKY, ['a.jpg'])).toEqual({ fallaron: 1, motivo: 'no-disponible' });
    expect(container.agregarFotoPropia.execute).not.toHaveBeenCalled();
    expect(fase('ana', ANUEL)).toBe('no-disponible');

    mockBase = {}; // se corrió el SQL con la app abierta
    abrir('ana', ANUEL);
    await flush();
    expect(fase('ana', ANUEL)).toBe('lista');
  });

  it('si no se pueden leer, se puede reintentar', async () => {
    mockBase = { ana: [guardada('1')] };
    mockFallaAlLeer = new ReferentesError('sin-conexion');
    abrir('ana');
    await flush();
    expect(fase('ana')).toBe('falla');

    mockFallaAlLeer = null;
    store.reintentarFotosPropias('ana', ROCKY);
    expect(fase('ana')).toBe('cargando');
    await flush();
    expect(uris('ana')).toEqual(['https://firmada/1']);
  });
});
