import AsyncStorage from '@react-native-async-storage/async-storage';
import { AsyncStorageSavedOutfitRepository } from '../../data/repositories/AsyncStorageSavedOutfitRepository';
import type { Garment } from '../../domain/entities/Garment';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import type { GarmentRepository } from '../../domain/repositories/GarmentRepository';
import { DIECISIETE, INCOMPLETOS, PLACARD, SETENTA_Y_UNO } from '../../domain/testing/guardados';
import { DeleteGarment } from '../../domain/usecases/DeleteGarment';
import { GetSavedOutfits } from '../../domain/usecases/GetSavedOutfits';
import { LimpiarGuardados } from '../../domain/usecases/LimpiarGuardados';
import { ToggleSavedOutfit } from '../../domain/usecases/ToggleSavedOutfit';
import { borrarPrenda, limpiarGuardados, savedOutfitsSnapshot, subscribeSavedOutfits, toggleSavedOutfit } from './savedOutfits';

// La cadena de verdad: estado compartido → casos de uso → lo que queda escrito en el teléfono. Solo el servidor es de mentira.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../core/di/container', () => ({ container: {} })); // se llena en cada test

const outfit = (id: string, ...garmentIds: string[]): SavedOutfit => ({ id, garmentIds, styleId: null });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const escritos = async (cuenta = 'ana'): Promise<SavedOutfit[]> => JSON.parse((await AsyncStorage.getItem(`placard.savedOutfits.${cuenta}`)) ?? '[]');
const idsEscritos = async (cuenta?: string) => (await escritos(cuenta)).map(({ id }) => id);
const aLaVista = () => savedOutfitsSnapshot().map(({ id }) => id);
const [remera, bermuda] = [PLACARD[0].id, PLACARD[6].id];

const sesion = { cuenta: 'ana' };
let placard: Garment[] = [];
/** Lo que contesta el servidor al leer el placard y al borrar. */
const leer = jest.fn<Promise<Garment[]>, []>();
const borrar = jest.fn<Promise<void>, [string]>();
const publicaciones = jest.fn();
let cerrar: () => void = () => undefined;

async function abrir(guardados: readonly SavedOutfit[], { esElDeLaCuenta = true }: { esElDeLaCuenta?: boolean } = {}) {
  await AsyncStorage.setItem('placard.savedOutfits.ana', JSON.stringify(guardados));
  const cuentaActual = async () => sesion.cuenta;
  const repository = new AsyncStorageSavedOutfitRepository(cuentaActual);
  const prendas = {
    getAll: leer,
    getById: async (id: string) => placard.find((prenda) => prenda.id === id) ?? null,
    remove: borrar,
  } as unknown as GarmentRepository;
  Object.assign(jest.requireMock('../../core/di/container').container, {
    getSavedOutfits: new GetSavedOutfits(repository),
    toggleSavedOutfit: new ToggleSavedOutfit(repository),
    limpiarGuardados: new LimpiarGuardados(repository, prendas, cuentaActual, esElDeLaCuenta),
    deleteGarment: new DeleteGarment(prendas, { save: async (uri: string) => uri, remove: async () => undefined } as never),
  });
  cerrar = subscribeSavedOutfits(publicaciones); // como la pantalla Outfits abierta
  await flush();
  publicaciones.mockClear();
  jest.mocked(AsyncStorage.setItem).mockClear();
}
/** Frena la lectura del placard hasta llamar a lo que devuelve. */
function frenar() {
  let seguir: () => void = () => undefined;
  leer.mockImplementationOnce(async () => {
    await new Promise<void>((resolve) => (seguir = resolve));
    return placard;
  });
  return () => seguir();
}

beforeEach(async () => {
  await AsyncStorage.clear();
  sesion.cuenta = 'ana';
  placard = PLACARD;
  leer.mockReset().mockImplementation(async () => placard);
  borrar.mockReset().mockImplementation(async (id) => void (placard = placard.filter((prenda) => prenda.id !== id)));
  publicaciones.mockClear();
});
afterEach(() => cerrar());

