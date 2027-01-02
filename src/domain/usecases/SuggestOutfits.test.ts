import type { Garment } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import type { OutfitFeedback } from '../entities/OutfitFeedback';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { OutfitFeedbackRepository } from '../repositories/OutfitFeedbackRepository';
import { colorNamed, GARMENT_COLORS } from '../services/garmentColors';
import { evaluateOutfitCoherence } from '../services/outfitCoherence';
import { MAX_IDEAS_PER_PAIR } from '../services/outfitDeck';
import { colorMatch } from '../services/outfitExplanation';
import { OFF_RULE_MAX_MATCH } from '../services/outfitPalette';
import { buildPreferences, feedbackFromOutfit, learnedPoints } from '../services/outfitPreferences';
import { coincidenciaWada } from '../services/wada';
import {
  azar,
  bermudaDeJean,
  bermudaNegra,
  blancas,
  cincoAccesorios,
  conZona,
  garment,
  negras,
  placares,
  roja,
  rojas,
  verde,
  verdeAgua,
  zapatillas,
} from '../testing/catorcePrendas';
import { finalMatch, rateOutfit, repeatedColorMatch, SuggestOutfits } from './SuggestOutfits';

const NOW = new Date('2026-12-31T12:00:00Z');
const suggest = (wardrobe: Garment[], limit = 30, history: OutfitFeedback[] = []) => {
  const feedback: OutfitFeedbackRepository = { add: async () => undefined, remove: async () => undefined, listRecent: async () => history };
  return new SuggestOutfits({ getAll: async () => wardrobe } as unknown as GarmentRepository, feedback, () => NOW).execute(limit);
};
const idsOf = (outfit: Outfit) => outfit.garments.map(({ id }) => id);
const countOf = (items: string[], id: string) => items.filter((item) => item === id).length;

it('sumar 5 accesorios no cambia ninguna idea ni porcentaje del mazo', async () => {
  for (const { wardrobe: placard } of placares) {
    const antes = await suggest(placard);
    expect(antes.length).toBeGreaterThan(5);
    expect(await suggest([...cincoAccesorios, ...placard])).toEqual(antes);
  }
});

