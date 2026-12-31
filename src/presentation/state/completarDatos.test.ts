import type { AuthUser } from '../../domain/entities/AuthUser';
import type { AvanceDeCompletar, ResultadoDeCompletar } from '../../domain/usecases/CompletarDatosDePrendas';

// El caso de uso, con una compuerta por prenda: el test decide cuándo termina de mirarse cada una.
let mockPendientes = 0;
let mockFallaAlContar = false;
let mockSoltar: (() => void) | null = null;
let mockMotivoAlMirar: 'saturada' | 'falla' | null = null;
let mockSesion: ((user: AuthUser | null) => void) | null = null;

const mockCompletar = {
  pendientes: jest.fn(async () => {
    if (mockFallaAlContar) throw new Error('sin internet');
    return mockPendientes;
  }),
  execute: jest.fn(async ({ sigue, onAvance }: { sigue: () => boolean; onAvance: (avance: AvanceDeCompletar) => void }): Promise<ResultadoDeCompletar> => {
    const total = mockPendientes;
    onAvance({ van: 0, total });
    for (let van = 1; van <= total; van += 1) {
      if (!sigue()) return { motivo: 'cortado', completadas: van - 1, faltan: mockPendientes };
      await new Promise<void>((resolve) => (mockSoltar = resolve));
      if (mockMotivoAlMirar) return { motivo: mockMotivoAlMirar, completadas: van - 1, faltan: mockPendientes };
      mockPendientes -= 1;
      onAvance({ van, total });
    }
    return { motivo: 'listo', completadas: total, faltan: 0 };
  }),
};
jest.mock('../../core/di/container', () => ({
  container: {
    completarDatosDePrendas: mockCompletar,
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

let store: typeof import('./completarDatos');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const estado = (cuenta = 'ana') => store.completarSnapshot(cuenta);
const entrar = (id: string | null) => mockSesion?.(id === null ? null : ({ id } as AuthUser));

/** Termina de mirarse la prenda en curso. */
async function mirarUna(): Promise<void> {
  mockSoltar?.();
  await flush();
}

/** Con Perfil abierto y las pendientes contadas. */
async function abrirPerfil(cuenta = 'ana', listener = () => undefined as void): Promise<() => void> {
  const cerrar = store.subscribeCompletar(cuenta, listener);
  await store.contarPendientes(cuenta);
  return cerrar;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPendientes = 3;
  mockFallaAlContar = false;
  mockSoltar = null;
  mockMotivoAlMirar = null;
  mockSesion = null;
  jest.resetModules(); // cada test arranca con la app recién abierta
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  store = require('./completarDatos') as typeof store;
});

describe('cuántas faltan', () => {
  it('se vuelven a contar cuando cambian las prendas', async () => {
    await abrirPerfil();
    expect(estado().faltan).toBe(3);
    mockPendientes = 2;
    await store.contarPendientes('ana');
    expect(estado().faltan).toBe(2);
  });

  it('si no se pueden contar, no se sabe', async () => {
    mockFallaAlContar = true;
    await abrirPerfil();
    expect(estado()).toEqual({ faltan: null, enCurso: null, resultado: null });
  });

  it('una cuenta que llega tarde no pisa a la última', async () => {
    let contestar: (cuantas: number) => void = () => undefined;
    mockCompletar.pendientes.mockImplementationOnce(() => new Promise((resolve) => (contestar = resolve)));
    const vieja = store.contarPendientes('ana');
    await store.contarPendientes('ana');
    contestar(18);
    await vieja;
    expect(estado().faltan).toBe(3);
  });
});

describe('una vuelta', () => {
  it('avanza de a una y avisa que cambiaron las prendas una sola vez, al final', async () => {
    const listener = jest.fn();
    await abrirPerfil('ana', listener);
    void store.completarDatos('ana');
    expect(estado().enCurso).toEqual({ van: 0, total: 3, cortando: false });
    await mirarUna();
    expect(estado().enCurso).toEqual({ van: 1, total: 3, cortando: false });
    await mirarUna();
    expect(mockNotifyDataChanged).not.toHaveBeenCalled();
    await mirarUna();
    expect(estado()).toEqual({ faltan: 0, enCurso: null, resultado: { motivo: 'listo', completadas: 3, faltan: 0 } });
    expect(mockNotifyDataChanged).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalled();
  });

  it('un segundo toque no empieza otra, y mientras tanto no se cuenta', async () => {
    await abrirPerfil();
    void store.completarDatos('ana');
    void store.completarDatos('ana');
    await store.contarPendientes('ana');
    expect(mockCompletar.execute).toHaveBeenCalledTimes(1);
    expect(mockCompletar.pendientes).toHaveBeenCalledTimes(1);
  });

  it('sigue aunque se cierre Perfil: al volver se ve por dónde va y cómo terminó', async () => {
    const cerrar = await abrirPerfil();
    void store.completarDatos('ana');
    cerrar();
    await mirarUna();
    const cerrarOtraVez = await abrirPerfil();
    expect(estado().enCurso).toMatchObject({ van: 1, total: 3 });
    cerrarOtraVez();
    await mirarUna();
    await mirarUna();
    const cerrarUltima = await abrirPerfil();
    expect(estado().resultado).toMatchObject({ motivo: 'listo' });
    cerrarUltima(); // ya se vio
    expect(estado().resultado).toBeNull();
  });
});

describe('cortar y seguir', () => {
  it('termina la prenda en curso, para, y la próxima vuelta sigue con las que quedaron', async () => {
    await abrirPerfil();
    void store.completarDatos('ana');
    await mirarUna();
    store.cortarCompletar('ana');
    expect(estado().enCurso).toEqual({ van: 1, total: 3, cortando: true });
    await mirarUna();
    expect(estado()).toEqual({ faltan: 1, enCurso: null, resultado: { motivo: 'cortado', completadas: 2, faltan: 1 } });
    expect(mockNotifyDataChanged).toHaveBeenCalledTimes(1);

    void store.completarDatos('ana');
    expect(estado()).toMatchObject({ enCurso: { van: 0, total: 1, cortando: false }, resultado: null });
    await mirarUna();
    expect(estado().resultado).toMatchObject({ motivo: 'listo', completadas: 1 });
  });

  it.each(['saturada', 'falla'] as const)('"%s" sin completar ninguna no avisa que cambiaron las prendas, y se puede reintentar', async (motivo) => {
    await abrirPerfil();
    mockMotivoAlMirar = motivo;
    void store.completarDatos('ana');
    await mirarUna();
    expect(estado()).toEqual({ faltan: 3, enCurso: null, resultado: { motivo, completadas: 0, faltan: 3 } });
    expect(mockNotifyDataChanged).not.toHaveBeenCalled();
    void store.completarDatos('ana');
    expect(estado().enCurso).not.toBeNull();
  });
});

describe('dos cuentas', () => {
  it('al cambiar de cuenta se corta, y la otra no ve nada de esa vuelta', async () => {
    await abrirPerfil();
    void store.completarDatos('ana');
    await mirarUna();
    entrar('ana'); // se renovó la sesión: es la misma
    expect(estado().enCurso?.cortando).toBe(false);
    entrar('beto');
    expect(estado().enCurso?.cortando).toBe(true);
    expect(estado('beto')).toEqual({ faltan: null, enCurso: null, resultado: null });
    await mirarUna();
    expect(estado()).toMatchObject({ enCurso: null, resultado: null });
    expect(estado('beto')).toEqual({ faltan: null, enCurso: null, resultado: null });
    expect(mockNotifyDataChanged).not.toHaveBeenCalled();
    expect(mockSesion).toBeNull(); // dejó de escuchar
  });

  it('cerrar la sesión también la corta', async () => {
    await abrirPerfil();
    void store.completarDatos('ana');
    entrar(null);
    await mirarUna();
    expect(estado()).toMatchObject({ enCurso: null, resultado: null });
  });
});
