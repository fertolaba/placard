import type { Referente } from '../../domain/entities/Referente';
import { ReferentesError } from '../../domain/repositories/ReferenteCatalogRepository';

// La base en memoria detrás del contenedor, con una lista por cuenta.
let mockCuenta = 'ana';
let mockBase: Record<string, Referente[]> = {};
let mockFalla: Error | null = null;
let mockCatalogo: Referente[] = [];
const mockResponder = async (cambiar?: (lista: Referente[]) => Referente[]) => {
  if (mockFalla) throw mockFalla;
  if (cambiar) mockBase[mockCuenta] = cambiar(mockBase[mockCuenta] ?? []);
  return [...(mockBase[mockCuenta] ?? [])];
};
jest.mock('../../core/di/container', () => ({
  container: {
    getMisReferentes: { execute: jest.fn(() => mockResponder()) },
    agregarReferente: {
      execute: jest.fn((id: string) => mockResponder((lista) => [...mockCatalogo.filter((r) => r.id === id), ...lista])),
    },
    quitarReferente: { execute: jest.fn((id: string) => mockResponder((lista) => lista.filter((r) => r.id !== id))) },
  },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const store = require('./misReferentes') as typeof import('./misReferentes');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { container } = require('../../core/di/container') as typeof import('../../core/di/container');

function referente(id: string): Referente {
  return {
    id,
    nombre: id,
    iniciales: id,
    colorAvatar: '#26262B',
    colorTarjeta: '#26262B',
    estilo: 'Streetwear',
    etiquetas: [],
    resumen: '',
    claves: [],
    paleta: ['#26262B'],
    prendasClave: [],
    destacado: false,
    generadaConIA: true,
  };
}

const [uno, dos] = [referente('Q1'), referente('Q2')];
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const ids = () => store.misReferentesSnapshot().map(({ id }) => id);
const resumenes = () => store.misReferentesSnapshot().map(({ resumen }) => resumen);
const abrir = () => store.subscribeMisReferentes(() => undefined); // como Inspiración abierta

let cerrar: () => void = () => undefined;
beforeEach(async () => {
  jest.clearAllMocks();
  mockCuenta = 'ana';
  mockBase = {};
  mockFalla = null;
  mockCatalogo = [uno, dos];
  cerrar = abrir();
  await flush();
});
afterEach(() => cerrar());

describe('mis referentes', () => {
  it('agregar se ve al instante, primero en la lista, y queda en la base', async () => {
    await store.agregarMiReferente(uno);
    const escritura = store.agregarMiReferente(dos);
    expect(ids()).toEqual(['Q2', 'Q1']);

    expect(await escritura).toBeNull();
    expect(ids()).toEqual(['Q2', 'Q1']);
    expect(mockBase.ana.map(({ id }) => id)).toEqual(['Q2', 'Q1']);
  });

  it('quitar lo saca de la lista y de la base', async () => {
    await store.agregarMiReferente(uno);
    await store.agregarMiReferente(dos);
    const escritura = store.quitarMiReferente('Q2');
    expect(ids()).toEqual(['Q1']);

    expect(await escritura).toBeNull();
    expect(ids()).toEqual(['Q1']);
    expect(mockBase.ana.map(({ id }) => id)).toEqual(['Q1']);
  });

  it('avisa a las pantallas abiertas, y agregar dos veces no lo repite', async () => {
    const pantalla = jest.fn();
    const salir = store.subscribeMisReferentes(pantalla);
    await store.agregarMiReferente(uno);
    await store.agregarMiReferente(uno);
    salir();

    expect(pantalla).toHaveBeenCalled();
    expect(ids()).toEqual(['Q1']);
    expect(container.agregarReferente.execute).toHaveBeenCalledTimes(1);
  });

  it('si no se pudo agregar, vuelve atrás y dice por qué, aunque tampoco se pueda releer', async () => {
    await store.agregarMiReferente(uno);
    mockFalla = new ReferentesError('sin-conexion');

    expect(await store.agregarMiReferente(dos)).toBe('sin-conexion');
    await flush();
    expect(ids()).toEqual(['Q1']);
  });

  it('si no se pudo quitar, vuelve a aparecer', async () => {
    await store.agregarMiReferente(uno);
    mockFalla = new Error('se cortó');

    const escritura = store.quitarMiReferente('Q1');
    expect(ids()).toEqual([]);
    expect(await escritura).toBe('error');
    await flush();
    expect(ids()).toEqual(['Q1']);
  });

  it('agregar y quitar seguido termina como lo último que se tocó', async () => {
    const escrituras = [store.agregarMiReferente(uno), store.quitarMiReferente('Q1'), store.agregarMiReferente(uno)];
    expect(ids()).toEqual(['Q1']);
    await Promise.all(escrituras);
    expect(ids()).toEqual(['Q1']);
    expect(mockBase.ana.map(({ id }) => id)).toEqual(['Q1']);
  });

  it('otra cuenta no ve los de la anterior', async () => {
    await store.agregarMiReferente(uno);
    cerrar(); // se cerró la sesión: no queda ninguna pantalla abierta
    expect(ids()).toEqual([]);

    mockCuenta = 'beto';
    cerrar = abrir();
    expect(ids()).toEqual([]);
    await flush();
    expect(ids()).toEqual([]);
  });

  it('si entra otra cuenta sin cerrar las pantallas, la lista arranca de cero', async () => {
    await store.agregarMiReferente(uno);
    mockCuenta = 'beto';
    const salir = store.subscribeMisReferentes(() => undefined, 'beto');
    expect(ids()).toEqual([]);
    await flush();
    expect(ids()).toEqual([]);
    salir();
  });

  it('un cambio que quedó en espera no se escribe en la cuenta que entró después', async () => {
    void store.agregarMiReferente(uno);
    void store.agregarMiReferente(dos);
    cerrar();
    mockCuenta = 'beto';
    cerrar = abrir();
    await flush();
    await flush();

    expect(mockBase.beto).toBeUndefined();
    expect(ids()).toEqual([]);
  });

  it('la ficha rehecha actualiza "mis referentes" sin escribir nada', async () => {
    await store.agregarMiReferente(uno);
    await store.agregarMiReferente(dos);
    jest.clearAllMocks();
    const pantalla = jest.fn();
    const salir = store.subscribeMisReferentes(pantalla);

    store.actualizarMiReferente(null, { ...uno, resumen: 'nuevo' });
    salir();

    expect(pantalla).toHaveBeenCalled();
    expect(ids()).toEqual(['Q2', 'Q1']); // en el mismo lugar
    expect(resumenes()).toEqual(['', 'nuevo']);
    expect(container.agregarReferente.execute).not.toHaveBeenCalled();
  });

  it('la ficha rehecha no suma a alguien que no está en la lista', async () => {
    await store.agregarMiReferente(uno);
    store.actualizarMiReferente(null, { ...dos, resumen: 'nuevo' });
    expect(ids()).toEqual(['Q1']);
  });

  it('la ficha rehecha no pisa un cambio en curso, ni ese cambio trae de vuelta la anterior', async () => {
    await store.agregarMiReferente(uno);
    const agregar = store.agregarMiReferente(dos);
    store.actualizarMiReferente(null, { ...uno, resumen: 'nuevo' });
    expect(ids()).toEqual(['Q2', 'Q1']);
    await agregar; // la base contesta con la ficha de antes
    expect(ids()).toEqual(['Q2', 'Q1']);
    expect(resumenes()).toEqual(['', 'nuevo']);

    // Quitándolo tampoco reaparece; si no se pudo quitar, vuelve ya actualizado.
    mockFalla = new Error('se cortó');
    const quitar = store.quitarMiReferente('Q1');
    store.actualizarMiReferente(null, { ...uno, resumen: 'otro' });
    expect(ids()).toEqual(['Q2']);
    await quitar;
    await flush();
    expect(resumenes()).toEqual(['', 'otro']);
  });

  it('la ficha rehecha no aparece en otra cuenta', async () => {
    mockBase = { ana: [uno], beto: [uno] };
    cerrar();
    const salirAna = store.subscribeMisReferentes(() => undefined, 'ana');
    await flush();
    store.actualizarMiReferente('ana', { ...uno, resumen: 'de ana' });
    expect(resumenes()).toEqual(['de ana']);

    mockCuenta = 'beto';
    const salirBeto = store.subscribeMisReferentes(() => undefined, 'beto');
    await flush();
    expect(resumenes()).toEqual(['']);
    store.actualizarMiReferente('ana', { ...uno, resumen: 'llegó tarde' });
    expect(resumenes()).toEqual(['']);
    salirAna();
    salirBeto();
  });

  it('si no se pueden leer no molesta, y se vuelven a pedir al volver a Inspiración', async () => {
    cerrar();
    mockBase = { ana: [uno] };
    mockFalla = new ReferentesError('sin-conexion');
    cerrar = abrir();
    await flush();
    expect(ids()).toEqual([]);

    mockFalla = null;
    store.reintentarMisReferentes();
    await flush();
    expect(ids()).toEqual(['Q1']);

    jest.clearAllMocks();
    store.reintentarMisReferentes(); // ya están: no se piden de nuevo
    expect(container.getMisReferentes.execute).not.toHaveBeenCalled();
  });
});
