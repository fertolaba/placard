import type { LookReferente, Referente } from '../../domain/entities/Referente';
import type { VersionReferente } from '../../domain/entities/VersionReferente';
import type { LooksDeReferente } from '../../domain/repositories/ReferenteCatalogRepository';

// La base en memoria detrás del contenedor: las fotos son las mismas para todos y cada cuenta oculta las suyas.
let mockCuenta = 'ana';
let mockCatalogo: LooksDeReferente = { looks: [], ficha: null, proximoIntento: null };
let mockOcultos: Record<string, string[]> = {};
let mockFallaAlLeer: Error | null = null;
let mockFallaAlOcultar: Error | null = null;
let mockEspera: Promise<void> | null = null; // demora las respuestas hasta que el test la suelta

jest.mock('../../core/di/container', () => ({
  container: {
    getMisReferentes: { execute: jest.fn(async () => mockMios) },
    getLooksReferente: {
      execute: jest.fn(async () => {
        const ocultos = mockOcultos[mockCuenta] ?? [];
        const { looks, ficha, proximoIntento } = mockCatalogo;
        const falla = mockFallaAlLeer;
        await mockEspera;
        if (falla) throw falla;
        return { looks: looks.filter(({ url }) => !ocultos.includes(url)), ficha, proximoIntento, ocultos: new Set(ocultos) };
      }),
    },
    ocultarLook: {
      execute: jest.fn(async (_id: string, { url }: LookReferente) => {
        const cuenta = mockCuenta;
        await mockEspera;
        if (mockFallaAlOcultar) throw mockFallaAlOcultar;
        mockOcultos[cuenta] = [...(mockOcultos[cuenta] ?? []), url];
      }),
    },
  },
}));

type Store = typeof import('./looksReferente');
let store: Store;
let mios: typeof import('./misReferentes');
let ReferentesError: (typeof import('../../domain/repositories/ReferenteCatalogRepository'))['ReferentesError'];

const KANYE = 'Q15935';
const referente = (resumen: string): Referente => ({
  id: KANYE,
  nombre: 'Kanye West',
  iniciales: 'KW',
  colorAvatar: '#26262B',
  colorTarjeta: '#26262B',
  estilo: 'Streetwear',
  etiquetas: [],
  resumen,
  claves: [],
  paleta: ['#26262B'],
  prendasClave: [],
  destacado: false,
});
let mockMios: Referente[] = [];
const look = (numero: number): LookReferente => ({ url: `f${numero}`, miniatura: `m${numero}`, paginaUrl: `p${numero}`, sitio: 'Pinterest' });
const DOCE = Array.from({ length: 12 }, (_, index) => look(index + 1));
const EN_DIEZ_MINUTOS = new Date(Date.now() + 10 * 60_000);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const abrir = (cuenta: string) => store.subscribeLooks(cuenta, KANYE, () => undefined);
const urls = (cuenta: string) => store.looksSnapshot(cuenta, KANYE, null).lugares.map((lugar) => lugar.look.url);
const caer = (cuenta: string, url: string) => {
  store.lookCaido(cuenta, KANYE, url, 'original');
  store.lookCaido(cuenta, KANYE, url, 'miniatura');
};

/** Cuántas veces se le preguntó al servidor. */
const pedidos = () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { container } = require('../../core/di/container') as typeof import('../../core/di/container');
  return (container.getLooksReferente.execute as jest.Mock).mock.calls.length;
};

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
  mockCatalogo = { looks: DOCE, ficha: null, proximoIntento: null };
  mockOcultos = {};
  mockMios = [];
  mockFallaAlLeer = null;
  mockFallaAlOcultar = null;
  mockEspera = null;
  jest.resetModules(); // cada test arranca con la app recién abierta
  /* eslint-disable @typescript-eslint/no-require-imports */
  store = require('./looksReferente') as Store;
  mios = require('./misReferentes') as typeof import('./misReferentes');
  ({ ReferentesError } = require('../../domain/repositories/ReferenteCatalogRepository') as typeof import('../../domain/repositories/ReferenteCatalogRepository'));
  /* eslint-enable @typescript-eslint/no-require-imports */
});

