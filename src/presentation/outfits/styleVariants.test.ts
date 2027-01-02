import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';
import { GetStyleMatches } from '../../domain/usecases/GetStyleMatches';
import type { GarmentRepository } from '../../domain/repositories/GarmentRepository';
import { colorMatch } from '../../domain/services/outfitExplanation';
import { buildPreferences, feedbackFromOutfit, learnedPoints, likesDePropios, NO_PREFERENCES } from '../../domain/services/outfitPreferences';
import { homeStyle } from '../../domain/services/styleAffinity';
import { coincidenciaWada } from '../../domain/services/wada';
import { azar, placares } from '../../domain/testing/catorcePrendas';
import { finalMatch, rateOutfit, SuggestOutfits } from '../../domain/usecases/SuggestOutfits';
import { buildStyleVariants, styleCoverage, zoneGarments } from './styleVariants';

function garment(id: string, category: GarmentCategory, colorHex: string, sporty = false, extra: Partial<Garment> = {}): Garment {
  return {
    id,
    name: id,
    category,
    colorHex,
    colorName: id,
    secondaryColors: [],
    seasons: ['verano'],
    sporty,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}

const streetwear = STYLE_REFERENCES.find((reference) => reference.id === 'streetwear')!;
const y2k = STYLE_REFERENCES.find((reference) => reference.id === 'y2k')!;
const techwear = STYLE_REFERENCES.find((reference) => reference.id === 'techwear')!;

const WARDROBE = [
  garment('remera-negra', 'arriba', '#26262B'),
  garment('remera-roja', 'arriba', '#C8102E'),
  garment('top-rosa', 'top', '#E59BC4'),
  garment('camiseta', 'arriba', '#1F3A93', true),
  garment('jean', 'abajo', '#5B7AA0'),
  garment('jogger', 'abajo', '#1A1A1D'),
  garment('pollera', 'pollera', '#E9E1D0'),
  garment('zapas-claras', 'calzado', '#F2F2F2'),
  garment('mocasines', 'calzado', '#2A1D18'),
];

describe('styleCoverage', () => {
  it('cuenta las prendas por tipo y deja afuera las que el estilo no acepta', () => {
    const coverage = styleCoverage(streetwear, WARDROBE);
    expect(coverage.byZone.torso.map((item) => item.id)).toEqual(['remera-negra', 'remera-roja', 'top-rosa']);
    expect(coverage.byZone.pies.map((item) => item.id)).toEqual(['zapas-claras']); // pide zapatillas claras
    expect(coverage.combinations).toBe(9);
    expect(coverage.complete).toBe(true);
  });

  it('cuenta un hueco cuando falta un tipo', () => {
    const coverage = styleCoverage(streetwear, [WARDROBE[0], WARDROBE[1], WARDROBE[4]]);
    expect(coverage.missingZones).toEqual(['pies']);
    expect(coverage.combinations).toBe(2);
    expect(coverage.complete).toBe(false);
  });

  it('coincide con la regla del dominio: lo que GetStyleMatches asigna está en la cobertura', async () => {
    const repository = { getAll: async () => WARDROBE } as unknown as GarmentRepository;
    const matches = await new GetStyleMatches(repository).execute();
    for (const match of matches) {
      const ids = styleCoverage(match.reference, WARDROBE).garments.map((item) => item.id);
      for (const { garment: assigned } of match.matched) expect(ids).toContain(assigned.id);
    }
  });
});

describe('prenda principal', () => {
  const VERDE = '#1E7A46';
  const detalles = [
    { name: 'Blanco', hex: '#EDEAE4' },
    { name: 'Dorado', hex: '#D4AF37' },
  ];
  // Con dos colores de detalle, como una musculosa de los Celtics: por eso no entra en Techwear.
  const musculosa = garment('musculosa', 'arriba', VERDE, false, { corte: 'regular', secondaryColors: detalles });
  const remera = garment('remera', 'arriba', '#26262B', false, { corte: 'oversize' });
  const baggy = garment('baggy', 'abajo', '#5B7AA0', false, { corte: 'baggy' });
  const slim = garment('slim', 'abajo', '#26262B', false, { corte: 'slim' });

  it('la musculosa entra en Streetwear y en Y2K, y su estilo de casa es Y2K', () => {
    expect(styleCoverage(streetwear, [musculosa]).garments).toEqual([musculosa]);
    expect(styleCoverage(y2k, [musculosa]).garments).toEqual([musculosa]);
    expect(homeStyle(musculosa, STYLE_REFERENCES)?.id).toBe('y2k');
  });

  it('una musculosa regular sin detalles tiene a Techwear como estilo de casa', () => {
    expect(homeStyle(garment('lisa', 'arriba', VERDE, false, { corte: 'regular' }), STYLE_REFERENCES)?.id).toBe('techwear');
  });

  it('con una remera oversize, la principal de Streetwear es la remera y la de Y2K es la musculosa', () => {
    expect(zoneGarments(styleCoverage(streetwear, [musculosa, remera])).torso?.id).toBe('remera');
    expect(zoneGarments(styleCoverage(y2k, [musculosa, remera])).torso?.id).toBe('musculosa');
  });

  it('como única prenda de arriba, la musculosa es la principal en los dos estilos', () => {
    expect(zoneGarments(styleCoverage(streetwear, [musculosa])).torso?.id).toBe('musculosa');
    expect(zoneGarments(styleCoverage(y2k, [musculosa])).torso?.id).toBe('musculosa');
  });

  it('el pantalón baggy es el principal en Streetwear y el slim en Techwear', () => {
    expect(zoneGarments(styleCoverage(streetwear, [slim, baggy])).piernas?.id).toBe('baggy');
    expect(zoneGarments(styleCoverage(techwear, [baggy, slim])).piernas?.id).toBe('slim');
  });

  it('no saca prendas del estilo: la menos protagonista sigue en la lista', () => {
    expect(styleCoverage(streetwear, [musculosa, remera]).byZone.torso.map((item) => item.id)).toEqual(['remera', 'musculosa']);
  });

  it('en un empate va primero la que tiene foto y después la más nueva', () => {
    const vieja = garment('vieja', 'arriba', '#26262B', false, { createdAt: new Date(1000) });
    const nueva = garment('nueva', 'arriba', '#26262B', false, { createdAt: new Date(2000) });
    const conFoto = garment('foto', 'arriba', '#26262B', false, { imageUri: 'file://foto.png', createdAt: new Date(0) });
    expect(styleCoverage(streetwear, [vieja, nueva, conFoto]).byZone.torso.map((item) => item.id)).toEqual(['foto', 'nueva', 'vieja']);
  });

  it('el orden es estable en un empate: la misma entrada da el mismo resultado, sin importar el orden', () => {
    const a = garment('a', 'arriba', '#26262B');
    const b = garment('b', 'arriba', '#26262B');
    const first = styleCoverage(streetwear, [a, b]).byZone.torso.map((item) => item.id);
    expect(styleCoverage(streetwear, [a, b]).byZone.torso.map((item) => item.id)).toEqual(first);
    expect(styleCoverage(streetwear, [b, a]).byZone.torso.map((item) => item.id)).toEqual(first);
  });

  it('GetStyleMatches asigna la misma prenda principal', async () => {
    const repository = { getAll: async () => [musculosa, remera] } as unknown as GarmentRepository;
    const matches = await new GetStyleMatches(repository).execute();
    const assigned = (id: string) => matches.find((match) => match.reference.id === id)?.matched[0]?.garment.id;
    expect(assigned('streetwear')).toBe('remera');
    expect(assigned('y2k')).toBe('musculosa');
  });
});

describe('buildStyleVariants', () => {
  it('a igual match van primero las prendas más protagonistas, y sin calzado están todas incompletas', () => {
    const remera = garment('remera', 'arriba', '#26262B', false, { corte: 'oversize' });
    const top = garment('top', 'top', '#E59BC4');
    const jean = garment('jean', 'abajo', '#5B7AA0', false, { corte: 'baggy' });
    const zapas = garment('zapas', 'calzado', '#F2F2F2');
    const complete = buildStyleVariants(styleCoverage(streetwear, [top, remera, jean, zapas]));
    expect(complete.map((variant) => variant.id)).toEqual(['remera-jean-zapas', 'top-jean-zapas']);

    const withGap = buildStyleVariants(styleCoverage(streetwear, [remera, top, jean]));
    expect(withGap.every((variant) => !variant.complete)).toBe(true);
    expect(withGap[0].id).toBe('remera-jean');
  });

  it('remera oversize + jean baggy, las principales de Streetwear: si entra una sola es esa, aunque otra tenga más match y vaya antes', () => {
    const coverage = styleCoverage(streetwear, [
      garment('oversize', 'arriba', '#3E7B4F', false, { corte: 'oversize' }),
      garment('negra', 'arriba', '#26262B', false, { corte: 'regular' }),
      garment('baggy', 'abajo', '#5B7AA0', false, { corte: 'baggy' }),
      WARDROBE[7],
    ]);
    const variants = buildStyleVariants(coverage);
    expect(variants.map(({ id }) => id)).toEqual(['negra-baggy-zapas-claras', 'oversize-baggy-zapas-claras']);
    expect(variants[0].matchPercent).toBeGreaterThan(variants[1].matchPercent);
    expect(buildStyleVariants(coverage, NO_PREFERENCES, 1).map(({ id }) => id)).toEqual(['oversize-baggy-zapas-claras']);
  });

  it('a igual match va primero lo que más le gusta a la persona, con la misma cuenta que el mazo, y entran las mismas', () => {
    const [negra, gemela] = [WARDROBE[0], { ...WARDROBE[0], id: 'gemela' }];
    const coverage = styleCoverage(streetwear, [negra, gemela, WARDROBE[4], WARDROBE[7]]);
    const antes = buildStyleVariants(coverage);
    expect(new Set(antes.map(({ matchPercent }) => matchPercent)).size).toBe(1);
    // Descarta la primera con otras zapatillas: baja ese par de remera y jean.
    const { top, bottom } = antes[0];
    const swipe = {
      id: 'swipe',
      outfitKey: 'otra',
      garmentIds: [top!.id, bottom!.id],
      paletteRule: null,
      sharedStyleId: null,
      value: 'dislike' as const,
      createdAt: new Date(0),
    };
    const despues = buildStyleVariants(coverage, buildPreferences([swipe], new Date(0)));
    expect(despues.map(({ id }) => id)).toEqual(antes.map(({ id }) => id).reverse());
  });

  it('dos remeras negras iguales + jean + tres zapatillas claras, todo empatado: no quedan pegadas ni la remera ni las zapatillas', () => {
    const remeras = [WARDROBE[0], { ...WARDROBE[0], id: 'gemela' }];
    const zapas = ['a', 'b', 'c'].map((id) => ({ ...WARDROBE[7], id }));
    const variants = buildStyleVariants(styleCoverage(streetwear, [...remeras, WARDROBE[4], ...zapas]));
    expect(variants).toHaveLength(6);
    expect(new Set(variants.map(({ matchPercent }) => matchPercent)).size).toBe(1);
    for (let i = 1; i < variants.length; i++) {
      expect(variants[i].top?.id).not.toBe(variants[i - 1].top?.id);
      expect(variants[i].shoe?.id).not.toBe(variants[i - 1].shoe?.id);
    }
  });

  it('camiseta azul + jean en Blokecore: el match usa el puntaje de color del mazo, así que las zapatillas azules van antes que las negras', () => {
    const blokecore = STYLE_REFERENCES.find((reference) => reference.id === 'blokecore')!;
    const wardrobe = [WARDROBE[3], WARDROBE[4], garment('zapas-negras', 'calzado', '#26262B'), garment('zapas-azules', 'calzado', '#2F5FA8')];
    const variants = buildStyleVariants(styleCoverage(blokecore, wardrobe));
    expect(variants.map((variant) => variant.shoe?.id)).toEqual(['zapas-azules', 'zapas-negras']);
    for (const { top, bottom, shoe, matchPercent } of variants) expect(matchPercent).toBe(colorMatch([top!, bottom!, shoe!]));
  });

  it('los puntos del diccionario de Wada son los mismos que en el mazo', () => {
    // Negro + bordó + gris claro (de a tres), y rosa + rojo con las zapatillas claras (de a dos).
    const ropa = [
      garment('negra', 'arriba', '#26262B'),
      garment('rosa', 'arriba', '#E3A1B5'),
      garment('bordo', 'abajo', '#7A2E3A'),
      garment('rojo', 'abajo', '#C0392B'),
      garment('claras', 'calzado', '#F2F2F2'),
      garment('gris-claro', 'calzado', '#C7C7CC'),
    ];
    const variants = buildStyleVariants(styleCoverage(streetwear, ropa));
    const puntos = new Set<number>();
    for (const { top, bottom, shoe, matchPercent } of variants) {
      const { coherence, garments, palette } = rateOutfit(top!, bottom!, shoe);
      puntos.add(coincidenciaWada(garments)?.puntos ?? 0);
      // Sin lo que el mazo suma aparte (el color repetido) ni su tope, el match sale de este mismo puntaje de color.
      if (!palette.repeated && !palette.offRule) expect(rateOutfit(top!, bottom!, shoe).matchPercent).toBe(finalMatch(matchPercent, coherence.score));
    }
    expect([...puntos].sort()).toEqual([0, 2, 3]);
  });

  it('usa huecos cuando falta un tipo y no arma nada sin prendas', () => {
    const [variant] = buildStyleVariants(styleCoverage(streetwear, [WARDROBE[0], WARDROBE[4]]));
    expect(variant).toMatchObject({ shoe: null, complete: false, id: 'remera-negra-jean' });
    expect(buildStyleVariants(styleCoverage(streetwear, []))).toEqual([]);
  });

  it('respeta los topes con un placard enorme', () => {
    const many = Array.from({ length: 40 }, (_, index) => [
      garment(`t${index}`, 'arriba', '#26262B'),
      garment(`b${index}`, 'abajo', '#5B7AA0'),
      garment(`s${index}`, 'calzado', '#F2F2F2'),
    ]).flat();
    const coverage = styleCoverage(streetwear, many);
    expect(coverage.combinations).toBe(64000);
    expect(buildStyleVariants(coverage)).toHaveLength(60);
  });
});

describe('"Por estilo" va de mayor a menor match', () => {
  const NOW = new Date('2026-12-31T12:00:00Z');
  const random = azar(20261231);

  it.each(placares)('en cada estilo, con historial y sin él ($name)', async ({ wardrobe }) => {
    const mazo = await new SuggestOutfits({ getAll: async () => wardrobe } as unknown as GarmentRepository).execute(30);
    const swipes = mazo.flatMap((outfit, i) =>
      random() < 0.5 ? feedbackFromOutfit(outfit, random() < 0.5 ? 'like' : 'dislike', `swipe-${i}`, new Date(NOW.getTime() - i * 86_400_000)) : [],
    );
    const propio = { id: 'propio', garmentIds: mazo[3].garments.map(({ id }) => id), styleId: null, propioDesde: NOW.toISOString() };
    const learned = buildPreferences(swipes, NOW, likesDePropios([propio], wardrobe));

    let compared = 0;
    for (const reference of STYLE_REFERENCES) {
      const coverage = styleCoverage(reference, wardrobe);
      const sinHistorial = buildStyleVariants(coverage);
      for (const preferences of [NO_PREFERENCES, learned]) {
        const variants = buildStyleVariants(coverage, preferences);
        expect(new Set(variants.map(({ id }) => id))).toEqual(new Set(sinHistorial.map(({ id }) => id))); // lo aprendido no cambia cuáles entran
        const puntos = variants.map((variant) => learnedPoints(preferences, [variant.top, variant.bottom, variant.shoe].filter((item) => item !== null)));
        for (let i = 1; i < variants.length; i++) {
          expect(variants[i].matchPercent).toBeLessThanOrEqual(variants[i - 1].matchPercent);
          if (variants[i].matchPercent === variants[i - 1].matchPercent) expect(puntos[i]).toBeLessThanOrEqual(puntos[i - 1] + 1e-9);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(50);
  });
});