describe('la limpieza general', () => {
  it('de 71 con 54 sin prendas quedan los otros 17, en lo escrito y a la vista, con los incompletos', async () => {
    await abrir(SETENTA_Y_UNO);
    await limpiarGuardados();
    await flush();
    await expect(escritos()).resolves.toEqual(DIECISIETE);
    expect(savedOutfitsSnapshot()).toEqual(DIECISIETE);
    expect(aLaVista()).toEqual(expect.arrayContaining(INCOMPLETOS));
  });

  it.each([
    ['error de red', async () => Promise.reject(new Error('sin conexión'))],
    ['placard vacío sin error', async () => []],
  ])('con %s no borra nada ni muestra un error, y con la próxima carga sí', async (_, respuesta) => {
    const error = jest.spyOn(console, 'error');
    await abrir(SETENTA_Y_UNO);
    leer.mockImplementationOnce(respuesta);
    await limpiarGuardados();
    await flush();
    await expect(escritos()).resolves.toEqual(SETENTA_Y_UNO);
    expect(publicaciones).not.toHaveBeenCalled();
    await limpiarGuardados();
    await expect(escritos()).resolves.toHaveLength(17);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('con las prendas de prueba (modo memoria) no limpia', async () => {
    await abrir(SETENTA_Y_UNO, { esElDeLaCuenta: false });
    await limpiarGuardados();
    await expect(escritos()).resolves.toEqual(SETENTA_Y_UNO);
    expect(leer).not.toHaveBeenCalled();
  });

  it('si cambia la cuenta mientras se lee, no borra nada de ninguna de las dos', async () => {
    await abrir(SETENTA_Y_UNO);
    const deBeto = [outfit('b', 'borrada'), ...SETENTA_Y_UNO.slice(0, 3)];
    await AsyncStorage.setItem('placard.savedOutfits.beto', JSON.stringify(deBeto));
    const seguir = frenar();
    const limpiando = limpiarGuardados();
    await flush();
    sesion.cuenta = 'beto';
    seguir();
    await limpiando;
    await expect(escritos('ana')).resolves.toEqual(SETENTA_Y_UNO);
    await expect(escritos('beto')).resolves.toEqual(deBeto);
  });

  it('una red colgada no frena guardar un corazón, y el guardado en el medio se conserva', async () => {
    await abrir([outfit('viejo', 'borrada'), outfit('queda', remera)]);
    const seguir = frenar();
    const limpiando = limpiarGuardados();
    await flush();
    await expect(toggleSavedOutfit(outfit('nuevo', 'recien-cargada'))).resolves.toBe(true);
    await expect(idsEscritos()).resolves.toEqual(['nuevo', 'viejo', 'queda']);
    seguir();
    await limpiando;
    await flush();
    await expect(idsEscritos()).resolves.toEqual(['nuevo', 'queda']);
    expect(aLaVista()).toEqual(['nuevo', 'queda']);
  });

  it('pedida a la vez por las dos pestañas, es una sola', async () => {
    await abrir(SETENTA_Y_UNO);
    await Promise.all([limpiarGuardados(), limpiarGuardados()]);
    expect(leer).toHaveBeenCalledTimes(1);
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  });

  it('sin ninguno para borrar no escribe ni publica', async () => {
    await abrir(DIECISIETE);
    await limpiarGuardados();
    await flush();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(publicaciones).not.toHaveBeenCalled();
  });

  it('si el teléfono no puede escribir, quedan como estaban y la cola sigue andando', async () => {
    await abrir(SETENTA_Y_UNO);
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disco lleno'));
    await limpiarGuardados();
    await flush();
    await expect(escritos()).resolves.toEqual(SETENTA_Y_UNO);
    await expect(toggleSavedOutfit(outfit('nuevo', remera))).resolves.toBe(true);
    await limpiarGuardados();
    await expect(escritos()).resolves.toHaveLength(18);
  });
});

describe('al borrar una prenda', () => {
  const LISTA = [outfit('solo-ella', remera), outfit('con-otra', remera, bermuda), outfit('con-una-borrada', 'borrada', remera), outfit('sin-ella', bermuda)];

  it('se van en el momento los que quedan sin ninguna, y el que conserva otra sigue', async () => {
    await abrir(LISTA);
    await borrarPrenda(remera);
    await flush();
    await expect(idsEscritos()).resolves.toEqual(['con-otra', 'sin-ella']);
    expect(aLaVista()).toEqual(['con-otra', 'sin-ella']);
  });

  it('la última del placard se lleva todos los suyos', async () => {
    placard = [PLACARD[0]];
    await abrir(LISTA.slice(0, 3));
    await borrarPrenda(remera);
    await flush();
    await expect(escritos()).resolves.toEqual([]);
    expect(aLaVista()).toEqual([]);
  });

  it('si el servidor no la pudo borrar, falla y no se toca ningún guardado', async () => {
    await abrir(LISTA);
    borrar.mockRejectedValue(new Error('sin conexión'));
    await expect(borrarPrenda(remera)).rejects.toThrow('sin conexión');
    await flush();
    await expect(escritos()).resolves.toEqual(LISTA);
  });

  it('si no la encontró (por ejemplo, se venció la sesión), tampoco: nadie confirmó que se haya borrado', async () => {
    await abrir(LISTA);
    placard = [];
    await borrarPrenda(remera);
    await flush();
    expect(borrar).not.toHaveBeenCalled();
    await expect(escritos()).resolves.toEqual(LISTA);
  });

  it('si no se pudo leer el placard antes, se borra igual y los dudosos quedan para la limpieza general', async () => {
    await abrir(LISTA);
    leer.mockRejectedValueOnce(new Error('sin conexión'));
    await borrarPrenda(remera);
    await flush();
    expect(placard.map(({ id }) => id)).not.toContain(remera);
    await expect(idsEscritos()).resolves.toEqual(['con-otra', 'con-una-borrada', 'sin-ella']);
    await limpiarGuardados();
    await expect(idsEscritos()).resolves.toEqual(['con-otra', 'sin-ella']);
  });

  it('que no se puedan sacar los guardados no es un error al borrar la prenda', async () => {
    await abrir(LISTA);
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disco lleno'));
    await expect(borrarPrenda(remera)).resolves.toBeUndefined();
    await flush();
    await expect(escritos()).resolves.toEqual(LISTA);
  });

  it('sin Outfits ni Guardados abiertas también se escribe', async () => {
    await abrir(LISTA);
    cerrar();
    await borrarPrenda(remera);
    await flush();
    await expect(idsEscritos()).resolves.toEqual(['con-otra', 'sin-ella']);
    expect(savedOutfitsSnapshot()).toEqual([]);
  });
});
