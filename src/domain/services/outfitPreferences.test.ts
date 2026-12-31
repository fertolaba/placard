import { CATEGORY_ZONE, type Garment, type GarmentCategory } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import type { FeedbackValue, OutfitFeedback } from '../entities/OutfitFeedback';
import type { SavedOutfit } from '../entities/SavedOutfit';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { OutfitFeedbackRepository } from '../repositories/OutfitFeedbackRepository';
import { FEEDBACK_READ_TIMEOUT_MS, looksFor, SuggestOutfits } from '../usecases/SuggestOutfits';
import { evaluateOutfitCoherence } from './outfitCoherence';
import {
  buildPreferences,
  DISLIKE_EXCLUSION_DAYS,
  FEEDBACK_HALF_LIFE_DAYS,
  feedbackFromOutfit,
  feedbackWeight,
  isExcluded,
  likesDePropios,
  lookGarmentIds,
  MAX_PREFERENCE_BONUS,
  NO_PREFERENCES,
  outfitKey,
  PAIR_PENALTY_CAP,
  preferenceAdjustment,
  PROPIO_WEIGHT,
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

describe('outfits armados a mano', () => {
  const pantalonRojo = garment('pantalon-rojo', 'Pantalón rojo', 'abajo', '#C0392B', { corte: 'straight' });
  const remeraVerde = garment('remera-verde', 'Remera verde', 'arriba', '#3E7B4F', { corte: 'regular' });

  /** Un guardado, hecho hace `days` días; con `propio: false`, del mazo. */
  const guardado = (garments: Garment[], days = 0, propio = true): SavedOutfit => ({
    id: `guardado-${outfitKey(garments.map((item) => item.id))}`,
    garmentIds: garments.map((item) => item.id),
    styleId: null,
    ...(propio ? { propioDesde: daysAgo(days).toISOString() } : {}),
  });
  type Lectura<T> = T[] | (() => Promise<T[]>);
  const leer = <T,>(lista: Lectura<T>) => (typeof lista === 'function' ? lista : async () => lista);
  const motor = (wardrobe: Garment[], guardados: Lectura<SavedOutfit>, history: Lectura<OutfitFeedback> = []) =>
    new SuggestOutfits(
      { getAll: async () => wardrobe } as unknown as GarmentRepository,
      { add: async () => undefined, remove: async () => undefined, listRecent: leer(history) },
      () => NOW,
      { getAll: leer(guardados) },
    );
  const mazo = async (...args: Parameters<typeof motor>) => (await motor(...args).execute(30)).map(ids);

  /** Todas las ideas que el mazo puede elegir, antes de repartirlas para que haya variedad. */
  const ideas = (wardrobe: Garment[], guardados: SavedOutfit[]) => {
    const preferences = buildPreferences([], NOW, likesDePropios(guardados, wardrobe));
    const [arribas, abajos, calzados] = (['torso', 'piernas', 'pies'] as const).map((zone) => wardrobe.filter((item) => CATEGORY_ZONE[item.category] === zone));
    return new Set(
      arribas.flatMap((arriba) =>
        abajos.flatMap((abajo) => [...looksFor(arriba, abajo, calzados, preferences)].flatMap((look) => (look ? [outfitKey(look.garments.map((item) => item.id))] : []))),
      ),
    );
  };
  const clave = (...garments: Garment[]) => outfitKey(garments.map((item) => item.id));

  describe('la combinación exacta', () => {
    // La campera tech y el pantalón sastrero chocan por estilo; el jogger va con la campera.
    const wardrobe = [camperaTech, sastrero, joggerTech, zapatillasNegras, zapatillasBlancas];
    const propio = [camperaTech, sastrero, zapatillasNegras];

    it('campera tech + pantalón sastrero + zapatillas negras: sale en el mazo; con otras zapatillas o sin calzado, no', async () => {
      const conSastrero = (looks: string[][]) => looks.filter((look) => look.includes('sastrero'));
      expect(conSastrero(await mazo(wardrobe, []))).toEqual([]);
      expect(conSastrero(await mazo(wardrobe, [guardado(propio)]))).toEqual([['campera-tech', 'sastrero', 'zapas-negras']]);
      expect(ideas(wardrobe, [guardado(propio)])).toEqual(new Set([...ideas(wardrobe, []), clave(...propio)])); // las demás son las mismas
    });

    it('remera verde + pantalón rojo, que chocan por color, también', async () => {
      const colores = [remeraVerde, remeraBlanca, pantalonRojo, jean, zapatillasBlancas, zapatillasNegras];
      const look = (combos: string[][]) => combos.filter((items) => items.includes('remera-verde') && items.includes('pantalon-rojo'));
      expect(look(await mazo(colores, []))).toEqual([]);
      expect(look(await mazo(colores, [guardado([remeraVerde, pantalonRojo])]))).toEqual([['remera-verde', 'pantalon-rojo']]);
    });

    it('un guardado del mazo no tiene ese permiso, y borrar el propio de Guardados se lo quita', async () => {
      const antes = await mazo(wardrobe, []);
      expect(await mazo(wardrobe, [guardado(propio, 0, false)])).toEqual(antes);
      let guardados = [guardado(propio)];
      const elMotor = motor(wardrobe, async () => guardados);
      expect((await elMotor.execute(30)).map(ids)).toContainEqual(ids({ garments: propio } as Outfit));
      guardados = [];
      expect((await elMotor.execute(30)).map(ids)).toEqual(antes);
      expect(await elMotor.preferencias()).toBe(NO_PREFERENCES);
    });

    it('campera tech + jogger tech + botas: el par sigue pudiendo salir sin calzado, como antes', () => {
      const botas = garment('botas', 'Botas negras', 'calzado', '#26262B', { calzadoTipo: 'botita' });
      const conBotas = [camperaTech, joggerTech, botas];
      expect(ideas(conBotas, [])).toEqual(new Set([clave(camperaTech, joggerTech)]));
      expect(ideas(conBotas, [guardado(conBotas)])).toEqual(new Set([clave(camperaTech, joggerTech), clave(...conBotas)]));
    });

    it('armada sin calzado, sale aunque haya calzado que va', async () => {
      const comun = [remeraBlanca, buzoGris, jean, pantalonNegro, zapatillasBlancas, zapatillasNegras];
      const propioSinCalzado = [guardado([remeraBlanca, jean])];
      expect(ideas(comun, propioSinCalzado)).toEqual(new Set([...ideas(comun, []), clave(remeraBlanca, jean)]));
      expect((await mazo(comun, propioSinCalzado)).filter((look) => look.length === 2)).toEqual([['remera-blanca', 'jean']]);
    });

    it('contra un descarte de la misma combinación manda lo último', async () => {
      const sale = async (diasPropio: number, diasDescarte: number) =>
        (await mazo(wardrobe, [guardado(propio, diasPropio)], [swipe('dislike', propio, diasDescarte)])).some((look) => look.includes('sastrero'));
      expect(await sale(5, 2)).toBe(false);
      expect(await sale(2, 5)).toBe(true);
      expect(await sale(200, DISLIKE_EXCLUSION_DAYS + 1)).toBe(true); // el descarte ya venció; el propio, aunque viejo, sigue guardado
    });
  });

  describe('cuánto pesa', () => {
    const look = [remeraBlanca, jean, zapatillasBlancas];

    it(`suma ${PROPIO_WEIGHT} veces lo que un guardado del mazo del mismo día, en pares, regla y estilo`, async () => {
      const [outfit] = await suggest(look);
      for (const days of [0, FEEDBACK_HALF_LIFE_DAYS, 90]) {
        const like = feedbackFromOutfit(outfit, 'like', 'like', daysAgo(days));
        const delMazo = buildPreferences([like], NOW);
        const propio = buildPreferences([], NOW, likesDePropios([guardado(look, days)], look));
        for (const cual of ['pairs', 'rules', 'styles'] as const) {
          const [uno, doble] = [delMazo[cual] as ReadonlyMap<string, number>, propio[cual] as ReadonlyMap<string, number>];
          expect(uno.size).toBeGreaterThan(0);
          expect([...doble.keys()]).toEqual([...uno.keys()]);
          for (const [key, value] of uno) expect(doble.get(key)).toBeCloseTo(PROPIO_WEIGHT * value, 10);
        }
      }
    });

    it('los topes son los mismos, por más que se armen muchos', async () => {
      const [outfit] = await suggest(look);
      const muchos = repeat(50, () => guardado(look));
      expect(preferenceAdjustment(buildPreferences([], NOW, likesDePropios(muchos, look)), outfit)).toBe(Math.min(MAX_PREFERENCE_BONUS, 2 * TASTE_CAP));
    });

    it('si le falta una prenda o ahora es de otra zona no suma nada, y una fecha inválida no rompe', async () => {
      expect(likesDePropios([guardado(look)], [remeraBlanca, jean])).toEqual([]);
      expect(likesDePropios([guardado(look)], [remeraBlanca, { ...jean, category: 'arriba' }, zapatillasBlancas])).toEqual([]);

      const sinFecha = { ...guardado([camperaTech, sastrero]), propioDesde: 'ayer' };
      const wardrobe = [camperaTech, sastrero, zapatillasNegras];
      const { pairs, rules, styles } = await motor(wardrobe, [sinFecha]).preferencias();
      expect([pairs.size, rules.size, styles.size]).toEqual([0, 0, 0]);
      expect(await mazo(wardrobe, [sinFecha])).toEqual([['campera-tech', 'sastrero']]); // sigue guardada: puede salir
    });
  });

  describe('preferencias()', () => {
    const wardrobe = [remeraBlanca, buzoGris, jean, pantalonNegro, zapatillasBlancas];
    const falla = () => Promise.reject(new Error('sin permiso'));

    it('trae los swipes y los propios, lo mismo que usa el mazo', async () => {
      const history = [swipe('dislike', [buzoGris, jean], 2)];
      const guardados = [guardado([remeraBlanca, pantalonNegro], 3), guardado([buzoGris, pantalonNegro], 1, false)];
      expect(await motor(wardrobe, guardados, history).preferencias()).toEqual(
        buildPreferences(history, NOW, likesDePropios(guardados, wardrobe)),
      );
    });

    it('si no se pueden leer los guardados, el mazo y preferencias() siguen con los swipes', async () => {
      const history = [swipe('dislike', [remeraBlanca, jean, zapatillasBlancas], 2)];
      expect(await mazo(wardrobe, falla, history)).toEqual(await mazo(wardrobe, [], history));
      expect(await motor(wardrobe, falla, history).preferencias()).toEqual(buildPreferences(history, NOW));
      expect(await motor(wardrobe, falla, falla).preferencias()).toBe(NO_PREFERENCES);
    });

    it('nunca falla, tampoco si no se pueden leer las prendas', async () => {
      const sinPrendas = new SuggestOutfits({ getAll: falla } as unknown as GarmentRepository);
      expect(await sinPrendas.preferencias()).toBe(NO_PREFERENCES);
      await expect(sinPrendas.execute()).rejects.toThrow('sin permiso');
    });
  });
});
