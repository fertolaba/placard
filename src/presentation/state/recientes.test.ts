import type { ReferenteReciente } from '../../domain/entities/ReferenteReciente';

// El teléfono en memoria detrás del contenedor, con los casos de uso reales: cada cuenta tiene su lista.
let mockCuenta: string | null = 'ana';
let mockTelefono: Record<string, ReferenteReciente[]> = {};
let mockFallaAlLeer = false;
let mockFallaAlEscribir = false;
let mockEspera: Promise<void> | null = null; // demora las respuestas hasta que el test la suelta

jest.mock('../../core/di/container', () => {
  const casos = jest.requireActual('../../domain/usecases/Recientes') as typeof import('../../domain/usecases/Recientes');
  const leer = async (cuenta: string) => {
    const falla = mockFallaAlLeer;
    await mockEspera;
    if (falla) throw new Error('No se pudo leer');
    return [...(mockTelefono[cuenta] ?? [])];
  };
  const escribir = (cuenta: string, lista: ReferenteReciente[]) => {
    if (mockFallaAlEscribir) throw new Error('No se pudo escribir');
    mockTelefono[cuenta] = lista;
  };
  const repository = {
    getAll: jest.fn(async () => leer(mockCuenta ?? '')),
    // Como el de verdad: la cuenta se mira una sola vez.
    actualizar: jest.fn(async (cambio: (lista: readonly ReferenteReciente[]) => ReferenteReciente[]) => {
      const cuenta = mockCuenta ?? '';
      const lista = cambio(await leer(cuenta));
      escribir(cuenta, lista);
      return lista;
    }),
    borrar: jest.fn(async () => escribir(mockCuenta ?? '', [])),
  };
  return {
    container: {
      getSession: { execute: jest.fn(async () => (mockCuenta === null ? null : { id: mockCuenta })) },
      getRecientes: { execute: jest.fn(() => new casos.GetRecientes(repository).execute()) },
      agregarReciente: new casos.AgregarReciente(repository),
      quitarReciente: new casos.QuitarReciente(repository),
      borrarRecientes: new casos.BorrarRecientes(repository),
      buscarReferentes: { execute: jest.fn() },
      getFichaReferente: { execute: jest.fn() },
    },
  };
});

let store: typeof import('./recientes');
let container: (typeof import('../../core/di/container'))['container'];
let abrirFicha: (typeof import('../referentes/abrirFicha'))['abrirFicha'];
let crearBuscador: (typeof import('../referentes/buscador'))['crearBuscador'];

const artista = (id: string): ReferenteReciente => ({ id, nombre: `Artista ${id}`, ocupacion: 'cantante', fotoUrl: `https://fotos/${id}.jpg` });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const buscador = (cuenta: string) => store.subscribeRecientes(cuenta, () => undefined); // como la pantalla abierta
const ids = (cuenta: string) => store.recientesSnapshot(cuenta).lista.map(({ id }) => id);
const guardados = (cuenta: string) => (mockTelefono[cuenta] ?? []).map(({ id }) => id);
const agregar = (cuenta: string, ...cuales: string[]) => cuales.forEach((id) => store.agregarReciente(cuenta, artista(id)));

/** Deja las lecturas en el aire hasta llamar a la función que devuelve. */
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
  mockTelefono = {};
  mockFallaAlLeer = false;
  mockFallaAlEscribir = false;
  mockEspera = null;
  jest.resetModules(); // cada test arranca con la app recién abierta
  /* eslint-disable @typescript-eslint/no-require-imports */
  store = require('./recientes') as typeof import('./recientes');
  ({ container } = require('../../core/di/container') as typeof import('../../core/di/container'));
  ({ abrirFicha } = require('../referentes/abrirFicha') as typeof import('../referentes/abrirFicha'));
  ({ crearBuscador } = require('../referentes/buscador') as typeof import('../referentes/buscador'));
  /* eslint-enable @typescript-eslint/no-require-imports */
});

