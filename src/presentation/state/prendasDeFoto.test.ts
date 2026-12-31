import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import type { PrendasDeFotoRepository } from '../../domain/repositories/PrendasDeFotoRepository';

// La función y su tabla en memoria, detrás de los casos de uso de verdad. Lo analizado es de todos; el límite, de cada cuenta.
let mockCuenta = 'ana';
let mockAnalizadas: Record<string, Record<string, PrendaDeFoto[]>> = {}; // por referente y foto
let mockSinCupo: string[] = [];
let mockSinSql = false;
let mockFallaAlLeer: Error | null = null;
let mockFallaAlMirar: Error | null = null;
let mockEspera: Promise<void> | null = null; // demora lo que mira la IA hasta que el test la suelta

const mockPrenda = (nombre: string) => ({ lugar: 'arriba', tipo: 'remera', nombre }) as PrendaDeFoto;
const mockLookDe = (foto: string) => [mockPrenda(`Remera ${foto}`), mockPrenda(`Buzo ${foto}`)];
const mockRepositorio = {
  getAnalizadas: jest.fn(async (id: string) => {
    if (mockFallaAlLeer) throw mockFallaAlLeer;
    return mockSinSql ? null : new Map(Object.entries(mockAnalizadas[id] ?? {}));
  }),
  mirar: jest.fn(async (id: string, foto: string) => {
    const [cuenta, falla] = [mockCuenta, mockFallaAlMirar];
    await mockEspera;
    if (falla) throw falla;
    if (mockSinCupo.includes(cuenta)) throw new ReferentesError('limite-diario');
    mockAnalizadas[id] = { ...mockAnalizadas[id], [foto]: mockAnalizadas[id]?.[foto] ?? mockLookDe(foto) };
    return mockAnalizadas[id][foto];
  }),
} satisfies PrendasDeFotoRepository;

jest.mock('../../core/di/container', () => {
  const casos = jest.requireActual('../../domain/usecases/PrendasDeFoto') as typeof import('../../domain/usecases/PrendasDeFoto');
  const getPrendasAnalizadas = new casos.GetPrendasAnalizadas(mockRepositorio, { 'bad-bunny': [mockLookDe('0'), mockLookDe('1')] });
  return { container: { getPrendasAnalizadas, mirarPrendasDeFoto: new casos.MirarPrendasDeFoto(mockRepositorio, getPrendasAnalizadas) } };
});

let store: typeof import('./prendasDeFoto');
let ReferentesError: (typeof import('../../domain/repositories/ReferenteCatalogRepository'))['ReferentesError'];

const KANYE = 'Q15935';
const ROSALIA = 'Q22123';
const A = '0000000000000a';
const B = '0000000000000b';
const MIRANDO = expect.objectContaining({ fase: 'mirando' });
const NO_DISPONIBLE = { fase: 'no-disponible' };
const lista = (foto: string) => ({ fase: 'lista', prendas: mockLookDe(foto) });

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
// Cada pantalla tiene su propio oyente, como en React.
const abrir = (cuenta: string, foto: string | null = A, id = KANYE) => store.subscribePrendas(cuenta, id, foto, () => undefined);
const estado = (cuenta: string, foto: string | null = A, id = KANYE) => store.prendasSnapshot(cuenta, id, foto);

/** Deja a la IA mirando hasta llamar a la función que devuelve. */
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
  jest.clearAllMocks();
  mockCuenta = 'ana';
  mockAnalizadas = {};
  mockSinCupo = [];
  mockSinSql = false;
  mockFallaAlLeer = null;
  mockFallaAlMirar = null;
  mockEspera = null;
  jest.resetModules(); // cada test arranca con la app recién abierta
  /* eslint-disable @typescript-eslint/no-require-imports */
  store = require('./prendasDeFoto') as typeof store;
  ({ ReferentesError } = require('../../domain/repositories/ReferenteCatalogRepository') as typeof import('../../domain/repositories/ReferenteCatalogRepository'));
  /* eslint-enable @typescript-eslint/no-require-imports */
});