describe('el color que se repite arriba y en los pies', () => {
  it('remera roja con letras blancas + bermuda de jean clara + zapatillas rojas y blancas: le gana a la misma ropa con las negras', async () => {
    const outfits = await suggest([roja, bermudaDeJean, negras, rojas]);
    expect(outfits.map(idsOf)).toEqual([
      ['roja', 'jean', 'z-rojas'],
      ['roja', 'jean', 'z-negras'],
    ]);
    expect(outfits[0].title).toBe('Rojo de arriba a abajo');
    expect(outfits[0].matchPercent).toBeGreaterThan(outfits[1].matchPercent);
  });

  it.each(['Menta', 'Turquesa'] as const)(
    'remera verde con letras rojas y azules + bermuda de jean clara + zapatillas verde agua (%s) con detalles naranjas y rojos: aparece',
    async (color) => {
      const shoe = verdeAgua(color);
      for (const wardrobe of [
        [verde, bermudaDeJean, shoe], // prendas viejas, sin zona
        [conZona(verde, 'detalle'), bermudaDeJean, conZona(shoe, 'detalle')],
      ]) {
        const [outfit, ...rest] = await suggest(wardrobe);
        expect(rest).toEqual([]);
        expect(idsOf(outfit)).toEqual(['verde', 'jean', 'z-verde-agua']);
        expect(outfit.title).toBe('Verde de arriba a abajo');
        expect(outfit.explanation.rule).toBe('monocromo');
        expect(outfit.explanation.ruleText).not.toContain('arriesgada');
      }
    },
  );

  it('la misma remera verde no queda descartada con zapatillas blancas ni negras', async () => {
    const outfits = await suggest([verde, bermudaDeJean, blancas, negras]);
    expect(outfits.map(idsOf)).toEqual(expect.arrayContaining([['verde', 'jean', 'z-blancas'], ['verde', 'jean', 'z-negras']]));
    for (const { title } of outfits) expect(title).toBe('Verde con neutros');
  });

  it('remera verde + zapatillas rojas: sigue descartada, aunque lo rojo de la remera sea el mismo', async () => {
    for (const top of [verde, conZona(verde, 'detalle'), conZona(verde, 'grande')]) {
      for (const bottom of [bermudaDeJean, bermudaNegra]) {
        expect(rateOutfit(top, bottom, rojas).conflict).not.toBeNull();
        expect(rateOutfit(top, bottom, conZona(rojas, 'detalle')).conflict).not.toBeNull();
      }
    }
    // El par sale igual, sin calzado.
    expect((await suggest([verde, bermudaDeJean, rojas])).map(idsOf)).toEqual([['verde', 'jean']]);
  });

  describe('chomba roja + pantalón sastrero', () => {
    const clasico = { classic: true, formalidad: 'clasico' } as const;
    const chomba = garment('chomba', 'Chomba roja', 'arriba', ['Rojo'], { corte: 'regular', ...clasico });
    const sastrero = garment('sastrero', 'Pantalón sastrero', 'abajo', ['Gris'], { corte: 'straight', ...clasico });
    const mocasines = garment('mocasines', 'Mocasines', 'calzado', ['Negro'], { calzadoTipo: 'baja', ...clasico });

    it('unas zapatillas rojas van antes que los mocasines negros, aunque no sean de Old Money', async () => {
      expect(rateOutfit(chomba, sastrero, rojas).coherence.score).toBeLessThan(rateOutfit(chomba, sastrero, mocasines).coherence.score);
      const outfits = await suggest([chomba, sastrero, mocasines, rojas]);
      expect(outfits.map((outfit) => idsOf(outfit)[2])).toEqual(['z-rojas', 'mocasines']);
    });

    it('unas de running rojas, no: ahí manda la formalidad', async () => {
      const running = garment('running', 'Zapatillas de running rojas', 'calzado', ['Rojo'], { calzadoTipo: 'gruesa', formalidad: 'deportivo' });
      const outfits = await suggest([chomba, sastrero, running, mocasines]);
      expect(outfits.map((outfit) => idsOf(outfit)[2])).toEqual(['mocasines', 'running']);
    });
  });

  it('entre dos zapatillas rojas, van primero las que además repiten el blanco de las letras', async () => {
    const lisas = zapatillas('z-lisas', 'Zapatillas rojas', ['Rojo']);
    const outfits = await suggest([roja, bermudaDeJean, lisas, rojas]);
    expect(outfits.map((outfit) => idsOf(outfit)[2])).toEqual(['z-rojas', 'z-lisas']);
    // Un detalle blanco en la bermuda no empata a las lisas.
    const conVivos = { ...bermudaDeJean, secondaryColors: [{ ...colorNamed('Blanco')!, zona: 'detalle' as const }] };
    expect((await suggest([roja, conVivos, lisas, rojas])).map((outfit) => idsOf(outfit)[2])).toEqual(['z-rojas', 'z-lisas']);
  });
});

it('verde agua + camel + rojo se parecen a una combinación de Wada, pero chocan: el mazo no los propone', async () => {
  const look = [
    garment('agua', 'Remera verde agua', 'arriba', ['Verde agua'], { corte: 'regular' }),
    garment('camel', 'Pantalón camel', 'abajo', ['Camel'], { corte: 'straight' }),
    zapatillas('z-lisas', 'Zapatillas rojas', ['Rojo']),
  ] as const;
  expect(coincidenciaWada(look)?.numero).toBe(263);
  expect(rateOutfit(...look).conflict).not.toBeNull();
  expect((await suggest([...look])).map(idsOf)).toEqual([['agua', 'camel']]); // sale el par, sin calzado
});

