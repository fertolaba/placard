import type { AuthUser } from '../../domain/entities/AuthUser';
import type { Garment } from '../../domain/entities/Garment';
import type { ModeloEnLaFicha, ModeloPuesto, ResultadoDePedir } from '../../domain/usecases/ReconocerCalzado';
import type { AvisoGeneral } from './avisosDeTodaLaApp';

const calzado = (id: string, name = 'Zapatilla') => ({ id, name, category: 'calzado', photoRef: `foto-${id}` }) as Garment;
const puesto = (id: string, name: string): ModeloPuesto => ({ prenda: calzado(id, name), anterior: 'Zapatilla' });
const DE_LA_IA = { nombreAMano: false, modelo: null };

// Lo que tarda espera a que el test diga cómo termina.
const mockTerminar = new Map<string, (resultado: ModeloPuesto | null) => void>();
let mockTerminarDePedir: (resultado: ResultadoDePedir) => void = () => undefined;
let mockEnLaFicha: ModeloEnLaFicha;
let mockSesion: ((user: AuthUser | null) => void) | null = null;
const mockReconocer = {
  alGuardar: jest.fn(({ id }: Garment) => new Promise<ModeloPuesto | null>((resolve) => mockTerminar.set(id, resolve))),
  enLaFicha: jest.fn(async () => mockEnLaFicha),
  pedir: jest.fn(() => new Promise<ResultadoDePedir>((resolve) => (mockTerminarDePedir = resolve))),
  decirQueSi: jest.fn(async ({ id }: Garment, nombre: string): Promise<Garment | null> => calzado(id, nombre)),
  decirQueNo: jest.fn(async () => undefined),
  deshacer: jest.fn(async ({ prenda, anterior }: ModeloPuesto): Promise<Garment | null> => calzado(prenda.id, anterior)),
};
jest.mock('../../core/di/container', () => ({
  container: {
    reconocerCalzado: mockReconocer,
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
jest.mock('./dataVersion', () => ({ notifyDataChanged: () => mockNotifyDataChanged() }));
const mockAvisos: AvisoGeneral[] = [];
jest.mock('./avisosDeTodaLaApp', () => ({
  avisarEnTodaLaApp: (aviso: AvisoGeneral) => mockAvisos.push(aviso) - 1,
  cambiarAviso: (id: number, aviso: AvisoGeneral) => void (mockAvisos[id] = aviso),
}));

let store: typeof import('./modeloDeCalzado');
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const textos = () => mockAvisos.map(({ texto }) => texto);

beforeEach(() => {
  jest.clearAllMocks();
  mockAvisos.length = 0;
  mockTerminar.clear();
  mockEnLaFicha = { pregunta: null, sePuedePedir: true };
  jest.resetModules(); // cada test arranca con la app recién abierta
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  store = require('./modeloDeCalzado') as typeof store;
});

describe('después de guardar', () => {
  /** Termina la búsqueda con el nombre encontrado. */
  async function reconocida(id = 'uno', nombre = 'Nike SB Dunk Low Rodeo') {
    const nombres: string[] = [];
    store.escucharNombre(id, (cual) => nombres.push(cual));
    void store.reconocerAlGuardar('ana', calzado(id), DE_LA_IA);
    mockTerminar.get(id)?.(puesto(id, nombre));
    await flush();
    return nombres;
  }

  it('avisa, y se enteran la ficha y las demás pantallas', async () => {
    const nombres = await reconocida();
    expect(textos()).toEqual(['La reconocimos: Nike SB Dunk Low Rodeo']);
    expect(nombres).toEqual(['Nike SB Dunk Low Rodeo']);
    expect(mockNotifyDataChanged).toHaveBeenCalledTimes(1);
    expect(mockSesion).toBeNull(); // no quedó escuchando
  });

  it('sin resultado no dice nada', async () => {
    void store.reconocerAlGuardar('ana', calzado('uno'), DE_LA_IA);
    mockTerminar.get('uno')?.(null);
    await flush();
    expect(textos()).toEqual([]);
    expect(mockNotifyDataChanged).not.toHaveBeenCalled();
  });

  it('varias a la vez se avisan en el orden en que se reconocen', async () => {
    for (const id of ['uno', 'dos', 'tres']) void store.reconocerAlGuardar('ana', calzado(id), DE_LA_IA);
    for (const id of ['dos', 'uno', 'tres']) mockTerminar.get(id)?.(puesto(id, `Nike ${id}`));
    await flush();
    expect(textos()).toEqual(['La reconocimos: Nike dos', 'La reconocimos: Nike uno', 'La reconocimos: Nike tres']);
  });

  it('si mientras tanto cambió la cuenta, no se avisa ni se cambia nada', async () => {
    void store.reconocerAlGuardar('ana', calzado('uno'), DE_LA_IA);
    mockSesion?.({ id: 'beto' } as AuthUser);
    mockTerminar.get('uno')?.(puesto('uno', 'Nike SB Dunk Low Rodeo'));
    await flush();
    expect(textos()).toEqual([]);
    expect(mockNotifyDataChanged).not.toHaveBeenCalled();
  });

  it('"Deshacer" vuelve al de antes: dos toques seguidos hacen uno', async () => {
    const nombres = await reconocida();
    const { accion } = mockAvisos[0];
    accion?.onPress();
    accion?.onPress();
    expect(mockAvisos).toEqual([{ texto: 'Deshaciendo…', fijo: true }]);
    await flush();
    expect(mockReconocer.deshacer.mock.calls).toEqual([[puesto('uno', 'Nike SB Dunk Low Rodeo')]]);
    expect(nombres).toEqual(['Nike SB Dunk Low Rodeo', 'Zapatilla']);
    expect(mockAvisos).toEqual([{ texto: 'Listo, quedó como estaba' }]);

    mockEnLaFicha = { pregunta: 'Nike SB Dunk Low Rodeo', sePuedePedir: false }; // la base no llegó a anotarlo
    await store.mirarModelo(calzado('uno'));
    expect(store.modeloSnapshot('uno').pregunta).toBeNull();
  });

  it('si no se pudo deshacer lo dice, y se puede volver a tocar', async () => {
    mockReconocer.deshacer.mockRejectedValueOnce(new Error('sin conexión'));
    await reconocida();
    mockAvisos[0].accion?.onPress();
    await flush();
    expect(mockAvisos[0]).toMatchObject({ texto: 'No pudimos deshacerlo', accion: { label: 'Deshacer' } });
    mockAvisos[0].accion?.onPress();
    await flush();
    expect(textos()).toEqual(['Listo, quedó como estaba']);
  });

  it('si la persona ya le había puesto otro nombre, "Deshacer" no lo toca', async () => {
    mockReconocer.deshacer.mockResolvedValueOnce(null);
    const nombres = await reconocida();
    mockAvisos[0].accion?.onPress();
    await flush();
    expect(nombres).toHaveLength(1);
    expect(textos()).toEqual(['Esa prenda ya cambió']);
  });
});

describe('"Reconocer modelo"', () => {
  it('no se puede pedir dos veces, tampoco mientras se busca sola', async () => {
    void store.pedirModelo(calzado('uno'));
    await expect(store.pedirModelo(calzado('uno'))).resolves.toBeNull();
    void store.reconocerAlGuardar('ana', calzado('dos'), DE_LA_IA);
    await expect(store.pedirModelo(calzado('dos'))).resolves.toBeNull();
    expect(mockReconocer.pedir).toHaveBeenCalledTimes(1);
  });

  it.each<[ResultadoDePedir, string | null, boolean]>([
    [{ tipo: 'pregunta', nombre: 'Nike SB Dunk Low Rodeo' }, 'Nike SB Dunk Low Rodeo', false],
    [{ tipo: 'nada' }, null, false],
    [{ tipo: 'ya-lo-dice' }, null, false],
    [{ tipo: 'falla', motivo: 'limite' }, null, true],
    [{ tipo: 'falla', motivo: 'error' }, null, true],
    [{ tipo: 'falla', motivo: 'no-disponible' }, null, false],
  ])('%j: pregunta %s, se puede volver a pedir: %s', async (resultado, pregunta, sePuedePedir) => {
    const pedido = store.pedirModelo(calzado('uno'));
    expect(store.modeloSnapshot('uno').buscando).toBe('pedida');
    mockTerminarDePedir(resultado);
    await expect(pedido).resolves.toEqual(resultado);
    expect(store.modeloSnapshot('uno')).toMatchObject({ pregunta, sePuedePedir, buscando: null });
  });

  it('lo que se leyó antes de pedirlo no tapa la búsqueda', async () => {
    const lectura = store.mirarModelo(calzado('uno'));
    void store.pedirModelo(calzado('uno'));
    await lectura;
    expect(store.modeloSnapshot('uno')).toMatchObject({ buscando: 'pedida', sePuedePedir: false });
  });
});

describe('la pregunta', () => {
  beforeEach(async () => {
    mockEnLaFicha = { pregunta: 'Nike SB Dunk Low Rodeo', sePuedePedir: false };
    await store.mirarModelo(calzado('uno'));
  });

  it('Sí: dos toques seguidos hacen uno, y no vuelve', async () => {
    const [primero, segundo] = [store.decirQueSi(calzado('uno')), store.decirQueSi(calzado('uno'))];
    await expect(Promise.all([primero, segundo])).resolves.toEqual(['cambiada', null]);
    expect(mockReconocer.decirQueSi.mock.calls).toEqual([[calzado('uno'), 'Nike SB Dunk Low Rodeo']]);
    await store.mirarModelo(calzado('uno'));
    expect(store.modeloSnapshot('uno').pregunta).toBeNull();
  });

  it('Sí, pero no se pudo: queda para probar de nuevo', async () => {
    mockReconocer.decirQueSi.mockRejectedValueOnce(new Error('sin conexión'));
    await expect(store.decirQueSi(calzado('uno'))).resolves.toBe('falla');
    expect(store.modeloSnapshot('uno')).toMatchObject({ pregunta: 'Nike SB Dunk Low Rodeo', respondiendo: false });
  });

  it('No: se va en el momento y no vuelve al reabrir la ficha', async () => {
    store.decirQueNo('uno');
    expect(store.modeloSnapshot('uno').pregunta).toBeNull();
    await store.mirarModelo(calzado('uno'));
    expect(store.modeloSnapshot('uno').pregunta).toBeNull();
    expect(mockReconocer.decirQueNo.mock.calls).toEqual([['uno']]);
  });
});