describe('al abrir una foto', () => {
  it('se pide sola: primero "mirando" y después las prendas, avisando a la pantalla', async () => {
    const listener = jest.fn();
    store.subscribePrendas('ana', KANYE, A, listener);
    expect(estado('ana')).toEqual(MIRANDO);
    await flush();
    expect(estado('ana')).toEqual(lista(A));
    expect(estado('ana')).toBe(estado('ana')); // la misma respuesta: React no vuelve a dibujar de más
    expect(listener).toHaveBeenCalled();
    expect(mockRepositorio.mirar).toHaveBeenCalledWith(KANYE, A);
  });

  it('"mirando" dice si ya se sabe que está el SQL: hasta entonces no se ofrece recrear el look', async () => {
    let contestar: (analizadas: Map<string, PrendaDeFoto[]> | null) => void = () => undefined;
    mockRepositorio.getAnalizadas.mockImplementationOnce(() => new Promise((resolve) => (contestar = resolve)));
    const terminar = demorar();
    const listener = jest.fn();
    store.subscribePrendas('ana', KANYE, A, listener);
    await flush();
    expect(estado('ana')).toEqual({ fase: 'mirando', confirmado: false });
    contestar(new Map());
    await flush();
    expect(estado('ana')).toEqual({ fase: 'mirando', confirmado: true });
    expect(listener).toHaveBeenCalled();
    await terminar();
    expect(estado('ana')).toEqual(lista(A));
  });

  it('una ya analizada no gasta IA: alcanza con la lectura, que es una sola por referente', async () => {
    mockAnalizadas = { [KANYE]: { [A]: mockLookDe(A), [B]: [] } };
    abrir('ana', A);
    abrir('ana', B);
    await flush();
    expect(estado('ana', A)).toEqual(lista(A));
    expect(estado('ana', B)).toEqual({ fase: 'lista', prendas: [] }); // se miró y no se distingue la ropa
    expect(mockRepositorio.getAnalizadas).toHaveBeenCalledTimes(1);
    expect(mockRepositorio.mirar).not.toHaveBeenCalled();
  });

  it('dos pantallas con la misma foto hacen un solo pedido, y las dos lo ven', async () => {
    const terminar = demorar();
    const [foto, tuVersion] = [jest.fn(), jest.fn()];
    store.subscribePrendas('ana', KANYE, A, foto);
    await flush();
    store.subscribePrendas('ana', KANYE, A, tuVersion);
    await terminar();
    expect(mockRepositorio.mirar).toHaveBeenCalledTimes(1);
    expect(estado('ana')).toEqual(lista(A));
    expect(foto).toHaveBeenCalled();
    expect(tuVersion).toHaveBeenCalled();
  });

  it('sigue aunque se cierre la pantalla; al volver a abrirla ya está, sin otro pedido', async () => {
    const terminar = demorar();
    const cerrar = abrir('ana');
    await flush();
    cerrar();
    await terminar();
    expect(estado('ana')).toEqual(lista(A));
    abrir('ana');
    await flush();
    expect(mockRepositorio.mirar).toHaveBeenCalledTimes(1);
    expect(mockRepositorio.getAnalizadas).toHaveBeenCalledTimes(1);
  });

  it('una foto que sumó la cuenta no se analiza', async () => {
    abrir('ana', null);
    await flush();
    expect(estado('ana', null)).toEqual(NO_DISPONIBLE);
    expect(mockRepositorio.mirar).not.toHaveBeenCalled();
  });
});

describe('las que ya se saben', () => {
  it('se leen sin gastar IA, y se suma la que se analiza después', async () => {
    mockAnalizadas = { [KANYE]: { [A]: mockLookDe(A) } };
    store.subscribePrendas('ana', KANYE, null, () => undefined);
    await flush();
    const antes = store.analizadasSnapshot('ana', KANYE);
    expect([...antes]).toEqual([[A, mockLookDe(A)]]);
    expect(store.analizadasSnapshot('ana', KANYE)).toBe(antes);
    expect(mockRepositorio.mirar).not.toHaveBeenCalled();
    abrir('ana', B);
    await flush();
    expect([...store.analizadasSnapshot('ana', KANYE).keys()]).toEqual([A, B]);
  });
});

describe('cuando falla', () => {
  it('se puede reintentar, y mientras tanto vuelve a "mirando"', async () => {
    mockFallaAlMirar = new ReferentesError('error');
    abrir('ana');
    await flush();
    expect(estado('ana')).toEqual({ fase: 'falla', motivo: 'error' });
    mockFallaAlMirar = null;
    store.reintentarPrendas('ana', KANYE, A);
    store.reintentarPrendas('ana', KANYE, A); // un segundo toque no manda otro pedido
    expect(estado('ana')).toEqual(MIRANDO);
    await flush();
    expect(estado('ana')).toEqual(lista(A));
    expect(mockRepositorio.mirar).toHaveBeenCalledTimes(2);
  });

  it.each(['sin-conexion', 'error'] as const)('"%s" no se recuerda: al volver a abrir la foto se pide de nuevo', async (motivo) => {
    mockFallaAlLeer = new ReferentesError(motivo);
    abrir('ana', null); // la ficha sigue abierta atrás
    const cerrar = abrir('ana');
    await flush();
    expect(estado('ana')).toEqual({ fase: 'falla', motivo });
    cerrar();
    mockFallaAlLeer = null;
    expect(estado('ana')).toEqual(MIRANDO);
    abrir('ana');
    await flush();
    expect(estado('ana')).toEqual(lista(A));
  });

  it('si falló con la pantalla cerrada, al volver no aparece la falla de antes', async () => {
    mockFallaAlMirar = new ReferentesError('error');
    const terminar = demorar();
    const cerrar = abrir('ana');
    await flush();
    cerrar();
    await terminar();
    expect(estado('ana')).toEqual(MIRANDO);
  });

  it('cerrar una de las dos pantallas que muestran la falla no la borra de la otra', async () => {
    mockFallaAlMirar = new ReferentesError('error');
    abrir('ana');
    const cerrar = abrir('ana');
    await flush();
    cerrar();
    expect(estado('ana')).toEqual({ fase: 'falla', motivo: 'error' });
  });
});

