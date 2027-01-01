import type { Garment } from '../entities/Garment';
import type { SavedOutfit } from '../entities/SavedOutfit';
import { DIECISIETE, PLACARD, SETENTA_Y_UNO } from '../testing/guardados';
import { ESPERA_AL_BORRAR_MS, LimpiarGuardados, PLACARD_CORTADO } from './LimpiarGuardados';

const [remera, , , , , , bermuda] = PLACARD.map(({ id }) => id);
const outfit = (id: string, ...garmentIds: string[]): SavedOutfit => ({ id, garmentIds, styleId: null });

/** Guardados por cuenta y un placard que contesta lo que diga `leer`. */
function montar(lista: readonly SavedOutfit[], { esElDeLaCuenta = true }: { esElDeLaCuenta?: boolean } = {}) {
  const sesion = { cuenta: 'ana' };
  const guardados = new Map([['ana', [...lista]], ['beto', [outfit('de-beto', 'borrada')]]]);
  const leer = jest.fn(async (): Promise<Garment[]> => PLACARD);
  const repository = {
    getAll: async () => [...guardados.get(sesion.cuenta)!],
    quitar: async (cuenta: string, sobra: (uno: SavedOutfit) => boolean) => {
      const antes = guardados.get(cuenta)!;
      guardados.set(cuenta, antes.filter((uno) => !sobra(uno)));
      return guardados.get(cuenta)!.length < antes.length;
    },
  };
  const caso = new LimpiarGuardados(repository, { getAll: leer }, async () => sesion.cuenta, esElDeLaCuenta);
  const ids = (cuenta = 'ana') => guardados.get(cuenta)!.map(({ id }) => id);
  return { caso, sesion, guardados, leer, ids };
}
const idsDe = (resultado: { outfits: readonly SavedOutfit[] } | null) => resultado?.outfits.map(({ id }) => id) ?? null;

describe('los que se quedaron sin ninguna prenda', () => {
  it('de 71 son 54, y quitarlos deja los otros 17 iguales y en su orden', async () => {
    const { caso, guardados } = montar(SETENTA_Y_UNO);
    const sobran = (await caso.sinPrendas())!;
    expect(sobran).toMatchObject({ cuenta: 'ana' });
    expect(sobran.outfits).toHaveLength(54);
    await expect(caso.quitar(sobran)).resolves.toBe(true);
    expect(guardados.get('ana')).toEqual(DIECISIETE);
    await expect(caso.quitar(sobran)).resolves.toBe(false);
  });

  it('un placard vacío, sin error, no alcanza para decidir: puede ser una sesión vencida', async () => {
    const { caso, leer } = montar(SETENTA_Y_UNO);
    leer.mockResolvedValue([]);
    await expect(caso.sinPrendas()).resolves.toBeNull();
  });

  it('con un placard tan grande que puede venir cortado, tampoco', async () => {
    const { caso, leer } = montar(SETENTA_Y_UNO);
    const muchas = (cuantas: number) => Array.from({ length: cuantas }, (_, i) => ({ ...PLACARD[0], id: `prenda-${i}` }));
    leer.mockResolvedValue(muchas(PLACARD_CORTADO));
    await expect(caso.sinPrendas()).resolves.toBeNull();
    leer.mockResolvedValue(muchas(PLACARD_CORTADO - 1));
    await expect(caso.sinPrendas()).resolves.not.toBeNull();
  });

  it('con un error de red lanza, y no dice cuáles', async () => {
    const { caso, leer } = montar(SETENTA_Y_UNO);
    leer.mockRejectedValue(new Error('sin conexión'));
    await expect(caso.sinPrendas()).rejects.toThrow('sin conexión');
  });

  it('si la cuenta cambia mientras se lee el placard, no hay nada para borrar', async () => {
    const { caso, leer, sesion } = montar(SETENTA_Y_UNO);
    leer.mockImplementation(async () => {
      sesion.cuenta = 'beto';
      return PLACARD;
    });
    await expect(caso.sinPrendas()).resolves.toBeNull();
  });

  it('con las prendas de prueba no borra nada, ni las lee', async () => {
    const { caso, leer } = montar(SETENTA_Y_UNO, { esElDeLaCuenta: false });
    await expect(caso.sinPrendas()).resolves.toBeNull();
    expect(leer).not.toHaveBeenCalled();
  });

  it('uno guardado, o editado, mientras se leía queda: su prenda puede ser más nueva que esa lectura', async () => {
    const { caso, leer, guardados, ids } = montar([outfit('editado', 'borrada'), outfit('viejo', 'borrada', 'otra'), outfit('queda', remera)]);
    leer.mockImplementation(async () => {
      guardados.set('ana', [outfit('nuevo', 'recien-cargada'), outfit('editado', 'recien-cargada'), ...guardados.get('ana')!.slice(1)]);
      return PLACARD;
    });
    const sobran = (await caso.sinPrendas())!;
    expect(idsDe(sobran)).toEqual(['editado', 'viejo']);
    await caso.quitar(sobran);
    expect(ids()).toEqual(['nuevo', 'editado', 'queda']);
  });
});

describe('al borrar una prenda', () => {
  const LISTA = [
    outfit('solo-ella', remera),
    outfit('con-una-viva', remera, bermuda),
    outfit('con-una-borrada', remera, 'borrada'),
    outfit('ya-sin-prendas', 'borrada'),
    outfit('sin-ella', bermuda),
  ];

  it('son los que la tenían y se quedan sin ninguna', async () => {
    const { caso } = montar(LISTA);
    expect(idsDe(await caso.alBorrar(remera))).toEqual(['solo-ella', 'con-una-borrada']);
    await expect(caso.alBorrar('otra-que-nadie-usa')).resolves.toBeNull();
  });

  it('si es la última del placard, también', async () => {
    const { caso, leer } = montar(LISTA);
    leer.mockResolvedValue(PLACARD.filter(({ id }) => id === remera));
    expect(idsDe(await caso.alBorrar(remera))).toEqual(['solo-ella', 'con-una-viva', 'con-una-borrada']);
  });

  it('lee el placard solo si algún guardado la tiene con otras, y anda con las prendas del teléfono', async () => {
    const { caso, leer } = montar([LISTA[0], LISTA[4]], { esElDeLaCuenta: false });
    expect(idsDe(await caso.alBorrar(remera))).toEqual(['solo-ella']);
    expect(leer).not.toHaveBeenCalled();
  });

  it('con la red colgada no frena el borrado más que ESPERA_AL_BORRAR_MS', async () => {
    const { caso, leer } = montar(LISTA);
    leer.mockImplementation(() => new Promise(() => undefined));
    jest.useFakeTimers();
    try {
      const pendiente = caso.alBorrar(remera);
      await jest.advanceTimersByTimeAsync(ESPERA_AL_BORRAR_MS);
      expect(idsDe(await pendiente)).toEqual(['solo-ella']);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    ['falla', async () => Promise.reject(new Error('sin conexión'))],
    ['viene vacía', async () => []],
    ['no trae a la que se va a borrar', async () => PLACARD.filter(({ id }) => id !== remera)],
    ['puede venir cortada', async () => Array.from({ length: PLACARD_CORTADO }, (_, i) => ({ ...PLACARD[0], id: i === 0 ? remera : `prenda-${i}` }))],
  ])('si la lectura %s, decide solo los que no tenían otra', async (_, leido) => {
    const { caso, leer } = montar(LISTA);
    leer.mockImplementation(leido);
    expect(idsDe(await caso.alBorrar(remera))).toEqual(['solo-ella']);
  });
});
