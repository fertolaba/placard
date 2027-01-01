import type { AuthUser } from '../../domain/entities/AuthUser';
import type { Garment } from '../../domain/entities/Garment';
import type { AvanceDeCalzado, ResultadoDeDarVuelta, ResultadoDeRevisar } from '../../domain/usecases/AcomodarCalzado';

const calzado = (id: string, photoRef = `foto-${id}`) => ({ id, name: id, category: 'calzado', photoRef }) as Garment;

type Avisar = (avance: AvanceDeCalzado) => void;

// Los dos casos de uso esperan a que el test diga cómo terminan.
let mockTerminarRevision: (resultado: ResultadoDeRevisar) => void = () => undefined;
let mockTerminarVuelta: (resultado: ResultadoDeDarVuelta) => void = () => undefined;
let mockAvanzar: Avisar = () => undefined;
let mockSigue: () => boolean = () => true;
let mockPlacard: Garment[] = [];
let mockDecididas: string[] = [];
let mockSesion: ((user: AuthUser | null) => void) | null = null;

const mockAcomodar = {
  pendientes: jest.fn(async () => mockPlacard.length),
  revisar: jest.fn(({ sigue, onAvance }: { sigue: () => boolean; onAvance: Avisar }) => {
    [mockSigue, mockAvanzar] = [sigue, onAvance];
    return new Promise<ResultadoDeRevisar>((resolve) => (mockTerminarRevision = resolve));
  }),
  darVuelta: jest.fn((_marcadas: readonly Garment[], _desmarcadas: readonly Garment[], onAvance: Avisar) => {
    mockAvanzar = onAvance;
    return new Promise<ResultadoDeDarVuelta>((resolve) => (mockTerminarVuelta = resolve));
  }),
};
jest.mock('../../core/di/container', () => ({
  container: {
    acomodarCalzado: mockAcomodar,
    getGarments: { execute: async () => mockPlacard },
    orientacionDelCalzado: { sinDecidir: async (prendas: Garment[]) => prendas.filter(({ id }) => !mockDecididas.includes(id)) },
    getSession: {
      subscribe: (listener: (user: AuthUser | null) => void) => {
        mockSesion = listener;
        return () => {
          mockSesion = null;
        };
      },
    },
  },
}));
const mockNotifyDataChanged = jest.fn();
jest.mock('./dataVersion', () => ({ notifyDataChanged: () => mockNotifyDataChanged(), useDataVersion: () => 0 }));

let store: typeof import('./acomodarCalzado');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const paso = (cuenta = 'ana') => store.calzadoSnapshot(cuenta).paso;
const entrar = (id: string | null) => mockSesion?.(id === null ? null : ({ id } as AuthUser));
const ids = (prendas: readonly Garment[]) => prendas.map(({ id }) => id);
/** Con qué se llamó la última vez a dar vuelta. */
const pedido = () => {
  const [marcadas, desmarcadas] = mockAcomodar.darVuelta.mock.lastCall ?? [[], []];
  return { marcadas: ids(marcadas), desmarcadas: ids(desmarcadas) };
};

const [verdes, rojas, botas] = [calzado('verdes'), calzado('rojas'), calzado('botas')];

async function terminarRevision(resultado: Partial<ResultadoDeRevisar>): Promise<void> {
  mockTerminarRevision({ motivo: 'listo', paraDarVuelta: [], faltan: 0, ...resultado });
  await flush();
}
async function terminarVuelta(dadas: string[], fallaron: string[] = []): Promise<void> {
  mockTerminarVuelta({ dadas, fallaron });
  await flush();
}
/** Perfil abierto, con la revisión terminada y las tres para dar vuelta. */
async function conPropuesta(resultado: Partial<ResultadoDeRevisar> = {}): Promise<() => void> {
  const cerrar = store.subscribeCalzado('ana', () => undefined);
  await store.ponerAlDia('ana');
  void store.revisarCalzado('ana');
  await terminarRevision({ paraDarVuelta: [verdes, rojas, botas], ...resultado });
  return cerrar;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPlacard = [verdes, rojas, botas];
  mockDecididas = [];
  mockSesion = null;
  jest.resetModules(); // cada test arranca con la app recién abierta
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  store = require('./acomodarCalzado') as typeof store;
});