describe('los recientes del buscador', () => {
  it('se ven al instante, el más nuevo primero y sin repetir, y quedan guardados', async () => {
    buscador('ana');
    await flush();
    agregar('ana', 'Q1', 'Q2', 'drake', 'Q1');
    expect(ids('ana')).toEqual(['Q1', 'drake', 'Q2']);
    await flush();
    expect(ids('ana')).toEqual(['Q1', 'drake', 'Q2']);
    expect(guardados('ana')).toEqual(['Q1', 'drake', 'Q2']);
  });

  it('son 10 como máximo: sale el más viejo', async () => {
    buscador('ana');
    await flush();
    agregar('ana', ...Array.from({ length: 12 }, (_, index) => `Q${index + 1}`));
    const ultimos = ['Q12', 'Q11', 'Q10', 'Q9', 'Q8', 'Q7', 'Q6', 'Q5', 'Q4', 'Q3'];
    expect(ids('ana')).toEqual(ultimos);
    await flush();
    expect(guardados('ana')).toEqual(ultimos);
  });

  it('quitar uno y borrar todos', async () => {
    mockTelefono = { ana: ['Q1', 'Q2', 'Q3'].map(artista) };
    buscador('ana');
    await flush();
    store.quitarReciente('ana', 'Q2');
    expect(ids('ana')).toEqual(['Q1', 'Q3']);
    await flush();
    expect(guardados('ana')).toEqual(['Q1', 'Q3']);

    store.borrarRecientes('ana');
    expect(ids('ana')).toEqual([]);
    await flush();
    expect(guardados('ana')).toEqual([]);
  });

  it('varios cambios seguidos se escriben en el orden en que se hicieron', async () => {
    buscador('ana');
    await flush();
    agregar('ana', 'Q1', 'Q2');
    store.borrarRecientes('ana');
    agregar('ana', 'Q3', 'Q4');
    store.quitarReciente('ana', 'Q3');
    await flush();
    expect(ids('ana')).toEqual(['Q4']);
    expect(guardados('ana')).toEqual(['Q4']);
  });
});

describe('la lectura', () => {
  it('es una sola, aunque se cierre y se vuelva a abrir el buscador', async () => {
    mockTelefono = { ana: [artista('Q1')] };
    const cerrar = buscador('ana');
    expect(store.recientesSnapshot('ana')).toEqual({ lista: [], leyendo: true });
    await flush();
    expect(store.recientesSnapshot('ana')).toEqual({ lista: [artista('Q1')], leyendo: false });

    agregar('ana', 'Q2');
    cerrar(); // lo que estaba por escribirse se escribe igual
    await flush();
    buscador('ana');
    expect(ids('ana')).toEqual(['Q2', 'Q1']); // ya están: se ven desde el primer momento
    await flush();
    expect(container.getRecientes.execute).toHaveBeenCalledTimes(1);
    expect(guardados('ana')).toEqual(['Q2', 'Q1']);
  });

  it('lo que se hace antes de que termine no se pierde ni borra lo que había', async () => {
    mockTelefono = { ana: ['Q1', 'Q2', 'Q3'].map(artista) };
    const soltar = demorar();
    buscador('ana');
    agregar('ana', 'Q4', 'Q3');
    store.quitarReciente('ana', 'Q1');
    expect(ids('ana')).toEqual(['Q3', 'Q4']);
    await soltar();
    expect(ids('ana')).toEqual(['Q3', 'Q4', 'Q2']);
    expect(guardados('ana')).toEqual(['Q3', 'Q4', 'Q2']);
  });

  it('si falla, la lista queda vacía, abrir otro funciona y se prueba de nuevo la próxima vez', async () => {
    mockTelefono = { ana: [artista('Q1')] };
    mockFallaAlLeer = true;
    const cerrar = buscador('ana');
    await flush();
    expect(store.recientesSnapshot('ana')).toEqual({ lista: [], leyendo: false });

    agregar('ana', 'Q2');
    expect(ids('ana')).toEqual(['Q2']);
    await flush();
    expect(guardados('ana')).toEqual(['Q1']); // sin poder leer no se escribe: pisaría lo que había

    cerrar();
    mockFallaAlLeer = false;
    buscador('ana');
    await flush();
    expect(ids('ana')).toEqual(['Q2', 'Q1']);
  });

  it('si no se puede escribir, el buscador sigue igual y lo próximo se escribe', async () => {
    buscador('ana');
    await flush();
    mockFallaAlEscribir = true;
    agregar('ana', 'Q1');
    await flush();
    expect(ids('ana')).toEqual(['Q1']);

    mockFallaAlEscribir = false;
    agregar('ana', 'Q2');
    await flush();
    expect(guardados('ana')).toEqual(['Q2']);
  });
});

