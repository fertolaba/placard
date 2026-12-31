import type { ColorSecundario, Garment, GarmentCategory } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import { colorNamed } from '../services/garmentColors';
import { DIVERSITY_RUN, MAX_IDEAS_PER_PAIR } from '../services/outfitDeck';
import { rateOutfit, SuggestOutfits } from './SuggestOutfits';

/** `colors`: el principal y después los secundarios, por su nombre en la lista de colores. */
function garment(id: string, name: string, category: GarmentCategory, colors: string[], extra: Partial<Garment> = {}): Garment {
  const [main, ...secondary] = colors.map((color) => colorNamed(color)!);
  return {
    id,
    name,
    category,
    colorHex: main.hex,
    colorName: main.name,
    secondaryColors: secondary,
    seasons: ['verano'],
    sporty: false,
    classic: false,
    formalidad: 'casual',
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}
const remera = (id: string, name: string, colors: string[]) =>
  garment(id, name, 'arriba', colors, { corte: 'regular', estampado: colors.length > 1 ? 'grafico' : 'liso' });
const zapatillas = (id: string, name: string, colors: string[]) => garment(id, name, 'calzado', colors, { calzadoTipo: 'baja' });
/** La misma prenda después de completar sus datos: todos sus secundarios son detalles. */
const conZona = (item: Garment, zona: ColorSecundario['zona']): Garment => ({
  ...item,
  secondaryColors: item.secondaryColors.map((color) => ({ ...color, zona })),
});

const roja = remera('roja', 'Remera roja', ['Rojo', 'Blanco']);
const verde = remera('verde', 'Remera verde', ['Verde', 'Rojo', 'Azul']);
const bermudaDeJean = garment('jean', 'Bermuda de jean clara', 'abajo', ['Celeste'], { corte: 'straight' });
const bermudaNegra = garment('bermuda-negra', 'Bermuda negra', 'abajo', ['Negro'], { corte: 'straight' });
const rojas = zapatillas('z-rojas', 'Zapatillas rojas y blancas', ['Rojo', 'Blanco']);
const negras = zapatillas('z-negras', 'Zapatillas negras', ['Negro']);
const blancas = zapatillas('z-blancas', 'Zapatillas blancas', ['Blanco']);
/** La IA guarda el verde agua como menta o como turquesa, según la foto. */
const verdeAgua = (color: 'Menta' | 'Turquesa') => zapatillas('z-verde-agua', 'Zapatillas verde agua', [color, 'Naranja', 'Rojo']);

const suggest = (wardrobe: Garment[], limit = 30) =>
  new SuggestOutfits({ getAll: async () => wardrobe } as unknown as GarmentRepository).execute(limit);
const idsOf = (outfit: Outfit) => outfit.garments.map(({ id }) => id);
const countOf = (items: string[], id: string) => items.filter((item) => item === id).length;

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

describe('6 remeras, 2 bermudas y 6 zapatillas', () => {
  const tops = [
    roja,
    verde,
    remera('blanca', 'Remera blanca', ['Blanco']),
    remera('negra', 'Remera negra', ['Negro', 'Blanco']),
    remera('gris', 'Remera gris', ['Gris']),
    remera('azul', 'Remera azul', ['Azul', 'Blanco']),
  ];
  const shoesWith = (color: 'Menta' | 'Turquesa') => [
    rojas,
    negras,
    blancas,
    verdeAgua(color),
    zapatillas('z-azules', 'Zapatillas azules', ['Azul', 'Blanco']),
    zapatillas('z-beige', 'Zapatillas beige', ['Beige']),
  ];
  const wardrobes = (['Menta', 'Turquesa'] as const).flatMap((color) => {
    const wardrobe = [...tops, bermudaDeJean, bermudaNegra, ...shoesWith(color)];
    return [
      { name: `verde agua ${color}, prendas viejas`, wardrobe },
      { name: `verde agua ${color}, con zonas`, wardrobe: wardrobe.map((item) => conZona(item, 'detalle')) },
    ];
  });

  it.each(wardrobes)('salen los 6 calzados y ninguno pasa de un tercio ($name)', async ({ wardrobe }) => {
    for (const limit of [30, 18, 12, 6]) {
      const outfits = await suggest(wardrobe, limit);
      expect(outfits).toHaveLength(limit);
      const looks = outfits.map(idsOf);
      const shoes = looks.map(([, , shoe]) => shoe);
      const pairs = looks.map(([top, bottom]) => `${top}+${bottom}`);

      // Las seis primeras: cada remera y cada calzado una vez, antes de repetir.
      expect(new Set(looks.slice(0, 6).map(([top]) => top)).size).toBe(6);
      expect(new Set(shoes.slice(0, 6)).size).toBe(6);
      for (const shoe of shoes) expect(countOf(shoes, shoe)).toBeLessThanOrEqual(limit / 3);
      for (const pair of pairs) expect(countOf(pairs, pair)).toBeLessThanOrEqual(MAX_IDEAS_PER_PAIR);
      for (let i = 1; i < looks.length; i++) {
        expect(shoes[i]).not.toBe(shoes[i - 1]);
        expect(pairs[i]).not.toBe(pairs[i - 1]);
        if (i < DIVERSITY_RUN) continue;
        for (const slot of [0, 1]) expect(new Set(looks.slice(i - DIVERSITY_RUN, i + 1).map((ids) => ids[slot])).size).toBeGreaterThan(1);
      }
      if (limit >= 12) expect(new Set(pairs).size).toBe(12); // 6 remeras × 2 bermudas
    }
  });

  it('empieza por las tres que repiten el color, y la verde sale', async () => {
    const outfits = await suggest([...tops, bermudaDeJean, bermudaNegra, ...shoesWith('Menta')]);
    expect(outfits.slice(0, 3).map(({ title }) => title)).toEqual(['Rojo de arriba a abajo', 'Verde de arriba a abajo', 'Azul de arriba a abajo']);
  });
});