describe('la revisión', () => {
  it('avanza de a uno y no cambia ninguna foto', async () => {
    await store.ponerAlDia('ana');
    void store.revisarCalzado('ana');
    expect(paso()).toEqual({ tipo: 'revisando', van: 0, total: 3, cortando: false });
    mockAvanzar({ van: 1, total: 3 });
    expect(paso()).toEqual({ tipo: 'revisando', van: 1, total: 3, cortando: false });
    await terminarRevision({ paraDarVuelta: [verdes] });
    expect(paso()).toMatchObject({ tipo: 'revisada', motivo: 'listo', prendas: [verdes], faltan: 0 });
    expect(mockAcomodar.darVuelta).not.toHaveBeenCalled();
    expect(mockNotifyDataChanged).not.toHaveBeenCalled();
  });

  it('no ofrece lo que cambió mientras revisaba: borrada, con otra foto o decidida en su ficha', async () => {
    void store.revisarCalzado('ana');
    mockPlacard = [verdes, calzado('rojas', 'otra-foto'), calzado('blancas')];
    mockDecididas = ['blancas'];
    await terminarRevision({ paraDarVuelta: [verdes, rojas, botas, calzado('blancas')], faltan: 1 });
    expect(paso()).toMatchObject({ tipo: 'revisada', prendas: [verdes], faltan: 1 });
    expect(store.calzadoSnapshot('ana').pendientes).toBe(2);
  });

  it('un segundo toque no empieza otra, y mientras tanto no se cuenta', async () => {
    void store.revisarCalzado('ana');
    void store.revisarCalzado('ana');
    void store.darVueltaCalzado('ana');
    await store.ponerAlDia('ana');
    expect(mockAcomodar.revisar).toHaveBeenCalledTimes(1);
    expect(mockAcomodar.darVuelta).not.toHaveBeenCalled();
    expect(mockAcomodar.pendientes).not.toHaveBeenCalled();
  });

  it('sigue aunque se cierre la pantalla, y al volver está el resultado', async () => {
    const cerrar = store.subscribeCalzado('ana', () => undefined);
    void store.revisarCalzado('ana');
    cerrar();
    expect(paso().tipo).toBe('revisando');
    await terminarRevision({ paraDarVuelta: [verdes] });
    expect(paso()).toMatchObject({ tipo: 'revisada', prendas: [verdes] });
  });

  it('al cortar termina la foto en curso y ofrece las que encontró; al seguir, se suman con sus marcas', async () => {
    void store.revisarCalzado('ana');
    store.cortarRevision('ana');
    expect(paso()).toMatchObject({ cortando: true });
    expect(mockSigue()).toBe(false);
    mockAvanzar({ van: 1, total: 3 }); // la que ya se estaba mirando
    expect(paso()).toMatchObject({ van: 1, cortando: true });
    await terminarRevision({ motivo: 'cortado', paraDarVuelta: [verdes], faltan: 2 });
    expect(paso()).toMatchObject({ motivo: 'cortado', prendas: [verdes], faltan: 2 });
    expect(store.calzadoSnapshot('ana').pendientes).toBe(3);

    store.tocarCalzado('ana', 'verdes');
    void store.revisarCalzado('ana');
    expect(mockSigue()).toBe(true);
    await terminarRevision({ paraDarVuelta: [rojas] });
    expect(paso()).toEqual({ tipo: 'revisada', motivo: 'listo', prendas: [verdes, rojas], desmarcadas: new Set(['verdes']), faltan: 0 });
  });
});

describe('si al seguir falla enseguida', () => {
  it('no cuenta como sin revisar las que ya se habían encontrado', async () => {
    await conPropuesta({ motivo: 'cortado', paraDarVuelta: [verdes], faltan: 2 });
    void store.revisarCalzado('ana');
    await terminarRevision({ motivo: 'falla', faltan: 3 });
    expect(paso()).toMatchObject({ motivo: 'falla', prendas: [verdes], faltan: 2 });
  });
});

describe('las marcas', () => {
  it('todas arrancan marcadas; se desmarcan y se vuelven a marcar', async () => {
    await conPropuesta();
    expect(paso()).toMatchObject({ desmarcadas: new Set() });
    store.tocarCalzado('ana', 'rojas');
    expect(paso()).toMatchObject({ desmarcadas: new Set(['rojas']) });
    store.tocarCalzado('ana', 'rojas');
    expect(paso()).toMatchObject({ desmarcadas: new Set() });
  });

  it('salir sin confirmar no cambia nada: se vuelve a ofrecer igual, sin mirar las fotos otra vez', async () => {
    const cerrar = await conPropuesta();
    store.tocarCalzado('ana', 'rojas');
    cerrar();
    await store.ponerAlDia('ana');
    expect(paso()).toMatchObject({ tipo: 'revisada', prendas: [verdes, rojas, botas], desmarcadas: new Set(['rojas']) });
    expect(mockAcomodar.revisar).toHaveBeenCalledTimes(1);
    expect(mockAcomodar.darVuelta).not.toHaveBeenCalled();
  });

  it('deja de ofrecer las que se borraron, cambiaron de foto o se decidieron en su ficha', async () => {
    await conPropuesta();
    const renombradas = { ...verdes, name: 'Zapatillas de Ana' };
    mockPlacard = [renombradas, calzado('rojas', 'otra-foto')];
    await store.ponerAlDia('ana');
    expect(paso()).toMatchObject({ tipo: 'revisada', prendas: [renombradas] });
    mockDecididas = ['verdes'];
    await store.ponerAlDia('ana');
    expect(paso()).toEqual({ tipo: 'nada' });
  });
});

