import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { guardadoConEstasPrendas } from '../../domain/services/outfitsPropios';
import type { PedidoDeOutfitPropio } from '../../domain/usecases/GuardarOutfitPropio';
import { SAVE_ERROR_MESSAGE, saveDeckDecision, savedFromDeck } from '../outfits/deckSave';

// Repositorio en memoria detrás del contenedor: así se prueba la cadena real mazo → estado compartido → caso de uso.
let mockStored: SavedOutfit[] = [];
let mockFailWrites = false;
let mockHold: Promise<void> | null = null; // deja la escritura de un propio a mitad de camino
let mockOtraCuenta: SavedOutfit[] | null = null; // lo que se lee después de entrar con otra cuenta
let mockIds = 0;
const mockGuardarPropio = async (pedido: PedidoDeOutfitPropio) => {
  const { GuardarOutfitPropio } = jest.requireActual<typeof import('../../domain/usecases/GuardarOutfitPropio')>(
    '../../domain/usecases/GuardarOutfitPropio',
  );
  const repository = {
    getAll: async () => [...mockStored],
    setAll: async (outfits: SavedOutfit[]) => {
      await mockHold;
      if (mockFailWrites) throw new Error('disco lleno');
      mockStored = outfits;
    },
  };
  return new GuardarOutfitPropio(repository, () => String(++mockIds), () => new Date('2026-12-31T12:00:00Z')).execute(pedido);
};
jest.mock('../../core/di/container', () => ({
  container: {
    getSavedOutfits: { execute: jest.fn(async () => [...(mockOtraCuenta ?? mockStored)]) },
    guardarOutfitPropio: { execute: (pedido: PedidoDeOutfitPropio) => mockGuardarPropio(pedido) },
    toggleSavedOutfit: {
      execute: jest.fn(async (outfit: SavedOutfit, position = 0) => {
        if (mockFailWrites) throw new Error('disco lleno');
        mockStored = mockStored.some((item) => item.id === outfit.id)
          ? mockStored.filter((item) => item.id !== outfit.id)
          : [...mockStored.slice(0, position), outfit, ...mockStored.slice(position)];
        return [...mockStored];
      }),
    },
  },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const store = require('./savedOutfits') as typeof import('./savedOutfits');

function garment(id: string, category: GarmentCategory): Garment {
  return {
    id,
    name: id,
    category,
    colorHex: '#26262B',
    colorName: id,
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
  };
}

function deckOutfit(id: string): Outfit {
  const garments = [garment(`${id}-arriba`, 'arriba'), garment(`${id}-abajo`, 'abajo'), garment(`${id}-calzado`, 'calzado')];
  return {
    id: garments.map((item) => item.id).join('-'),
    garments,
    matchPercent: 90,
    title: `Look ${id}`,
    summary: '',
    description: '',
    explanation: { description: '' } as Outfit['explanation'],
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const isSaved = (garmentIds: readonly string[]) => guardadoConEstasPrendas(store.savedOutfitsSnapshot(), garmentIds) !== null; // como Outfits

let unsubscribe: () => void = () => undefined;
beforeEach(async () => {
  mockStored = [];
  mockFailWrites = false;
  mockHold = null;
  mockOtraCuenta = null;
  mockIds = 0;
  unsubscribe = store.subscribeSavedOutfits(() => undefined); // como la pantalla Outfits abierta
  await flush();
});
afterEach(() => {
  unsubscribe();
  jest.restoreAllMocks();
});

describe('mazo por color → Guardados', () => {
  it('el corazón guarda el outfit con arriba, abajo y calzado, y sube el contador', async () => {
    const outfit = deckOutfit('a');
    // El corazón llama a fly(1) y la carta decide 'save', igual que al deslizar.
    const result = await saveDeckDecision(outfit, 'save', isSaved, store.toggleSavedOutfit);

    expect(result).toBe('saved');
    expect(store.savedOutfitsSnapshot()).toHaveLength(1);
    expect(store.savedOutfitsSnapshot()[0].garmentIds).toEqual(['a-arriba', 'a-abajo', 'a-calzado']);
    expect(mockStored).toEqual([savedFromDeck(outfit)]);
  });

  it('deslizar a la derecha hace lo mismo, y dos outfits quedan los dos guardados', async () => {
    await saveDeckDecision(deckOutfit('a'), 'save', isSaved, store.toggleSavedOutfit);
    const result = await saveDeckDecision(deckOutfit('b'), 'save', isSaved, store.toggleSavedOutfit);

    expect(result).toBe('saved');
    expect(store.savedOutfitsSnapshot().map((item) => item.title)).toEqual(['Look b', 'Look a']);
    expect(mockStored).toHaveLength(2);
  });

  it('deslizar a la izquierda no guarda, y uno ya guardado no se quita desde el mazo', async () => {
    const outfit = deckOutfit('a');
    expect(await saveDeckDecision(outfit, 'skip', isSaved, store.toggleSavedOutfit)).toBe('skipped');
    await saveDeckDecision(outfit, 'save', isSaved, store.toggleSavedOutfit);
    expect(await saveDeckDecision(outfit, 'save', isSaved, store.toggleSavedOutfit)).toBe('already');
    expect(store.savedOutfitsSnapshot()).toHaveLength(1);
  });

  it('si el repositorio falla, avisa, loguea el error real y vuelve a lo guardado sin romperse', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockFailWrites = true;

    const result = await saveDeckDecision(deckOutfit('a'), 'save', isSaved, store.toggleSavedOutfit);
    await flush();

    expect(result).toBe('failed');
    expect(SAVE_ERROR_MESSAGE).toBe('No se pudo guardar el outfit. Probá de nuevo.');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('No se pudo guardar'), expect.any(Error));
    expect(store.savedOutfitsSnapshot()).toHaveLength(0);
  });

  it('si la pantalla se vuelve a montar mientras se guarda, el outfit sigue apareciendo', async () => {
    void store.toggleSavedOutfit(savedFromDeck(deckOutfit('a')));
    unsubscribe(); // por ejemplo, la pestaña se desmonta y se vuelve a montar
    unsubscribe = store.subscribeSavedOutfits(() => undefined);
    await flush();
    await flush();

    expect(store.savedOutfitsSnapshot()).toHaveLength(1);
  });
});

describe('outfits armados a mano', () => {
  const pedido: PedidoDeOutfitPropio = { garmentIds: ['a-arriba', 'a-abajo', 'a-calzado'], nombre: 'Para el sábado' };
  const propio = { id: 'propio-1', garmentIds: pedido.garmentIds, styleId: null, title: 'Para el sábado', propioDesde: '2026-12-31T12:00:00.000Z' };
  const deOtraCuenta: SavedOutfit = { id: 'x', garmentIds: ['x-arriba', 'x-abajo'], styleId: null, title: 'De otra cuenta' };

  /** Frena la escritura hasta llamar a lo que devuelve. */
  const frenar = () => {
    let seguir: () => void = () => undefined;
    mockHold = new Promise((resolve) => (seguir = resolve));
    return () => seguir();
  };

  it('se guarda y se ve en la lista', async () => {
    expect(await store.guardarOutfitPropio(pedido)).toEqual({ estado: 'guardado', outfit: propio });
    expect(store.savedOutfitsSnapshot()).toEqual([propio]);
    expect(mockStored).toEqual([propio]);
  });

  it('dos toques seguidos guardan uno solo, y el segundo lo encuentra', async () => {
    const [primero, segundo] = await Promise.all([store.guardarOutfitPropio(pedido), store.guardarOutfitPropio(pedido)]);
    expect(primero).toEqual({ estado: 'guardado', outfit: propio });
    expect(segundo).toEqual({ estado: 'ya-estaba', outfit: propio });
    expect(mockStored).toEqual([propio]);
    expect(store.savedOutfitsSnapshot()).toEqual([propio]);
  });

  it('el corazón del mazo y "Armar", uno atrás del otro, tampoco lo duplican', async () => {
    const guardando = store.toggleSavedOutfit(savedFromDeck(deckOutfit('a')));
    const resultado = await store.guardarOutfitPropio({ ...pedido, garmentIds: [...pedido.garmentIds].reverse() });
    await guardando;
    expect(resultado).toEqual({ estado: 'ya-estaba', outfit: savedFromDeck(deckOutfit('a')) });
    expect(mockStored).toEqual([savedFromDeck(deckOutfit('a'))]);
  });

  it('el mazo dice que ya estaba, y no lo guarda de nuevo ni lo quita', async () => {
    await store.guardarOutfitPropio(pedido);
    expect(await saveDeckDecision(deckOutfit('a'), 'save', isSaved, store.toggleSavedOutfit)).toBe('already');
    expect(mockStored).toEqual([propio]);
  });

  it('editar cambia ese outfit en su lugar, sin crear otro', async () => {
    await store.guardarOutfitPropio(pedido);
    await store.toggleSavedOutfit(savedFromDeck(deckOutfit('b')));
    const resultado = await store.guardarOutfitPropio({ id: 'propio-1', garmentIds: ['a-arriba', 'c-abajo'], nombre: 'Otro' });
    expect(resultado).toMatchObject({ estado: 'guardado', outfit: { id: 'propio-1', title: 'Otro', garmentIds: ['a-arriba', 'c-abajo'] } });
    expect(store.savedOutfitsSnapshot().map(({ title }) => title)).toEqual(['Look b', 'Otro']);
  });

  it('si falla la escritura avisa y queda lo que estaba guardado', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await store.guardarOutfitPropio(pedido);
    mockFailWrites = true;
    expect(await store.guardarOutfitPropio({ id: 'propio-1', garmentIds: ['z'], nombre: 'Otro' })).toEqual({ estado: 'error' });
    await flush();
    expect(log).toHaveBeenCalledTimes(1);
    expect(store.savedOutfitsSnapshot()).toEqual([propio]);

    mockFailWrites = false; // la cola no se traba
    expect(await store.guardarOutfitPropio({ garmentIds: ['z'], nombre: 'Otro' })).toMatchObject({ estado: 'guardado' });
  });

  it('si cambia la cuenta a mitad de camino, la nueva no ve lo de la anterior', async () => {
    const seguir = frenar();
    const guardando = store.guardarOutfitPropio(pedido);
    await flush();
    unsubscribe(); // se cerró la sesión
    const vistas: (readonly SavedOutfit[])[] = [];
    unsubscribe = store.subscribeSavedOutfits(() => vistas.push(store.savedOutfitsSnapshot()));
    mockOtraCuenta = [deOtraCuenta];
    seguir();
    await guardando;
    await flush();
    expect(vistas.flat()).not.toContainEqual(propio);
    expect(store.savedOutfitsSnapshot()).toEqual([deOtraCuenta]);
  });

  it('sin pantallas suscriptas guarda igual, no repite lo escrito y no deja nada a la vista', async () => {
    unsubscribe();
    mockStored = [savedFromDeck(deckOutfit('a'))];
    expect(await store.guardarOutfitPropio(pedido)).toMatchObject({ estado: 'ya-estaba', outfit: { title: 'Look a' } });
    expect(await store.guardarOutfitPropio({ ...pedido, garmentIds: ['b-arriba', 'b-abajo'] })).toMatchObject({ estado: 'guardado' });
    expect(mockStored).toHaveLength(2);
    expect(store.savedOutfitsSnapshot()).toEqual([]);
  });

  it('si la primera pantalla aparece mientras se guarda, muestra lo que lee su cuenta', async () => {
    unsubscribe();
    const seguir = frenar();
    const guardando = store.guardarOutfitPropio(pedido);
    const vistas: (readonly SavedOutfit[])[] = [];
    unsubscribe = store.subscribeSavedOutfits(() => vistas.push(store.savedOutfitsSnapshot()));
    mockOtraCuenta = [deOtraCuenta];
    seguir();
    await guardando;
    await flush();
    expect(vistas.flat()).not.toContainEqual(propio);
    expect(store.savedOutfitsSnapshot()).toEqual([deOtraCuenta]);
  });

  it('"Deshacer" lo repone completo y en su lugar', async () => {
    await store.guardarOutfitPropio(pedido);
    await store.toggleSavedOutfit(savedFromDeck(deckOutfit('b')));
    await store.toggleSavedOutfit(propio as SavedOutfit);
    expect(mockStored).toHaveLength(1);
    await store.restoreSavedOutfit(propio as SavedOutfit, 1);
    expect(mockStored).toEqual([savedFromDeck(deckOutfit('b')), propio]);
    expect(store.savedOutfitsSnapshot()).toEqual(mockStored);
  });

  it('"Deshacer" no repite una combinación que se volvió a armar, pero sí repone si queda solo una variante', async () => {
    await store.guardarOutfitPropio(pedido);
    await store.toggleSavedOutfit(propio as SavedOutfit);
    await store.guardarOutfitPropio(pedido); // la misma, de nuevo: queda con otro id
    await store.restoreSavedOutfit(propio as SavedOutfit, 0);
    expect(mockStored.map(({ id }) => id)).toEqual(['propio-2']);

    await store.toggleSavedOutfit(mockStored[0]);
    await store.toggleSavedOutfit({ id: 'variante', garmentIds: [...pedido.garmentIds], styleId: 'old-money' });
    await store.restoreSavedOutfit(propio as SavedOutfit, 0);
    expect(mockStored.map(({ id }) => id)).toEqual(['propio-1', 'variante']);
  });
});
