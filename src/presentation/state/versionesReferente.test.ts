import type { Referente } from '../../domain/entities/Referente';
import type { FotoCandidata, VersionReferente } from '../../domain/entities/VersionReferente';
import type { VersionesReferenteRepository } from '../../domain/repositories/VersionesReferenteRepository';
import { aplicarVersion } from '../../domain/services/versionReferente';

// La base en memoria detrás de los casos de uso de verdad, con las versiones de cada cuenta.
let mockCuenta = 'ana';
let mockBase: Record<string, VersionReferente[]> = {};
let mockFallaAlLeer: Error | null = null;
let mockFallaAlEscribir: Error | null = null;
let mockSeGuardaIgual = false; // la función llegó a guardarla y se perdió la respuesta
let mockSinSql = false;
let mockSePuede = true;
let mockEspera: Promise<void> | null = null; // demora lo que se escribe hasta que el test lo suelta

const mockVersion = (referenteId: string, fotos: readonly string[]): VersionReferente => ({
  referenteId,
  looks: fotos.map((id): FotoCandidata => ({ id, url: `url-${id}`, miniatura: `mini-${id}`, paginaUrl: `pagina-${id}`, sitio: 'GQ' })),
  estilo: { estilo: 'Minimal', etiquetas: ['Minimal'], resumen: `con ${fotos.join('')}`, claves: [], paleta: [], prendasClave: [] },
});
const mockRepositorio = {
  getVersiones: jest.fn(async () => {
    if (mockFallaAlLeer) throw mockFallaAlLeer;
    return mockSinSql ? null : [...(mockBase[mockCuenta] ?? [])];
  }),
  sePuedeElegir: jest.fn(async () => mockSePuede),
  getCandidatas: jest.fn(),
  buscarMas: jest.fn(),
  armar: jest.fn(async (id: string, fotos: readonly string[]) => {
    const [cuenta, falla] = [mockCuenta, mockFallaAlEscribir];
    await mockEspera;
    const version = mockVersion(id, fotos);
    if (!falla || mockSeGuardaIgual) {
      mockBase[cuenta] = [...(mockBase[cuenta] ?? []).filter(({ referenteId }) => referenteId !== id), version];
    }
    if (falla) throw falla;
    return version;
  }),
  volverALaOriginal: jest.fn(async (id: string) => {
    const cuenta = mockCuenta;
    await mockEspera;
    if (mockFallaAlEscribir) throw mockFallaAlEscribir;
    mockBase[cuenta] = (mockBase[cuenta] ?? []).filter(({ referenteId }) => referenteId !== id);
  }),
} satisfies VersionesReferenteRepository;

jest.mock('../../core/di/container', () => {
  const casos = jest.requireActual('../../domain/usecases/VersionesReferente') as typeof import('../../domain/usecases/VersionesReferente');
  return {
    container: {
      getVersionesReferente: new casos.GetVersionesReferente(mockRepositorio),
      sePuedenElegirFotos: new casos.SePuedenElegirFotos(mockRepositorio),
      armarVersionReferente: new casos.ArmarVersionReferente(mockRepositorio),
      volverALaOriginal: new casos.VolverALaOriginal(mockRepositorio),
    },
  };
});

let store: typeof import('./versionesReferente');
let ReferentesError: (typeof import('../../domain/repositories/ReferenteCatalogRepository'))['ReferentesError'];

