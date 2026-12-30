import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ResultadoReferente } from '../../domain/entities/Referente';
import { MAX_RECIENTES } from '../../domain/entities/ReferenteReciente';
import { AgregarReciente, BorrarRecientes, GetRecientes, QuitarReciente } from '../../domain/usecases/Recientes';
import { AsyncStorageAccountLocalData } from '../storage/AsyncStorageAccountLocalData';
import { AsyncStorageRecientesRepository } from './AsyncStorageRecientesRepository';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const persona = (id: string): ResultadoReferente => ({ id, nombre: `Persona ${id}`, ocupacion: 'cantante', fotoUrl: null });

/** El buscador de una cuenta, como lo arma el container. */
function cuenta(userId: string) {
  const repository = new AsyncStorageRecientesRepository(async () => userId);
  const get = new GetRecientes(repository);
  return {
    agregar: new AgregarReciente(repository),
    quitar: new QuitarReciente(repository),
    borrar: new BorrarRecientes(repository),
    get,
    ids: async () => (await get.execute()).map(({ id }) => id),
  };
}

const guardar = (userId: string, valor: string) => AsyncStorage.setItem(`placard.referentesRecientes.${userId}`, valor);

beforeEach(() => AsyncStorage.clear());

describe('los referentes recientes', () => {
  it('no se repiten: volver a abrir uno lo pasa adelante', async () => {
    const ana = cuenta('ana');
    for (const id of ['Q1', 'Q2', 'Q3', 'Q1']) await ana.agregar.execute(persona(id));
    await expect(ana.ids()).resolves.toEqual(['Q1', 'Q3', 'Q2']);
  });

  it('son 10 como máximo, el más nuevo primero', async () => {
    const ana = cuenta('ana');
    for (let i = 1; i <= MAX_RECIENTES + 2; i++) await ana.agregar.execute(persona(`Q${i}`));
    await expect(ana.ids()).resolves.toEqual(['Q12', 'Q11', 'Q10', 'Q9', 'Q8', 'Q7', 'Q6', 'Q5', 'Q4', 'Q3']);
  });

  it('no se mezclan entre cuentas', async () => {
    const [ana, beto] = [cuenta('ana'), cuenta('beto')];
    await ana.agregar.execute(persona('Q1'));
    await expect(beto.ids()).resolves.toEqual([]);
    await beto.agregar.execute(persona('Q2'));
    await beto.borrar.execute();
    await expect(ana.ids()).resolves.toEqual(['Q1']);
  });

  it('se borra uno o todos', async () => {
    const ana = cuenta('ana');
    for (const id of ['Q1', 'Q2', 'Q3']) await ana.agregar.execute(persona(id));
    await ana.quitar.execute('Q2');
    await expect(ana.ids()).resolves.toEqual(['Q3', 'Q1']);
    await ana.borrar.execute();
    await expect(ana.ids()).resolves.toEqual([]);
  });

  it('de un resultado del buscador se guardan solo los 4 datos de su fila', async () => {
    const delBuscador: ResultadoReferente = { ...persona('drake'), wikidataId: 'Q33240' };
    await cuenta('ana').agregar.execute(delBuscador);
    await expect(AsyncStorage.getItem('placard.referentesRecientes.ana').then((raw) => JSON.parse(raw!))).resolves.toEqual([
      { id: 'drake', nombre: 'Persona drake', ocupacion: 'cantante', fotoUrl: null },
    ]);
  });

  it('lo dañado se descarta sin perder el resto, y nunca salen repetidos, de más ni con otros datos', async () => {
    await guardar(
      'ana',
      JSON.stringify([null, 'Q9', { id: 'Q8' }, { ...persona('Q1'), fotoUrl: 5, ocupacion: undefined, wikidataId: 'Q33240' }, persona('Q1'), persona('Q2')]),
    );
    await expect(cuenta('ana').get.execute()).resolves.toEqual([
      { id: 'Q1', nombre: 'Persona Q1', ocupacion: '', fotoUrl: null },
      persona('Q2'),
    ]);

    await guardar('ana', JSON.stringify(Array.from({ length: 15 }, (_, i) => persona(`Q${i + 1}`))));
    await expect(cuenta('ana').ids()).resolves.toHaveLength(MAX_RECIENTES);

    for (const roto of ['{no es json', '{}', 'null']) {
      await guardar('ana', roto);
      await expect(cuenta('ana').ids()).resolves.toEqual([]);
    }
  });

  it('si no se pueden leer, avisa y no pisa lo que había', async () => {
    const ana = cuenta('ana');
    await ana.agregar.execute(persona('Q1'));
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('sin espacio'));
    await expect(ana.agregar.execute(persona('Q2'))).rejects.toThrow('sin espacio');
    await expect(ana.ids()).resolves.toEqual(['Q1']);
  });

  it('se pueden borrar todos aunque no se puedan leer', async () => {
    const ana = cuenta('ana');
    await ana.agregar.execute(persona('Q1'));
    const leer = jest.mocked(AsyncStorage.getItem);
    leer.mockClear();
    leer.mockRejectedValueOnce(new Error('dañado'));
    await expect(ana.borrar.execute()).resolves.toEqual([]);
    expect(leer).not.toHaveBeenCalled();
    await expect(ana.ids()).rejects.toThrow('dañado'); // la lectura que fallaba sigue siendo esa
    await expect(ana.ids()).resolves.toEqual([]);
  });

  it('si la cuenta cambia entre la lectura y la escritura, nada de una termina en la otra', async () => {
    await cuenta('ana').agregar.execute(persona('Q1'));
    await cuenta('beto').agregar.execute(persona('Q2'));
    const sesion = { cuenta: 'ana' };
    const repository = new AsyncStorageRecientesRepository(async () => sesion.cuenta);
    for (const cambiar of [
      () => new AgregarReciente(repository).execute(persona('Q3')),
      () => new QuitarReciente(repository).execute('Q1'),
    ]) {
      sesion.cuenta = 'ana';
      const leer = jest.mocked(AsyncStorage.getItem);
      const normal = leer.getMockImplementation()!;
      leer.mockImplementationOnce(async (key) => {
        const guardado = await normal(key);
        sesion.cuenta = 'beto'; // entra otra persona con la lista de ana ya leída
        return guardado;
      });
      await cambiar();
      expect(sesion.cuenta).toBe('beto');
      await expect(cuenta('beto').ids()).resolves.toEqual(['Q2']);
    }
    await expect(cuenta('ana').ids()).resolves.toEqual(['Q3']);
  });

  it('se borran al eliminar la cuenta; los de otra cuenta quedan', async () => {
    const [ana, beto] = [cuenta('ana'), cuenta('beto')];
    await ana.agregar.execute(persona('Q1'));
    await beto.agregar.execute(persona('Q2'));
    await new AsyncStorageAccountLocalData(async () => 'ana', async () => undefined).clear();
    await expect(ana.ids()).resolves.toEqual([]);
    await expect(beto.ids()).resolves.toEqual(['Q2']);
  });
});
