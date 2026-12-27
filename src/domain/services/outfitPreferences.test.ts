import type { Garment, GarmentCategory } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import type { FeedbackValue, OutfitFeedback } from '../entities/OutfitFeedback';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { OutfitFeedbackRepository } from '../repositories/OutfitFeedbackRepository';
import { FEEDBACK_READ_TIMEOUT_MS, SuggestOutfits } from '../usecases/SuggestOutfits';
import { evaluateOutfitCoherence } from './outfitCoherence';
import {
  buildPreferences,
  DISLIKE_EXCLUSION_DAYS,
  diversify,
  DIVERSITY_RUN,
  FEEDBACK_HALF_LIFE_DAYS,
  feedbackFromOutfit,
  feedbackWeight,
  isExcluded,
  lookGarmentIds,
  MAX_PREFERENCE_BONUS,
  outfitKey,
  PAIR_PENALTY_CAP,
  preferenceAdjustment,
  TASTE_CAP,
} from './outfitPreferences';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-03T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

function garment(id: string, name: string, category: GarmentCategory, colorHex: string, extra: Partial<Garment> = {}): Garment {
  return {
    id,
    name,
    category,
    colorHex,
    colorName: name,
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}

const remeraBlanca = garment('remera-blanca', 'Remera blanca', 'arriba', '#EDEAE4', { corte: 'regular' });
const buzoGris = garment('buzo-gris', 'Buzo gris', 'arriba', '#8A8D91', { corte: 'regular' });
const jean = garment('jean', 'Jean azul', 'abajo', '#5B7AA0', { corte: 'straight' });
const pantalonNegro = garment('pantalon-negro', 'Pantalón negro', 'abajo', '#26262B', { corte: 'straight' });
const jeanGris = garment('jean-gris', 'Jean gris oscuro', 'abajo', '#55555B', { corte: 'straight' });
const cargoBeige = garment('cargo-beige', 'Cargo beige', 'abajo', '#D8C8A8', { corte: 'straight' });
const zapatillasBlancas = garment('zapas-blancas', 'Zapatillas blancas', 'calzado', '#F2F2F2', { calzadoTipo: 'baja' });
const zapatillasNegras = garment('zapas-negras', 'Zapatillas negras', 'calzado', '#26262B', { calzadoTipo: 'baja' });
// El caso de conflicto duro de siempre: una prenda técnica con una clásica.
const camperaTech = garment('campera-tech', 'Campera tech negra', 'arriba', '#1A1A1D', { corte: 'ajustado' });
const sastrero = garment('sastrero', 'Pantalón sastrero', 'abajo', '#8E8A84', { classic: true, corte: 'straight' });
const joggerTech = garment('jogger-tech', 'Jogger tech negro', 'abajo', '#1A1A1D', { corte: 'skinny' });

let nextId = 0;
/** Un swipe sobre estas prendas, hecho hace `days` días. */
function swipe(value: FeedbackValue, garments: Garment[], days: number, extra: Partial<OutfitFeedback> = {}): OutfitFeedback {
  const garmentIds = lookGarmentIds(garments);
  nextId += 1;
  return {
    id: `evento-${nextId}`,
    outfitKey: outfitKey(garmentIds),
    garmentIds,
    paletteRule: null,
    sharedStyleId: null,
    value,
    createdAt: daysAgo(days),
    ...extra,
  };
}

const repeat = <T>(times: number, make: () => T): T[] => Array.from({ length: times }, make);

function suggest(wardrobe: Garment[], history: OutfitFeedback[] | (() => Promise<OutfitFeedback[]>) = [], limit = 30) {
  const feedback: OutfitFeedbackRepository = {
    add: async () => undefined,
    remove: async () => undefined,
    listRecent: typeof history === 'function' ? history : async () => history,
  };
  return new SuggestOutfits({ getAll: async () => wardrobe } as unknown as GarmentRepository, feedback, () => NOW).execute(limit);
}

const ids = (outfit: Outfit) => outfit.garments.map((item) => item.id);
const keyOf = (outfit: Outfit) => outfitKey(ids(outfit));

describe('outfitKey', () => {
  it('es la misma sin importar el orden de las prendas, y con o sin calzado son combinaciones distintas', () => {
    expect(outfitKey(['remera', 'jean', 'zapas'])).toBe(outfitKey(['zapas', 'remera', 'jean']));
    expect(outfitKey(['remera', 'jean'])).not.toBe(outfitKey(['remera', 'jean', 'zapas']));
    expect(outfitKey(['b-2', 'a-1'])).toBe('a-1|b-2');
  });

  it('el evento de un swipe guarda los ids en orden arriba, abajo y calzado, la regla de paleta y el estilo en común', async () => {
    const [outfit] = await suggest([zapatillasBlancas, jean, remeraBlanca]);
    const event = feedbackFromOutfit(outfit, 'dislike', 'id-1', NOW);
    expect(event.garmentIds).toEqual(['remera-blanca', 'jean', 'zapas-blancas']);
    expect(event.outfitKey).toBe(outfitKey(['remera-blanca', 'jean', 'zapas-blancas']));
    expect(event.paletteRule).toBe(outfit.explanation.rule);
    expect(event.sharedStyleId).toBe(outfit.sharedStyleId ?? null);
  });
});

describe('decaimiento', () => {
  it('un swipe pesa la mitad cada 30 días', () => {
    expect(feedbackWeight(NOW, NOW)).toBe(1);
    expect(feedbackWeight(daysAgo(FEEDBACK_HALF_LIFE_DAYS), NOW)).toBeCloseTo(0.5, 5);
    expect(feedbackWeight(daysAgo(2 * FEEDBACK_HALF_LIFE_DAYS), NOW)).toBeCloseTo(0.25, 5);
  });

  it('lo reciente pesa más: el mismo descarte resta más si es de hoy que si es de hace dos meses', async () => {
    const [outfit] = await suggest([remeraBlanca, jean]);
    const recent = preferenceAdjustment(buildPreferences([swipe('dislike', [remeraBlanca, jean, zapatillasNegras], 0)], NOW), outfit);
    const old = preferenceAdjustment(buildPreferences([swipe('dislike', [remeraBlanca, jean, zapatillasNegras], 60)], NOW), outfit);
    expect(recent).toBeLessThan(old);
    expect(old).toBeLessThan(0);
  });
});

describe('combinación exacta descartada', () => {
  it(`no vuelve a aparecer por ${DISLIKE_EXCLUSION_DAYS} días; después, sí`, () => {
    const combo = [remeraBlanca, jean, zapatillasBlancas];
    const outfit = { garments: combo } as Outfit;
    expect(isExcluded(buildPreferences([swipe('dislike', combo, DISLIKE_EXCLUSION_DAYS - 1)], NOW), outfit)).toBe(true);
    expect(isExcluded(buildPreferences([swipe('dislike', combo, DISLIKE_EXCLUSION_DAYS + 1)], NOW), outfit)).toBe(false);
    // Si después se guardó (por ejemplo, desde otro teléfono), manda el último swipe.
    expect(isExcluded(buildPreferences([swipe('dislike', combo, 3), swipe('like', combo, 1)], NOW), outfit)).toBe(false);
  });

  it('remera blanca + jean + zapatillas blancas descartada hace 13 días: no aparece, y el par sale sin calzado', async () => {
    const wardrobe = [remeraBlanca, jean, zapatillasBlancas];
    expect((await suggest(wardrobe)).map(ids)).toEqual([['remera-blanca', 'jean', 'zapas-blancas']]);
    const outfits = await suggest(wardrobe, [swipe('dislike', wardrobe, 13)]);
    expect(outfits.map(ids)).toEqual([['remera-blanca', 'jean']]);
  });

  it('la misma combinación descartada hace 15 días vuelve a aparecer', async () => {
    const wardrobe = [remeraBlanca, jean, zapatillasBlancas];
    const outfits = await suggest(wardrobe, [swipe('dislike', wardrobe, 15)]);
    expect(outfits.map(ids)).toEqual([['remera-blanca', 'jean', 'zapas-blancas']]);
  });

  it('si la descartada era la del mejor calzado, el par arriba + abajo sale con el siguiente calzado válido', async () => {
    const wardrobe = [remeraBlanca, jean, zapatillasBlancas, zapatillasNegras];
    const [best] = await suggest(wardrobe);
    const outfits = await suggest(wardrobe, [swipe('dislike', best.garments, 1)]);
    expect(outfits).toHaveLength(1);
    expect(keyOf(outfits[0])).not.toBe(keyOf(best));
    expect(ids(outfits[0]).slice(0, 2)).toEqual(['remera-blanca', 'jean']);
    expect(outfits[0].garments).toHaveLength(3); // con el otro calzado, no sin calzado
  });
});

describe('pares descartados juntos', () => {
  const wardrobe = [remeraBlanca, buzoGris, jean, pantalonNegro, zapatillasBlancas];
  const pairOf = (outfit: Outfit) => ids(outfit).slice(0, 2).join('+');

  it('remera blanca + jean descartados varias veces: bajan en el orden, pero no desaparecen', async () => {
    const before = await suggest(wardrobe);
    const first = pairOf(before[0]);
    const [top, bottom] = before[0].garments;
    // Descartados hace 20 días (ya no excluidos) y con calzados distintos: lo que pesa es el par.
    const history = [swipe('dislike', [top, bottom, zapatillasBlancas], 20), swipe('dislike', [top, bottom], 20), swipe('dislike', [top, bottom, zapatillasNegras], 2)];
    const after = await suggest(wardrobe, history);
    expect(after.map(pairOf)).toContain(first);
    expect(after.map(pairOf).indexOf(first)).toBeGreaterThan(0);
    expect(after).toHaveLength(before.length);
  });

  it('con muchísimos descartes el par sigue apareciendo: la penalización tiene tope', async () => {
    const before = await suggest(wardrobe);
    const [top, bottom] = before[0].garments;
    const history = repeat(200, () => swipe('dislike', [top, bottom], 20));
    const after = await suggest(wardrobe, history);
    expect(after.map(pairOf)).toContain(pairOf(before[0]));
    const preferences = buildPreferences(history, NOW);
    const penalized = after.find((outfit) => pairOf(outfit) === pairOf(before[0]))!;
    expect(preferenceAdjustment(preferences, penalized)).toBeGreaterThanOrEqual(-(PAIR_PENALTY_CAP + 2 * TASTE_CAP));
  });

  it('el % match que se muestra es el de color y coherencia: el aprendizaje no lo cambia', async () => {
    const before = await suggest(wardrobe);
    const [top, bottom] = before[0].garments;
    const after = await suggest(wardrobe, repeat(5, () => swipe('dislike', [top, bottom], 20)));
    const matchOf = (outfits: Outfit[]) => new Map(outfits.map((outfit) => [outfit.id, outfit.matchPercent]));
    expect(matchOf(after)).toEqual(matchOf(before));
  });
});

describe('bonificaciones', () => {
  it('campera tech + pantalón sastrero: ni cien guardados con su regla y su estilo la vuelven válida', async () => {
    expect(evaluateOutfitCoherence(camperaTech, sastrero, zapatillasNegras).hardConflict).toBe(true);
    const wardrobe = [camperaTech, sastrero, joggerTech, zapatillasNegras];
    const [valid] = await suggest(wardrobe);
    const likes = [
      ...repeat(50, () => swipe('like', [camperaTech, sastrero, zapatillasNegras], 0, { paletteRule: valid.explanation.rule, sharedStyleId: 'techwear' })),
      ...repeat(50, () => swipe('like', [camperaTech, sastrero], 0, { paletteRule: valid.explanation.rule, sharedStyleId: 'techwear' })),
    ];
    const outfits = await suggest(wardrobe, likes);
    expect(outfits.some((outfit) => ids(outfit).includes('campera-tech') && ids(outfit).includes('sastrero'))).toBe(false);
    expect(outfits.map(ids)).toContainEqual(ids(valid)); // la campera tech con el jogger sigue
  });

  it('la bonificación es leve: por más guardados, nunca suma más de MAX_PREFERENCE_BONUS', async () => {
    const [outfit] = await suggest([remeraBlanca, jean, zapatillasBlancas]);
    const likes = repeat(100, () =>
      swipe('like', [buzoGris, pantalonNegro], 0, { paletteRule: outfit.explanation.rule, sharedStyleId: outfit.sharedStyleId ?? 'streetwear' }),
    );
    expect(preferenceAdjustment(buildPreferences(likes, NOW), outfit)).toBe(Math.min(MAX_PREFERENCE_BONUS, 2 * TASTE_CAP));
  });

  it('un descarte de la misma regla y estilo resta poco y con tope', async () => {
    const [outfit] = await suggest([remeraBlanca, jean, zapatillasBlancas]);
    const dislikes = repeat(100, () =>
      swipe('dislike', [buzoGris, pantalonNegro], 0, { paletteRule: outfit.explanation.rule, sharedStyleId: outfit.sharedStyleId ?? 'streetwear' }),
    );
    expect(preferenceAdjustment(buildPreferences(dislikes, NOW), outfit)).toBeGreaterThanOrEqual(-2 * TASTE_CAP);
  });
});

describe('diversidad', () => {
  const look = (top: Garment, bottom: Garment) => ({ garments: [top, bottom] });

  it(`nunca más de ${DIVERSITY_RUN} ideas seguidas con la misma prenda de arriba`, () => {
    const ranked = [look(remeraBlanca, jean), look(remeraBlanca, pantalonNegro), look(remeraBlanca, jeanGris), look(buzoGris, jean)];
    expect(diversify(ranked).map((item) => item.garments.map((g) => g.id).join('+'))).toEqual([
      'remera-blanca+jean',
      'remera-blanca+pantalon-negro',
      'buzo-gris+jean',
      'remera-blanca+jean-gris',
    ]);
  });

  it('con una sola prenda de arriba no puede cumplirse: respeta el orden y no saca ideas', () => {
    const ranked = [look(remeraBlanca, jean), look(remeraBlanca, pantalonNegro), look(remeraBlanca, jeanGris)];
    expect(diversify(ranked)).toEqual(ranked);
  });

  it('el mazo con dos remeras y cuatro pantalones no muestra la misma prenda tres veces seguidas', async () => {
    const outfits = await suggest([remeraBlanca, buzoGris, jean, pantalonNegro, jeanGris, cargoBeige, zapatillasBlancas]);
    expect(outfits.length).toBeGreaterThan(DIVERSITY_RUN);
    for (let i = DIVERSITY_RUN; i < outfits.length; i++) {
      const window = outfits.slice(i - DIVERSITY_RUN, i + 1);
      for (const slot of [0, 1]) expect(new Set(window.map((outfit) => outfit.garments[slot].id)).size).toBeGreaterThan(1);
    }
  });
});

describe('si no se pueden leer los swipes', () => {
  const wardrobe = [remeraBlanca, buzoGris, jean, pantalonNegro, zapatillasBlancas];

  it('el mazo sale igual que sin aprendizaje', async () => {
    const failing = () => Promise.reject(new Error('relation "public.outfit_feedback" does not exist'));
    expect((await suggest(wardrobe, failing)).map(ids)).toEqual((await suggest(wardrobe)).map(ids));
  });

  it('con la red colgada, el mazo no espera más que FEEDBACK_READ_TIMEOUT_MS', async () => {
    const expected = (await suggest(wardrobe)).map(ids);
    jest.useFakeTimers();
    try {
      const pending = suggest(wardrobe, () => new Promise<OutfitFeedback[]>(() => undefined));
      await jest.advanceTimersByTimeAsync(FEEDBACK_READ_TIMEOUT_MS);
      expect((await pending).map(ids)).toEqual(expected);
    } finally {
      jest.useRealTimers();
    }
  });
});
