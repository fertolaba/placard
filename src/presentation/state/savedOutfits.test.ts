import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { SAVE_ERROR_MESSAGE, saveDeckDecision, savedFromDeck } from '../outfits/deckSave';

// Repositorio en memoria detrás del contenedor: así se prueba la cadena real mazo → estado compartido → caso de uso.
let mockStored: SavedOutfit[] = [];
let mockFailWrites = false;
jest.mock('../../core/di/container', () => ({
  container: {
    getSavedOutfits: { execute: jest.fn(async () => [...mockStored]) },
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
const isSaved = (id: string) => store.savedOutfitsSnapshot().some((item) => item.id === id);

let unsubscribe: () => void = () => undefined;
beforeEach(async () => {
  mockStored = [];
  mockFailWrites = false;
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