describe('el match cuenta el color que se repite', () => {
  /** El match de estas prendas sin contar el color repetido. */
  const sinContarlo = (...look: [Garment, Garment, Garment]) => finalMatch(colorMatch(look), evaluateOutfitCoherence(...look).score);
  const match = (...look: [Garment, Garment, Garment]) => rateOutfit(...look).matchPercent;

  it('sube la mitad de lo que le falta para 100, y un punto más si se repite un detalle', () => {
    expect(repeatedColorMatch(94, false)).toBe(97);
    expect(repeatedColorMatch(95, false)).toBe(97);
    expect(repeatedColorMatch(94, true)).toBe(98);
    expect([99, 100].map((sinContar) => repeatedColorMatch(sinContar, true))).toEqual([100, 100]); // nunca pasa de 100
  });

  it('remera roja con letras blancas + bermuda de jean clara: 97 con zapatillas rojas lisas y 98 con las rojas y blancas', () => {
    const lisas = zapatillas('z-lisas', 'Zapatillas rojas', ['Rojo']);
    expect([sinContarlo(roja, bermudaDeJean, lisas), match(roja, bermudaDeJean, lisas)]).toEqual([94, 97]);
    expect([sinContarlo(roja, bermudaDeJean, rojas), match(roja, bermudaDeJean, rojas)]).toEqual([94, 98]);
  });

  it('un calzado que no repite el color no sube', () => {
    for (const shoe of [negras, blancas]) expect(match(roja, bermudaDeJean, shoe)).toBe(sinContarlo(roja, bermudaDeJean, shoe));
  });

  it('con un color fuera de la regla no llega a 90, aunque se repita el rojo', () => {
    const amarillo = { ...colorNamed('Amarillo')!, zona: 'grande' as const };
    const conFranja = { ...bermudaNegra, name: 'Bermuda negra con franja amarilla', secondaryColors: [amarillo] };
    const rating = rateOutfit(roja, conFranja, rojas);
    expect(rating).toMatchObject({ conflict: null, palette: { offRule: true } });
    expect(repeatedColorMatch(sinContarlo(roja, conFranja, rojas), true)).toBeGreaterThan(OFF_RULE_MAX_MATCH);
    expect(rating.matchPercent).toBe(OFF_RULE_MAX_MATCH);
  });

  it('chomba roja + pantalón sastrero + zapatillas de running rojas: no le van, no sube', () => {
    const clasico = { classic: true, formalidad: 'clasico', corte: 'regular' } as const;
    const chomba = garment('chomba', 'Chomba roja', 'arriba', ['Rojo'], clasico);
    const sastrero = garment('sastrero', 'Pantalón sastrero', 'abajo', ['Gris'], { ...clasico, corte: 'straight' });
    const running = garment('running', 'Zapatillas de running rojas', 'calzado', ['Rojo'], { calzadoTipo: 'gruesa', formalidad: 'deportivo' });
    expect(rateOutfit(chomba, sastrero, running)).toMatchObject({ conflict: null, palette: { repeated: { name: 'Rojo' } } });
    expect(match(chomba, sastrero, running)).toBe(sinContarlo(chomba, sastrero, running));
    expect(match(chomba, sastrero, rojas)).toBeGreaterThan(sinContarlo(chomba, sastrero, rojas)); // unas comunes, sí
  });

  it('campera tech roja + pantalón sastrero + zapatillas rojas: chocan, no sube', () => {
    const campera = garment('campera', 'Campera tech roja', 'arriba', ['Rojo'], { corte: 'ajustado', formalidad: 'deportivo' });
    const sastrero = garment('sastrero', 'Pantalón sastrero', 'abajo', ['Gris'], { corte: 'straight', classic: true, formalidad: 'clasico' });
    const rating = rateOutfit(campera, sastrero, rojas);
    expect(rating.conflict).not.toBeNull();
    expect(rating.palette.repeated).not.toBeNull();
    expect(rating.matchPercent).toBe(sinContarlo(campera, sastrero, rojas));
    expect(rating.matchPercent).toBeLessThanOrEqual(50);
  });
});