describe('looks de la web en una ficha', () => {
  it('mientras se buscan, carga; después se ven 6', async () => {
    abrir('ana');
    expect(store.looksSnapshot('ana', KANYE, null)).toMatchObject({ cargando: true, lugares: [] });
    await flush();
    expect(store.looksSnapshot('ana', KANYE, null).cargando).toBe(false);
    expect(urls('ana')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
  });

  it('si de verdad no hay, no es una falla', async () => {
    mockCatalogo = { looks: [], ficha: null, proximoIntento: null };
    abrir('ana');
    await flush();
    expect(store.looksSnapshot('ana', KANYE, null)).toMatchObject({ cargando: false, lugares: [], todasCaidas: false, falla: null });
  });

  it('si no se pudieron traer es una falla, tanto si la lectura falla como si llega vacía con otro intento', async () => {
    mockFallaAlLeer = new ReferentesError('sin-conexion');
    const cerrar = abrir('ana');
    await flush();
    expect(store.looksSnapshot('ana', KANYE, null)).toMatchObject({
      cargando: false,
      lugares: [],
      falla: { motivo: 'sin-conexion', proximoIntento: null },
    });
    cerrar();

    mockFallaAlLeer = null;
    mockCatalogo = { looks: [], ficha: null, proximoIntento: EN_DIEZ_MINUTOS };
    abrir('ana');
    await flush();
    expect(store.looksSnapshot('ana', KANYE, null)).toMatchObject({
      cargando: false,
      lugares: [],
      falla: { motivo: 'error', proximoIntento: EN_DIEZ_MINUTOS },
    });
  });

  it('si falta una parte, se ven los que hay y no se avisa nada', async () => {
    mockCatalogo = { looks: [look(1), look(2)], ficha: null, proximoIntento: EN_DIEZ_MINUTOS };
    abrir('ana');
    await flush();
    expect(urls('ana')).toEqual(['f1', 'f2']);
    expect(store.looksSnapshot('ana', KANYE, null).falla).toBeNull();
  });

  it('ocultar los pocos que hay no es una falla, aunque falte una parte', async () => {
    mockCatalogo = { looks: [look(1)], ficha: null, proximoIntento: EN_DIEZ_MINUTOS };
    abrir('ana');
    await flush();
    await store.ocultarLook('ana', KANYE, look(1));
    expect(urls('ana')).toEqual([]);
    expect(store.looksSnapshot('ana', KANYE, null).falla).toBeNull();
  });

  it('imagen caída: entra la siguiente, y al volver a entrar se prueba de nuevo', async () => {
    const cerrar = abrir('ana');
    await flush();
    caer('ana', 'f1');
    expect(urls('ana')).toEqual(['f7', 'f2', 'f3', 'f4', 'f5', 'f6']);

    cerrar();
    abrir('ana');
    await flush();
    expect(urls('ana')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
  });

  it('si se cayeron todas, se puede reintentar', async () => {
    abrir('ana');
    await flush();
    DOCE.forEach(({ url }) => caer('ana', url));
    expect(store.looksSnapshot('ana', KANYE, null)).toMatchObject({ lugares: [], todasCaidas: true });
    const antes = pedidos();
    expect(await store.reintentarLooks('ana', KANYE, null)).toBeNull();
    expect(urls('ana')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    expect(pedidos()).toBe(antes); // son las imágenes: las direcciones ya están
  });

  it('ocultar: entra la siguiente al instante y queda guardado', async () => {
    const cerrar = abrir('ana');
    await flush();
    const guardado = store.ocultarLook('ana', KANYE, look(2));
    expect(urls('ana')).toEqual(['f1', 'f7', 'f3', 'f4', 'f5', 'f6']);
    expect(await guardado).toBeNull();
    expect(mockOcultos).toEqual({ ana: ['f2'] });

    cerrar();
    abrir('ana');
    await flush();
    expect(urls('ana')).not.toContain('f2');
  });

  it('ocultar: si falla, vuelve a su lugar y dice por qué', async () => {
    abrir('ana');
    await flush();
    mockFallaAlOcultar = new ReferentesError('sin-conexion');
    const guardado = store.ocultarLook('ana', KANYE, look(2));
    expect(urls('ana')).toEqual(['f1', 'f7', 'f3', 'f4', 'f5', 'f6']);
    expect(await guardado).toBe('sin-conexion');
    expect(urls('ana')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
  });

  it('si se cierra la ficha antes de que se guarde, al volver la foto sigue oculta', async () => {
    const cerrar = abrir('ana');
    await flush();
    const soltar = demorar();
    const guardado = store.ocultarLook('ana', KANYE, look(2));
    cerrar();
    abrir('ana');
    expect(urls('ana')).not.toContain('f2');
    await soltar();
    expect(await guardado).toBeNull();
    expect(urls('ana')).not.toContain('f2');
  });

  it('ocultar una foto no cambia lo que ve otra cuenta', async () => {
    abrir('ana');
    await flush();
    await store.ocultarLook('ana', KANYE, look(2));
    mockCuenta = 'beto';
    abrir('beto');
    await flush();
    expect(urls('beto')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    expect(urls('ana')).toEqual(['f1', 'f7', 'f3', 'f4', 'f5', 'f6']);
  });
});

describe('reintentar cuando no se pudieron traer', () => {
  beforeEach(async () => {
    mockCatalogo = { looks: [], ficha: referente('nuevo'), proximoIntento: EN_DIEZ_MINUTOS };
    abrir('ana');
    await flush();
  });

  it('si ahora se pudo, se ven, y la ficha que ya había llegado no se pierde', async () => {
    mockCatalogo = { looks: DOCE, ficha: null, proximoIntento: null };
    const intento = store.reintentarLooks('ana', KANYE, null);
    expect(store.looksSnapshot('ana', KANYE, null)).toMatchObject({ cargando: true, reintentando: true, falla: null });

    expect(await intento).toMatchObject({ cargando: false, reintentando: false, falla: null });
    expect(urls('ana')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    expect(store.looksSnapshot('ana', KANYE, null).ficha?.resumen).toBe('nuevo');
  });

  it('si todavía no se puede, dice desde cuándo', async () => {
    const quedo = await store.reintentarLooks('ana', KANYE, null);
    expect(quedo?.falla).toEqual({ motivo: 'error', proximoIntento: EN_DIEZ_MINUTOS });
    expect(store.looksSnapshot('ana', KANYE, null)).toEqual(quedo);
  });

  it('si se cortó internet, lo dice y deja probar otra vez', async () => {
    mockFallaAlLeer = new ReferentesError('sin-conexion');
    const quedo = await store.reintentarLooks('ana', KANYE, null);
    expect(quedo).toMatchObject({ falla: { motivo: 'sin-conexion', proximoIntento: null }, ficha: { resumen: 'nuevo' } });
  });

  it('si resulta que de verdad no hay, deja de ser una falla', async () => {
    mockCatalogo = { looks: [], ficha: null, proximoIntento: null };
    expect(await store.reintentarLooks('ana', KANYE, null)).toMatchObject({ lugares: [], falla: null });
  });

  it('tocar varias veces seguidas manda un solo pedido y avisa una sola vez', async () => {
    const antes = pedidos();
    const intentos = await Promise.all([1, 2, 3].map(() => store.reintentarLooks('ana', KANYE, null)));
    expect(pedidos()).toBe(antes + 1);
    expect(intentos.filter((quedo) => quedo !== null)).toHaveLength(1);
  });
});

describe('con una versión personal', () => {
  const version = (...numeros: number[]): VersionReferente => ({
    referenteId: KANYE,
    looks: numeros.map(look),
    estilo: { estilo: 'Minimal', etiquetas: [], resumen: '', claves: [], paleta: [], prendasClave: [] },
  });
  const urlsCon = (cuenta: string, suya: VersionReferente) => store.looksSnapshot(cuenta, KANYE, suya).lugares.map((lugar) => lugar.look.url);

  it('se ven las elegidas, en ese orden, y volver a la original muestra las de antes sin pedir nada', async () => {
    abrir('ana');
    await flush();
    const antes = pedidos();
    expect(urlsCon('ana', version(20, 3, 8))).toEqual(['f20', 'f3', 'f8']);
    expect(urls('ana')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    expect(pedidos()).toBe(antes);
  });

  it('hasta saber si hay versión, y cuáles ocultó la cuenta, no se muestra ninguna', async () => {
    mockOcultos = { ana: ['f3'] };
    abrir('ana');
    expect(store.looksSnapshot('ana', KANYE, version(20, 3, 8))).toMatchObject({ cargando: true, lugares: [] });
    await flush();
    expect(store.looksSnapshot('ana', KANYE, undefined)).toMatchObject({ cargando: true, lugares: [] });
    expect(urlsCon('ana', version(20, 3, 8))).toEqual(['f20', 'f8']);
  });

  it('una que no carga sale sin que entre otra en su lugar', async () => {
    abrir('ana');
    await flush();
    caer('ana', 'f20');
    expect(urlsCon('ana', version(20, 3, 8))).toEqual(['f3', 'f8']);
    expect(urls('ana')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']); // las de todos siguen igual

    caer('ana', 'f3');
    caer('ana', 'f8');
    expect(store.looksSnapshot('ana', KANYE, version(20, 3, 8))).toMatchObject({ lugares: [], todasCaidas: true });
  });

  it('se puede ocultar una de las elegidas, aunque no esté entre las de todos', async () => {
    abrir('ana');
    await flush();
    expect(await store.ocultarLook('ana', KANYE, look(20))).toBeNull();
    expect(urlsCon('ana', version(20, 3, 8))).toEqual(['f3', 'f8']);
    expect(mockOcultos).toEqual({ ana: ['f20'] });
  });

  it('si no se pudieron traer, no dice que no hay: deja reintentar', async () => {
    mockFallaAlLeer = new ReferentesError('sin-conexion');
    abrir('ana');
    await flush();
    expect(store.looksSnapshot('ana', KANYE, version(20, 3, 8))).toMatchObject({
      cargando: false,
      lugares: [],
      falla: { motivo: 'sin-conexion' },
    });

    mockFallaAlLeer = null;
    void store.reintentarLooks('ana', KANYE, version(20, 3, 8));
    expect(store.looksSnapshot('ana', KANYE, version(20, 3, 8)).cargando).toBe(true);
    await flush();
    expect(urlsCon('ana', version(20, 3, 8))).toEqual(['f20', 'f3', 'f8']);
  });

  it('si lo que falló son los de todos, se ven las elegidas igual y no se vuelve a pedir nada', async () => {
    mockCatalogo = { looks: [], ficha: null, proximoIntento: EN_DIEZ_MINUTOS };
    abrir('ana');
    await flush();
    const antes = pedidos();
    expect(urlsCon('ana', version(20, 3, 8))).toEqual(['f20', 'f3', 'f8']);
    expect(await store.reintentarLooks('ana', KANYE, version(20, 3, 8))).toBeNull(); // lo que se hace al terminar de armarla
    expect(pedidos()).toBe(antes);
    expect(store.looksSnapshot('ana', KANYE, null).falla).not.toBeNull(); // al volver a la original, sí
  });
});

describe('la ficha rehecha', () => {
  const resumenes = () => mios.misReferentesSnapshot().map(({ resumen }) => resumen);

  it('llega a la pantalla y actualiza "mis referentes"', async () => {
    mockMios = [referente('viejo')];
    mockCatalogo = { looks: DOCE, ficha: referente('nuevo'), proximoIntento: null };
    mios.subscribeMisReferentes(() => undefined, 'ana');
    abrir('ana');
    await flush();
    expect(store.looksSnapshot('ana', KANYE, null).ficha?.resumen).toBe('nuevo');
    expect(resumenes()).toEqual(['nuevo']);
  });

  it('actualiza "mis referentes" aunque la ficha ya se haya cerrado', async () => {
    mockMios = [referente('viejo')];
    mockCatalogo = { looks: DOCE, ficha: referente('nuevo'), proximoIntento: null };
    mios.subscribeMisReferentes(() => undefined, 'ana');
    await flush();
    const soltar = demorar();
    const cerrar = abrir('ana');
    cerrar();
    await soltar();
    expect(resumenes()).toEqual(['nuevo']);
  });

  it('no aparece en otra cuenta', async () => {
    mockMios = [referente('viejo')];
    mockCatalogo = { looks: DOCE, ficha: referente('nuevo'), proximoIntento: null };
    const soltar = demorar();
    abrir('ana')(); // Ana cierra la ficha y la sesión mientras se eligen las fotos
    mockCuenta = 'beto';
    mios.subscribeMisReferentes(() => undefined, 'beto');
    await soltar();
    expect(resumenes()).toEqual(['viejo']);
    expect(store.looksSnapshot('beto', KANYE, null).ficha).toBeNull();
  });
});