describe('sin el SQL o sin la función nueva', () => {
  it('sin el SQL no está disponible, no se llama a la función y la próxima foto ni muestra "mirando"', async () => {
    mockSinSql = true;
    abrir('ana');
    await flush();
    expect(estado('ana')).toEqual(NO_DISPONIBLE);
    for (const [foto, id] of [[B, KANYE], [A, ROSALIA]] as const) {
      expect(estado('ana', foto, id)).toEqual(NO_DISPONIBLE);
      abrir('ana', foto, id);
      expect(estado('ana', foto, id)).toEqual(NO_DISPONIBLE);
    }
    await flush();
    expect(mockRepositorio.mirar).not.toHaveBeenCalled();
  });

  it('con la función anterior también, y se la llama una sola vez; las ya analizadas se siguen viendo', async () => {
    mockAnalizadas = { [KANYE]: { [B]: mockLookDe(B) }, [ROSALIA]: { [A]: mockLookDe(A) } };
    mockFallaAlMirar = new ReferentesError('no-disponible');
    abrir('ana', A);
    await flush();
    expect(estado('ana', A)).toEqual(NO_DISPONIBLE);
    expect(estado('ana', B)).toEqual(lista(B));
    abrir('ana', A, ROSALIA);
    abrir('ana', B, ROSALIA);
    await flush();
    expect(estado('ana', A, ROSALIA)).toEqual(lista(A));
    expect(estado('ana', B, ROSALIA)).toEqual(NO_DISPONIBLE);
    expect(mockRepositorio.mirar).toHaveBeenCalledTimes(1);
  });
});

describe('dos cuentas', () => {
  it('lo que llega tarde queda en la cuenta que lo pidió', async () => {
    mockSinCupo = ['ana'];
    const terminar = demorar();
    abrir('ana'); // la sesión se cierra mientras se mira
    await flush();
    mockCuenta = 'beto';
    abrir('beto');
    await flush();
    await terminar();
    expect(estado('ana')).toEqual({ fase: 'falla', motivo: 'limite-diario' });
    expect(estado('beto')).toEqual(lista(A));
  });

  it('el límite de una no es el de la otra, y lo que analizó una la otra lo ve sin gastar', async () => {
    abrir('ana', A);
    await flush();
    mockCuenta = 'beto';
    mockSinCupo = ['beto'];
    abrir('beto', A);
    abrir('beto', B);
    await flush();
    expect(estado('beto', A)).toEqual(lista(A));
    expect(estado('beto', B)).toEqual({ fase: 'falla', motivo: 'limite-diario' });
    expect(estado('ana', B)).toEqual(MIRANDO);
  });

  it('si a una le faltaba el SQL, la que entra después lo vuelve a probar', async () => {
    mockSinSql = true;
    abrir('ana');
    await flush();
    mockSinSql = false;
    mockCuenta = 'beto';
    abrir('beto');
    expect(estado('beto')).toEqual(MIRANDO);
    await flush();
    expect(estado('beto')).toEqual(lista(A));
  });
});

describe('un referente cargado a mano', () => {
  it('contesta al instante, sin "mirando" y sin pedir nada, aunque falte el SQL', async () => {
    mockSinSql = true;
    abrir('ana'); // una del buscador, para que se sepa que falta
    await flush();
    jest.clearAllMocks();
    expect(estado('ana', 'proyecto-1', 'bad-bunny')).toEqual(lista('1'));
    abrir('ana', 'proyecto-1', 'bad-bunny');
    abrir('ana', null, 'bad-bunny');
    await flush();
    expect(estado('ana', 'proyecto-1', 'bad-bunny')).toEqual(lista('1'));
    expect([...store.analizadasSnapshot('ana', 'bad-bunny').keys()]).toEqual(['proyecto-0', 'proyecto-1']);
    expect(estado('ana', 'proyecto-9', 'bad-bunny')).toEqual(NO_DISPONIBLE); // no está: la foto se abre como siempre
    expect(mockRepositorio.getAnalizadas).not.toHaveBeenCalled();
    expect(mockRepositorio.mirar).not.toHaveBeenCalled();
  });
});