describe('6 remeras, 2 bermudas y 6 zapatillas', () => {
  it.each(placares)('salen los 6 calzados y ninguno pasa de un tercio ($name)', async ({ wardrobe }) => {
    for (const limit of [30, 18, 12, 6]) {
      const outfits = await suggest(wardrobe, limit);
      expect(outfits).toHaveLength(limit);
      const looks = outfits.map(idsOf);
      const shoes = looks.map(([, , shoe]) => shoe);
      const pairs = looks.map(([top, bottom]) => `${top}+${bottom}`);

      expect(new Set(looks.map(([top]) => top)).size).toBe(6);
      expect(new Set(shoes).size).toBe(6);
      for (const shoe of shoes) expect(countOf(shoes, shoe)).toBeLessThanOrEqual(limit / 3);
      for (const pair of pairs) expect(countOf(pairs, pair)).toBeLessThanOrEqual(MAX_IDEAS_PER_PAIR);
      if (limit >= 12) expect(new Set(pairs).size).toBe(12); // 6 remeras × 2 bermudas
    }
  });

  it('a igual match se acomodan: queda pegado el mínimo de remeras y de zapatillas', async () => {
    const pegadas = await Promise.all(
      placares.map(async ({ wardrobe }) => {
        const looks = (await suggest(wardrobe)).map(idsOf);
        return [0, 2].reduce((total, zona) => total + looks.filter((ids, i) => i > 0 && ids[zona] === looks[i - 1][zona]).length, 0);
      }),
    );
    // Solo por match, sin acomodar las que empatan, serían 9 (Menta) y 7 (Turquesa).
    expect(pegadas).toEqual([5, 5, 4, 4]);
  });

  it('las que repiten el color tienen el match más alto del mazo, y la verde sale', async () => {
    const outfits = await suggest(placares[0].wardrobe);
    const repiten = outfits.filter(({ title }) => title.endsWith('de arriba a abajo'));
    expect(new Set(repiten.map(({ title }) => title))).toEqual(new Set(['Rojo de arriba a abajo', 'Verde de arriba a abajo', 'Azul de arriba a abajo']));
    for (const { matchPercent } of repiten) expect(matchPercent).toBe(outfits[0].matchPercent);
    expect(outfits[0].title).toBe('Rojo de arriba a abajo');
  });

  it('remera roja + bermuda de jean clara: las zapatillas rojas van antes que las negras', async () => {
    for (const { wardrobe } of placares) {
      const looks = (await suggest(wardrobe)).map((outfit) => idsOf(outfit).join('+'));
      expect(looks).toEqual(expect.arrayContaining(['roja+jean+z-rojas', 'roja+jean+z-negras']));
      expect(looks.indexOf('roja+jean+z-rojas')).toBeLessThan(looks.indexOf('roja+jean+z-negras'));
    }
  });
});

describe('el mazo va de mayor a menor match', () => {
  const random = azar(20261231);
  const una = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const varias = (max: number, crear: (i: number) => Garment) => Array.from({ length: 1 + Math.floor(random() * max) }, (_, i) => crear(i));
  const colores = () => Array.from({ length: 1 + Math.floor(random() * 2) }, () => una(GARMENT_COLORS).name);
  const alAzar = Array.from({ length: 60 }, () => [
    ...varias(7, (i) => garment(`r${i}`, `Remera ${i}`, 'arriba', colores(), { corte: una(['regular', 'oversize', 'ajustado']) })),
    ...varias(4, (i) => garment(`p${i}`, `Pantalón ${i}`, 'abajo', colores(), { corte: una(['straight', 'baggy', 'skinny']) })),
    ...varias(6, (i) => garment(`z${i}`, `Zapatillas ${i}`, 'calzado', colores(), { calzadoTipo: una(['baja', 'gruesa', 'botita']) })),
  ]);

  /** Swipes al azar sobre las ideas de ese placard, de hace 15 a 45 días. */
  const historial = (outfits: readonly Outfit[]) =>
    outfits
      .filter(() => random() < 0.5)
      .map((outfit, i) => feedbackFromOutfit(outfit, una(['like', 'dislike']), `swipe-${i}`, new Date(NOW.getTime() - (15 + random() * 30) * 86_400_000)));

  /** Nunca sube al avanzar y, a igual match, tampoco sube lo aprendido. */
  const revisar = (outfits: readonly Outfit[], history: readonly OutfitFeedback[]) => {
    const preferences = buildPreferences(history, NOW);
    for (let i = 1; i < outfits.length; i++) {
      const [antes, ahora] = [outfits[i - 1], outfits[i]];
      expect(ahora.matchPercent).toBeLessThanOrEqual(antes.matchPercent);
      if (ahora.matchPercent < antes.matchPercent) continue;
      expect(learnedPoints(preferences, ahora.garments)).toBeLessThanOrEqual(learnedPoints(preferences, antes.garments) + 1e-9);
    }
  };

  it.each(placares)('con las 14 prendas, con historial y sin él ($name)', async ({ wardrobe }) => {
    const history = historial(await suggest(wardrobe));
    expect(history.length).toBeGreaterThan(5);
    for (const limit of [30, 18, 12, 6]) {
      for (const swipes of [[], history]) {
        const outfits = await suggest(wardrobe, limit, swipes);
        expect(outfits).toHaveLength(limit);
        revisar(outfits, swipes);
      }
    }
  });

  it('con placares al azar', async () => {
    let ideas = 0;
    for (const wardrobe of alAzar) {
      const outfits = await suggest(wardrobe);
      const history = historial(outfits);
      revisar(outfits, []);
      revisar(await suggest(wardrobe, 30, history), history);
      ideas += outfits.length;
    }
    expect(ideas).toBeGreaterThan(300);
  });
});
