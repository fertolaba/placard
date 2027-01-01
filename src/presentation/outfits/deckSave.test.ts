import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { bermudaNegra, blancas, cincoAccesorios, verde } from '../../domain/testing/catorcePrendas';
import { saveDeckDecision } from './deckSave';

const outfit: Outfit = {
  id: 'idea',
  garments: [verde, bermudaNegra, blancas],
  matchPercent: 90,
  title: 'Verde con neutros',
  summary: '',
  description: '',
  explanation: { description: '' } as Outfit['explanation'],
};
const guardado = { id: 'idea', garmentIds: ['verde', 'bermuda-negra', 'z-blancas'], styleId: null, title: 'Verde con neutros' };

it('guarda los accesorios que se ven, aparte de la ropa; sin ninguno, queda como siempre', async () => {
  const save = jest.fn(async (_: SavedOutfit) => true);
  await saveDeckDecision(outfit, 'save', () => false, save, cincoAccesorios.slice(0, 2));
  await saveDeckDecision(outfit, 'save', () => false, save);
  expect(save.mock.calls).toEqual([[{ ...guardado, accesorioIds: ['a-gorra', 'a-lentes'] }], [guardado]]);
  expect(save.mock.calls[1][0]).not.toHaveProperty('accesorioIds');
});