describe('cada cuenta ve los suyos', () => {
  it('otra cuenta no ve los de la anterior ni un instante, y al volver están los de cada una', async () => {
    mockTelefono = { beto: [artista('Q9')] };
    const cerrar = buscador('ana');
    await flush();
    agregar('ana', 'Q1');
    await flush();

    mockCuenta = 'beto';
    expect(ids('beto')).toEqual([]); // antes de suscribirse
    cerrar();
    const cerrarBeto = buscador('beto');
    expect(store.recientesSnapshot('beto')).toEqual({ lista: [], leyendo: true });
    await flush();
    expect(ids('beto')).toEqual(['Q9']);
    expect(ids('ana')).toEqual([]);

    mockCuenta = 'ana';
    cerrarBeto();
    buscador('ana');
    await flush();
    expect(ids('ana')).toEqual(['Q1']);
    expect(guardados('beto')).toEqual(['Q9']);
  });

  it('una lectura que llega después de cambiar de cuenta no se ve en la otra', async () => {
    mockTelefono = { ana: [artista('Q1')] };
    const soltar = demorar();
    const cerrar = buscador('ana');
    mockCuenta = 'beto';
    cerrar();
    buscador('beto');
    await soltar();
    expect(store.recientesSnapshot('beto')).toEqual({ lista: [], leyendo: false });
  });

  it('si la sesión cambia antes de que se entere la pantalla, tampoco se cruzan', async () => {
    mockTelefono = { beto: [artista('Q9')] };
    mockCuenta = 'beto';
    buscador('ana'); // la lectura trae los de Beto
    await flush();
    expect(ids('ana')).toEqual([]);
  });

  it('un cambio en espera no se escribe en la cuenta que entró después', async () => {
    const cerrar = buscador('ana');
    await flush();
    agregar('ana', 'Q1', 'Q2');
    store.borrarRecientes('ana');
    mockTelefono = { beto: [artista('Q9')] };
    mockCuenta = 'beto';
    cerrar();
    buscador('beto');
    await flush();
    expect(guardados('beto')).toEqual(['Q9']);
    expect(ids('beto')).toEqual(['Q9']);

    agregar('ana', 'Q3'); // un toque que llega tarde
    await flush();
    expect(ids('beto')).toEqual(['Q9']);
    expect(guardados('beto')).toEqual(['Q9']);
  });
});

describe('abrir un reciente', () => {
  it('va directo a su ficha, lo pone primero y no hace ninguna búsqueda', async () => {
    mockTelefono = { ana: [artista('Q1'), artista('Q2'), { ...artista('drake'), fotoUrl: null }] };
    const busqueda = crearBuscador((texto, signal) => container.buscarReferentes.execute(texto, signal)); // como en la pantalla
    busqueda.suscribir(() => undefined);
    buscador('ana');
    await flush();

    const router = { push: jest.fn() };
    const [, segundo, tercero] = store.recientesSnapshot('ana').lista;
    abrirFicha(router, segundo, (persona) => store.agregarReciente('ana', persona));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/inspiracion/[id]',
      params: { id: 'Q2', nombre: 'Artista Q2', foto: 'https://fotos/Q2.jpg' },
    });
    abrirFicha(router, tercero, (persona) => store.agregarReciente('ana', persona));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/inspiracion/[id]', params: { id: 'drake', nombre: 'Artista drake' } });
    await flush();

    expect(router.push).toHaveBeenCalledTimes(2);
    expect(ids('ana')).toEqual(['drake', 'Q2', 'Q1']);
    expect(guardados('ana')).toEqual(['drake', 'Q2', 'Q1']);
    expect(busqueda.estado().fase).toBe('inicial');
    for (const caso of [container.buscarReferentes, container.getFichaReferente]) {
      expect(caso.execute).not.toHaveBeenCalled();
    }
  });

  it('de un resultado se guarda solo lo necesario para mostrar su fila', async () => {
    buscador('ana');
    await flush();
    const resultado = { ...artista('drake'), wikidataId: 'Q33240' };
    abrirFicha({ push: jest.fn() }, resultado, (persona) => store.agregarReciente('ana', persona));
    await flush();
    expect(mockTelefono.ana).toEqual([artista('drake')]);
  });
});