const KANYE = 'Q15935';
const ROSALIA = 'Q22123';
const ORIGINAL: Referente = {
  id: KANYE,
  nombre: 'Kanye West',
  iniciales: 'KW',
  colorAvatar: '#26262B',
  colorTarjeta: '#26262B',
  estilo: 'Streetwear',
  etiquetas: [],
  resumen: 'el del catálogo',
  claves: [],
  paleta: ['#26262B'],
  prendasClave: [],
  destacado: false,
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const nada = () => undefined;
// Cada pantalla tiene su propio oyente, como en React.
const abrirInspiracion = (cuenta: string) => store.subscribeVersiones(cuenta, () => undefined);
const abrirFicha = (cuenta: string) => store.subscribeVersiones(cuenta, () => undefined, true);
const estado = (cuenta: string) => store.versionesSnapshot(cuenta);
const fotosDe = (cuenta: string, id = KANYE) => estado(cuenta).versiones.get(id)?.looks.map(({ url }) => url);
/** La ficha como la ve esa cuenta. */
const ficha = (cuenta: string) => aplicarVersion(ORIGINAL, estado(cuenta).versiones.get(KANYE));

/** Deja lo que se escribe en el aire hasta llamar a la función que devuelve. */
function demorar(): () => Promise<unknown> {
  let soltar: () => void = nada;
  mockEspera = new Promise((resolve) => (soltar = resolve));
  return () => {
    mockEspera = null;
    soltar();
    return flush();
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCuenta = 'ana';
  mockBase = {};
  mockFallaAlLeer = null;
  mockFallaAlEscribir = null;
  mockSeGuardaIgual = false;
  mockSinSql = false;
  mockSePuede = true;
  mockEspera = null;
  jest.resetModules(); // cada test arranca con la app recién abierta
  /* eslint-disable @typescript-eslint/no-require-imports */
  store = require('./versionesReferente') as typeof store;
  ({ ReferentesError } = require('../../domain/repositories/ReferenteCatalogRepository') as typeof import('../../domain/repositories/ReferenteCatalogRepository'));
  /* eslint-enable @typescript-eslint/no-require-imports */
});

describe('cuándo se puede elegir', () => {
  it('Inspiración lee las versiones una sola vez y no llama a la función', async () => {
    mockBase = { ana: [mockVersion(KANYE, ['a', 'b', 'c']), mockVersion(ROSALIA, ['x', 'y', 'z'])] };
    abrirInspiracion('ana');
    abrirInspiracion('ana'); // otra pantalla
    await flush();
    expect(fotosDe('ana')).toEqual(['url-a', 'url-b', 'url-c']);
    expect(fotosDe('ana', ROSALIA)).toEqual(['url-x', 'url-y', 'url-z']);
    expect(mockRepositorio.getVersiones).toHaveBeenCalledTimes(1);
    expect(mockRepositorio.sePuedeElegir).not.toHaveBeenCalled();
    expect(estado('ana').sePuedeElegir).toBe(false);
  });

  it('en la ficha el botón aparece recién cuando se sabe, y no se pregunta de nuevo en la próxima', async () => {
    abrirInspiracion('ana');
    const cerrar = abrirFicha('ana');
    expect(estado('ana').sePuedeElegir).toBe(false);
    await flush();
    expect(estado('ana').sePuedeElegir).toBe(true);
    cerrar();
    abrirFicha('ana');
    expect(mockRepositorio.sePuedeElegir).toHaveBeenCalledTimes(1);
  });

  it('sin el SQL no hay botón, y la ficha es la de siempre', async () => {
    mockSinSql = true;
    abrirFicha('ana');
    await flush();
    expect(estado('ana')).toMatchObject({ fase: 'no-disponible', sePuedeElegir: false });
    expect(ficha('ana')).toBe(ORIGINAL);
  });

  it('sin la función nueva tampoco; se pregunta otra vez al abrir otra ficha', async () => {
    mockSePuede = false;
    abrirInspiracion('ana');
    const cerrar = abrirFicha('ana');
    await flush();
    expect(estado('ana').sePuedeElegir).toBe(false);

    mockSePuede = true;
    cerrar();
    abrirFicha('ana');
    await flush();
    expect(estado('ana').sePuedeElegir).toBe(true);
  });

  it('si no se pudieron leer se ve la original, sin botón, y se vuelve a intentar al abrir otra pantalla', async () => {
    mockBase = { ana: [mockVersion(KANYE, ['a', 'b', 'c'])] };
    mockFallaAlLeer = new ReferentesError('sin-conexion');
    abrirFicha('ana');
    await flush();
    expect(estado('ana')).toMatchObject({ fase: 'falla', sePuedeElegir: false });
    expect(ficha('ana')).toBe(ORIGINAL);

    mockFallaAlLeer = null;
    abrirInspiracion('ana');
    await flush();
    expect(estado('ana')).toMatchObject({ fase: 'lista', sePuedeElegir: true });
    expect(ficha('ana').resumen).toBe('con abc');
  });
});

describe('armar una versión', () => {
  it('se ve en la ficha, en el orden elegido, y reemplaza a la anterior', async () => {
    abrirFicha('ana');
    await flush();
    expect(await store.armarVersion('ana', KANYE, ['c', 'a', 'b'])).toBeNull();
    expect(fotosDe('ana')).toEqual(['url-c', 'url-a', 'url-b']);
    expect(ficha('ana')).toMatchObject({ nombre: 'Kanye West', estilo: 'Minimal', resumen: 'con cab' });
    expect(await store.armarVersion('ana', KANYE, ['d', 'a', 'b'])).toBeNull();
    expect(ficha('ana').resumen).toBe('con dab');
  });

  it.each([[['a', 'b']], [['a', 'b', 'c', 'd', 'e', 'f', 'g']]])('con %j no se manda nada', async (fotos) => {
    abrirFicha('ana');
    await flush();
    expect(await store.armarVersion('ana', KANYE, fotos)).toBe('error');
    expect(mockRepositorio.armar).not.toHaveBeenCalled();
    expect(ficha('ana')).toBe(ORIGINAL);
  });

  it('la versión de una cuenta no cambia lo que ve otra', async () => {
    abrirFicha('ana');
    await flush();
    await store.armarVersion('ana', KANYE, ['a', 'b', 'c']);

    mockCuenta = 'beto';
    abrirFicha('beto');
    await flush();
    expect(ficha('beto')).toBe(ORIGINAL);
    await store.armarVersion('beto', KANYE, ['x', 'y', 'z']);
    expect(ficha('ana').resumen).toBe('con abc');
    expect(ficha('beto').resumen).toBe('con xyz');
  });

  it('la que llega después de cambiar de cuenta no aparece en la nueva', async () => {
    const cerrar = abrirFicha('ana');
    await flush();
    const soltar = demorar();
    void store.armarVersion('ana', KANYE, ['a', 'b', 'c']);
    cerrar(); // Ana cierra la sesión mientras se arma
    mockCuenta = 'beto';
    abrirFicha('beto');
    await soltar();
    expect(ficha('beto')).toBe(ORIGINAL);
    expect(estado('beto').armando.size).toBe(0);

    // De la de Ana no queda nada en memoria: al volver a entrar se lee de la base.
    expect(estado('ana').fase).toBe('cargando');
    mockCuenta = 'ana';
    abrirFicha('ana');
    await flush();
    expect(ficha('ana').resumen).toBe('con abc');
  });

  it('cerrar la pantalla no la corta: al terminar, la ficha se actualiza sola', async () => {
    const pantalla = jest.fn();
    store.subscribeVersiones('ana', pantalla, true);
    const cerrarElegir = abrirFicha('ana');
    await flush();
    const soltar = demorar();
    void store.armarVersion('ana', KANYE, ['a', 'b', 'c']);
    expect(estado('ana').armando.has(KANYE)).toBe(true);
    cerrarElegir();
    pantalla.mockClear();
    await soltar();
    expect(pantalla).toHaveBeenCalled();
    expect(ficha('ana').resumen).toBe('con abc');
    expect(estado('ana').armando.has(KANYE)).toBe(false);
  });

  it('mientras se arma, pedirla otra vez no manda otra', async () => {
    abrirFicha('ana');
    await flush();
    const soltar = demorar();
    const pedidos = [store.armarVersion('ana', KANYE, ['a', 'b', 'c']), store.armarVersion('ana', KANYE, ['a', 'b', 'c'])];
    await soltar();
    expect(await Promise.all(pedidos)).toEqual([null, null]);
    expect(mockRepositorio.armar).toHaveBeenCalledTimes(1);
  });

  it.each(['limite-diario', 'no-encontrado', 'error', 'sin-conexion'] as const)('si falla por "%s", queda la que había', async (motivo) => {
    mockBase = { ana: [mockVersion(KANYE, ['a', 'b', 'c'])] };
    abrirFicha('ana');
    await flush();
    mockFallaAlEscribir = new ReferentesError(motivo);
    expect(await store.armarVersion('ana', KANYE, ['x', 'y', 'z'])).toBe(motivo);
    await flush();
    expect(ficha('ana').resumen).toBe('con abc');
    expect(estado('ana')).toMatchObject({ sePuedeElegir: true });
    expect(estado('ana').armando.size).toBe(0);
  });

  it('si falla con la pantalla cerrada, queda qué había elegido y por qué falló, hasta que se arme otra', async () => {
    abrirFicha('ana');
    const cerrarElegir = abrirFicha('ana');
    await flush();
    mockFallaAlEscribir = new ReferentesError('limite-diario');
    const soltar = demorar();
    void store.armarVersion('ana', KANYE, ['c', 'a', 'b']);
    cerrarElegir();
    await soltar();
    expect(estado('ana').fallidas.get(KANYE)).toEqual({ fotos: ['c', 'a', 'b'], motivo: 'limite-diario' });
    abrirFicha('beto');
    expect(estado('beto').fallidas.size).toBe(0);

    mockFallaAlEscribir = null;
    await store.armarVersion('ana', KANYE, ['c', 'a', 'b']);
    expect(estado('ana').fallidas.size).toBe(0);
  });

  it('si se cortó pero llegó a guardarse, cuenta como que salió bien', async () => {
    abrirFicha('ana');
    await flush();
    mockFallaAlEscribir = new ReferentesError('error');
    mockSeGuardaIgual = true;
    expect(await store.armarVersion('ana', KANYE, ['a', 'b', 'c'])).toBeNull();
    expect(ficha('ana').resumen).toBe('con abc');
  });

  it('si tampoco se pudo releer, se mira de nuevo al abrir otra pantalla', async () => {
    abrirFicha('ana');
    await flush();
    mockFallaAlEscribir = new ReferentesError('sin-conexion');
    mockSeGuardaIgual = true;
    mockFallaAlLeer = new ReferentesError('sin-conexion');
    expect(await store.armarVersion('ana', KANYE, ['a', 'b', 'c'])).toBe('sin-conexion');
    await flush();
    expect(estado('ana').fase).toBe('lista'); // lo que ya se sabía sigue valiendo

    mockFallaAlLeer = null;
    abrirInspiracion('ana');
    await flush();
    expect(ficha('ana').resumen).toBe('con abc');
  });
});

describe('volver a la original', () => {
  it('se ve al instante y queda borrada', async () => {
    mockBase = { ana: [mockVersion(KANYE, ['a', 'b', 'c']), mockVersion(ROSALIA, ['x', 'y', 'z'])] };
    abrirFicha('ana');
    await flush();
    expect(ficha('ana').resumen).toBe('con abc');

    const borrado = store.volverALaOriginal('ana', KANYE);
    expect(ficha('ana')).toBe(ORIGINAL);
    expect(await borrado).toBeNull();
    expect(mockBase.ana?.map(({ referenteId }) => referenteId)).toEqual([ROSALIA]);
    expect(mockRepositorio.getVersiones).toHaveBeenCalledTimes(1); // no hizo falta releer
  });

  it('si no se pudo, la versión sigue ahí y dice por qué', async () => {
    mockBase = { ana: [mockVersion(KANYE, ['a', 'b', 'c'])] };
    abrirFicha('ana');
    await flush();
    mockFallaAlEscribir = new ReferentesError('sin-conexion');
    expect(await store.volverALaOriginal('ana', KANYE)).toBe('sin-conexion');
    expect(ficha('ana').resumen).toBe('con abc');
    await flush();
    expect(ficha('ana').resumen).toBe('con abc');
  });

  it('olvida también lo elegido en la que no se pudo armar', async () => {
    mockBase = { ana: [mockVersion(KANYE, ['a', 'b', 'c'])] };
    abrirFicha('ana');
    await flush();
    mockFallaAlEscribir = new ReferentesError('no-encontrado');
    await store.armarVersion('ana', KANYE, ['x', 'y', 'z']);
    expect(estado('ana').fallidas.has(KANYE)).toBe(true);
    mockFallaAlEscribir = null;
    await store.volverALaOriginal('ana', KANYE);
    expect(estado('ana').fallidas.has(KANYE)).toBe(false);
  });

  it('sin versión no manda nada', async () => {
    abrirFicha('ana');
    await flush();
    expect(await store.volverALaOriginal('ana', KANYE)).toBeNull();
    expect(mockRepositorio.volverALaOriginal).not.toHaveBeenCalled();
  });
});
