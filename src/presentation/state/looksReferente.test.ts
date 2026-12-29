import type { LookReferente, Referente } from '../../domain/entities/Referente';
import type { LooksDeReferente } from '../../domain/repositories/ReferenteCatalogRepository';

// La base en memoria detrás del contenedor: las fotos son las mismas para todos y cada cuenta oculta las suyas.
let mockCuenta = 'ana';
let mockCatalogo: LooksDeReferente = { looks: [], ficha: null };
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
        const { looks, ficha } = mockCatalogo;
        const falla = mockFallaAlLeer;
        await mockEspera;
        if (falla) throw falla;
        return { looks: looks.filter(({ url }) => !ocultos.includes(url)), ficha };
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
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const abrir = (cuenta: string) => store.subscribeLooks(cuenta, KANYE, () => undefined);
const urls = (cuenta: string) => store.looksSnapshot(cuenta, KANYE).lugares.map((lugar) => lugar.look.url);
const caer = (cuenta: string, url: string) => {
  store.lookCaido(cuenta, KANYE, url, 'original');
  store.lookCaido(cuenta, KANYE, url, 'miniatura');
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
  mockCatalogo = { looks: DOCE, ficha: null };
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
    expect(store.looksSnapshot('ana', KANYE)).toMatchObject({ cargando: true, lugares: [] });
    await flush();
    expect(store.looksSnapshot('ana', KANYE).cargando).toBe(false);
    expect(urls('ana')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
  });

  it('si fallan, la ficha queda sin looks y sin error', async () => {
    mockFallaAlLeer = new ReferentesError('error');
    abrir('ana');
    await flush();
    expect(store.looksSnapshot('ana', KANYE)).toEqual({ cargando: false, lugares: [], todasCaidas: false, ficha: null });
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
    expect(store.looksSnapshot('ana', KANYE)).toMatchObject({ lugares: [], todasCaidas: true });
    store.reintentarLooks('ana', KANYE);
    expect(urls('ana')).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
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

describe('la ficha rehecha', () => {
  const resumenes = () => mios.misReferentesSnapshot().map(({ resumen }) => resumen);

  it('llega a la pantalla y actualiza "mis referentes"', async () => {
    mockMios = [referente('viejo')];
    mockCatalogo = { looks: DOCE, ficha: referente('nuevo') };
    mios.subscribeMisReferentes(() => undefined, 'ana');
    abrir('ana');
    await flush();
    expect(store.looksSnapshot('ana', KANYE).ficha?.resumen).toBe('nuevo');
    expect(resumenes()).toEqual(['nuevo']);
  });

  it('actualiza "mis referentes" aunque la ficha ya se haya cerrado', async () => {
    mockMios = [referente('viejo')];
    mockCatalogo = { looks: DOCE, ficha: referente('nuevo') };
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
    mockCatalogo = { looks: DOCE, ficha: referente('nuevo') };
    const soltar = demorar();
    abrir('ana')(); // Ana cierra la ficha y la sesión mientras se eligen las fotos
    mockCuenta = 'beto';
    mios.subscribeMisReferentes(() => undefined, 'beto');
    await soltar();
    expect(resumenes()).toEqual(['viejo']);
    expect(store.looksSnapshot('beto', KANYE).ficha).toBeNull();
  });
});