describe('dar vuelta', () => {
  it('pide las marcadas y avisa cuáles se desmarcaron; las pantallas se actualizan una sola vez, al final', async () => {
    await conPropuesta();
    store.tocarCalzado('ana', 'rojas');
    void store.darVueltaCalzado('ana');
    expect(pedido()).toEqual({ marcadas: ['verdes', 'botas'], desmarcadas: ['rojas'] });
    expect(paso()).toEqual({ tipo: 'dando-vuelta', van: 0, total: 2 });
    mockAvanzar({ van: 1, total: 2 });
    expect(paso()).toEqual({ tipo: 'dando-vuelta', van: 1, total: 2 });
    expect(mockNotifyDataChanged).not.toHaveBeenCalled();
    await terminarVuelta(['verdes', 'botas']);
    expect(store.calzadoSnapshot('ana')).toEqual({ pendientes: 0, paso: { tipo: 'terminada', dadas: 2, fallaron: [], faltan: 0 } });
    expect(mockNotifyDataChanged).toHaveBeenCalledTimes(1);
  });

  it('una sola a la vez, y mientras tanto no se puede marcar ni revisar', async () => {
    await conPropuesta();
    void store.darVueltaCalzado('ana');
    void store.darVueltaCalzado('ana');
    void store.revisarCalzado('ana');
    store.tocarCalzado('ana', 'rojas');
    expect(mockAcomodar.darVuelta).toHaveBeenCalledTimes(1);
    expect(mockAcomodar.revisar).toHaveBeenCalledTimes(1);
    expect(paso()).toEqual({ tipo: 'dando-vuelta', van: 0, total: 3 });
  });

  it('sin ninguna marcada no cambia ninguna foto, pero anota que no las quiere', async () => {
    await conPropuesta();
    for (const { id } of [verdes, rojas, botas]) store.tocarCalzado('ana', id);
    void store.darVueltaCalzado('ana');
    expect(pedido()).toEqual({ marcadas: [], desmarcadas: ['verdes', 'rojas', 'botas'] });
    await terminarVuelta([]);
    expect(paso()).toEqual({ tipo: 'terminada', dadas: 0, fallaron: [], faltan: 0 });
    expect(mockNotifyDataChanged).not.toHaveBeenCalled();
  });

  it('si alguna falla, se reintentan solo esas y se suman a las que ya salieron', async () => {
    await conPropuesta();
    void store.darVueltaCalzado('ana');
    await terminarVuelta(['verdes'], ['rojas', 'botas']);
    expect(paso()).toMatchObject({ tipo: 'terminada', dadas: 1, fallaron: [rojas, botas] });
    void store.darVueltaCalzado('ana');
    expect(pedido()).toEqual({ marcadas: ['rojas', 'botas'], desmarcadas: [] });
    await terminarVuelta(['rojas', 'botas']);
    expect(paso()).toEqual({ tipo: 'terminada', dadas: 3, fallaron: [], faltan: 0 });
  });

  it('el resultado se olvida al cerrar Perfil, y las que fallaron se vuelven a ofrecer', async () => {
    const cerrar = await conPropuesta();
    void store.darVueltaCalzado('ana');
    await terminarVuelta(['verdes'], ['rojas', 'botas']);
    cerrar();
    expect(paso()).toMatchObject({ tipo: 'revisada', prendas: [rojas, botas], desmarcadas: new Set() });
    const cerrarOtraVez = store.subscribeCalzado('ana', () => undefined);
    void store.darVueltaCalzado('ana');
    await terminarVuelta(['rojas', 'botas']);
    cerrarOtraVez();
    expect(paso()).toEqual({ tipo: 'nada' });
  });
});

describe('dos cuentas', () => {
  it('al cambiar de cuenta la revisión se corta, y la otra no ve nada', async () => {
    void store.revisarCalzado('ana');
    entrar('ana'); // se renovó la sesión: es la misma
    expect(mockSigue()).toBe(true);
    entrar('beto');
    expect(mockSigue()).toBe(false);
    expect(paso('beto')).toEqual({ tipo: 'nada' });
    await terminarRevision({ motivo: 'cortado', paraDarVuelta: [verdes], faltan: 2 });
    expect(paso('ana')).toEqual({ tipo: 'nada' });
    expect(paso('beto')).toEqual({ tipo: 'nada' });
    expect(mockSesion).toBeNull(); // dejó de escuchar
  });

  it('si cambia mientras se dan vuelta, no actualiza las pantallas de la otra', async () => {
    await conPropuesta();
    void store.darVueltaCalzado('ana');
    entrar(null);
    await terminarVuelta(['verdes', 'rojas', 'botas']);
    expect(paso('ana')).toEqual({ tipo: 'nada' });
    expect(mockNotifyDataChanged).not.toHaveBeenCalled();
  });
});
