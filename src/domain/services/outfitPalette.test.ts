import type { ColorSecundario, Garment, GarmentCategory } from '../entities/Garment';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import { finalMatch, SuggestOutfits } from '../usecases/SuggestOutfits';
import { hexToHsl, scoreOutfit } from './colorHarmony';
import { evaluateOutfitCoherence } from './outfitCoherence';
import { colorMatch, echoBonus, explainOutfit } from './outfitExplanation';
import { evaluatePalette, isFashionNeutral, OFF_RULE_MAX_MATCH, paletteDots, pesosDePaleta, repeatedColor } from './outfitPalette';
import type { GarmentColor } from './garmentColors';

// Los colores de la lista que usa la IA (GARMENT_COLORS).
const VERDE: GarmentColor = { name: 'Verde', hex: '#3E7B4F' };
const ROJO: GarmentColor = { name: 'Rojo', hex: '#C0392B' };
const NEGRO: GarmentColor = { name: 'Negro', hex: '#26262B' };
const BLANCO: GarmentColor = { name: 'Blanco', hex: '#EDEAE4' };
const GRIS_OSCURO: GarmentColor = { name: 'Gris oscuro', hex: '#55555B' };
const DENIM: GarmentColor = { name: 'Azul denim', hex: '#5B7AA0' };
const AMARILLO: GarmentColor = { name: 'Amarillo', hex: '#E5C24A' };
const AZUL: GarmentColor = { name: 'Azul', hex: '#2F5FA8' };
const NARANJA: GarmentColor = { name: 'Naranja', hex: '#D9783A' };
const VIOLETA: GarmentColor = { name: 'Violeta', hex: '#7A5BA8' };
const CELESTE: GarmentColor = { name: 'Celeste', hex: '#9CC3E6' };
const TURQUESA: GarmentColor = { name: 'Turquesa', hex: '#2BA6A4' };
const BORDO: GarmentColor = { name: 'Bordó', hex: '#7A2E3A' };

function garment(
  id: string,
  name: string,
  category: GarmentCategory,
  color: GarmentColor,
  secondaryColors: ColorSecundario[] = [],
  extra: Partial<Garment> = {},
): Garment {
  return {
    id,
    name,
    category,
    colorHex: color.hex,
    colorName: color.name,
    secondaryColors,
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}

const musculosaCeltics = garment('celtics', 'Musculosa Celtics', 'arriba', VERDE, [BLANCO], { corte: 'regular' });
const jeanGris = garment('jean-gris', 'Jean gris oscuro', 'abajo', GRIS_OSCURO, [], { corte: 'straight' });
// Como la guardó la IA según lo que se ve en el caso real: principal blanco, rojo y negro de secundarios.
const jordan = garment('jordan', 'Jordan 1', 'calzado', BLANCO, [ROJO, NEGRO], { calzadoTipo: 'alta' });
const zapatillaBlanca = garment('blanca', 'Zapatilla blanca', 'calzado', BLANCO, [], { calzadoTipo: 'baja' });
const camisetaMilan = garment('milan', 'Camiseta del Milan', 'arriba', ROJO, [NEGRO], { corte: 'regular' });
const pantalonNegro = garment('pantalon-negro', 'Pantalón negro', 'abajo', NEGRO, [], { corte: 'straight' });
const remeraBlanca = garment('remera-blanca', 'Remera blanca', 'arriba', BLANCO, [], { corte: 'regular' });
const jean = garment('jean', 'Jean', 'abajo', DENIM, [], { corte: 'straight' });
const zapatillaConRojo = garment('zapa-rojo', 'Zapatilla blanca y roja', 'calzado', BLANCO, [ROJO], { calzadoTipo: 'baja' });

const suggest = (wardrobe: Garment[]) =>
  new SuggestOutfits({ getAll: async () => wardrobe } as unknown as GarmentRepository).execute(30);
const ids = (outfit: { garments: Garment[] }) => outfit.garments.map((item) => item.id);

describe('evaluatePalette', () => {
  it('musculosa verde + jean gris oscuro + Jordan blanca/roja/negra: descartada (el rojo choca con el verde)', () => {
    const result = evaluatePalette([musculosaCeltics, jeanGris, jordan]);
    expect(result.discard).toBe(true);
    expect(result.groups.map((group) => group.color.name)).toEqual(['Verde', 'Rojo']);
  });

  it('la misma musculosa + jean gris + zapatilla blanca lisa: un solo acento, el verde', () => {
    const result = evaluatePalette([musculosaCeltics, jeanGris, zapatillaBlanca]);
    expect(result.discard).toBe(false);
    expect(result.offRule).toBe(false);
    expect(result.groups.map((group) => group.color.name)).toEqual(['Verde']);
  });

  it('camiseta del Milan roja y negra + pantalón negro + zapatilla blanca: el negro es neutro, solo acento rojo', () => {
    const result = evaluatePalette([camisetaMilan, pantalonNegro, zapatillaBlanca]);
    expect(result.discard).toBe(false);
    expect(result.groups.map((group) => group.color.name)).toEqual(['Rojo']);
  });

  it('más de dos acentos distintos: descartada', () => {
    const top = garment('t', 'Remera', 'arriba', VERDE, [], { corte: 'regular' });
    const shoe = garment('s', 'Zapatilla', 'calzado', BLANCO, [AMARILLO, VIOLETA]);
    expect(evaluatePalette([top, jeanGris, shoe]).discard).toBe(true);
  });

  it('rojo y verde como principales de prendas distintas también chocan', () => {
    const top = garment('t', 'Remera', 'arriba', VERDE);
    const bottom = garment('b', 'Pantalón', 'abajo', ROJO);
    expect(evaluatePalette([top, bottom]).discard).toBe(true);
  });

  it('azul y naranja como principales siguen siendo "Colores complementarios" (la regla ya existe)', () => {
    const top = garment('t', 'Remera', 'arriba', AZUL);
    const bottom = garment('b', 'Pantalón', 'abajo', NARANJA);
    expect(evaluatePalette([top, bottom]).discard).toBe(false);
    expect(explainOutfit([top, bottom]).rule).toBe('complementarios');
  });

  it('azul y naranja chocan si uno solo está en los detalles', () => {
    const top = garment('t', 'Remera', 'arriba', AZUL);
    const shoe = garment('s', 'Zapatilla', 'calzado', BLANCO, [NARANJA]);
    expect(evaluatePalette([top, jeanGris, shoe]).discard).toBe(true);
  });

  it('una prenda con rojo y verde a la vez no choca consigo misma', () => {
    const top = garment('t', 'Remera navideña', 'arriba', ROJO, [VERDE]);
    expect(evaluatePalette([top, jeanGris, zapatillaBlanca]).discard).toBe(false);
  });

  it('el denim apagado cuenta como neutro', () => {
    expect(evaluatePalette([remeraBlanca, jean, zapatillaBlanca]).groups).toEqual([]);
  });
});

describe('el jean es neutro', () => {
  const remeraRoja = garment('t', 'Remera roja', 'arriba', ROJO);
  const accents = (bottom: Garment) => evaluatePalette([remeraRoja, bottom]).groups.map((group) => group.color.name);

  it('una bermuda de jean celeste no suma un acento, por el nombre, la tela o el subtipo; una de vestir celeste, sí', () => {
    expect(accents(garment('b', 'Bermuda de jean clara', 'abajo', CELESTE))).toEqual(['Rojo']);
    expect(accents(garment('b', 'Short denim', 'abajo', AZUL))).toEqual(['Rojo']);
    expect(accents(garment('b', 'Bermuda', 'abajo', CELESTE, [], { material: 'jean' }))).toEqual(['Rojo']);
    expect(accents(garment('b', 'Pantalón', 'abajo', AZUL, [], { subtipo: 'jean' }))).toEqual(['Rojo']);
    expect(accents(garment('b', 'Bermuda', 'abajo', CELESTE))).toEqual(['Rojo', 'Celeste']);
  });

  it('un jean rojo no es neutro: con una remera verde choca', () => {
    expect(evaluatePalette([garment('t', 'Remera verde', 'arriba', VERDE), garment('b', 'Jean rojo', 'abajo', ROJO)]).discard).toBe(true);
  });

  it('remera blanca + bermuda de jean clara + zapatilla blanca: "Neutros", y la explicación nombra el jean', () => {
    const look = [remeraBlanca, garment('b', 'Bermuda de jean clara', 'abajo', CELESTE), zapatillaBlanca];
    expect(explainOutfit(look).rule).toBe('neutros');
    expect(explainOutfit(look).ruleText).toContain('jean celeste');
  });
});

describe('zona grande o detalle', () => {
  const conRojo = (category: GarmentCategory, zona?: ColorSecundario['zona']) =>
    garment('x', 'Prenda', category, BLANCO, [{ ...ROJO, ...(zona && { zona }) }]);
  const remeraVerde = garment('t', 'Remera verde', 'arriba', VERDE);

  it('en el calzado, el rojo choca con el verde si es una zona grande o no se sabe; si es un detalle, no', () => {
    expect(evaluatePalette([remeraVerde, jeanGris, conRojo('calzado', 'grande')]).discard).toBe(true);
    expect(evaluatePalette([remeraVerde, jeanGris, conRojo('calzado')]).discard).toBe(true);
    expect(evaluatePalette([remeraVerde, jeanGris, conRojo('calzado', 'detalle')]).discard).toBe(false);
  });

  it('en la ropa, unas letras rojas sin zona guardada son un detalle; unas mangas rojas son un acento', () => {
    const zapatillaVerde = garment('s', 'Zapatilla verde', 'calzado', VERDE);
    expect(evaluatePalette([conRojo('arriba'), jeanGris, zapatillaVerde]).discard).toBe(false);
    expect(evaluatePalette([conRojo('arriba', 'grande'), jeanGris, zapatillaVerde]).discard).toBe(true);
  });

  it('un detalle igual une el look si se repite en otra prenda', () => {
    const look = [camisetaMilan, pantalonNegro, zapatillaBlanca]; // el negro de la camiseta es un detalle
    expect(explainOutfit(look).echoes).toHaveLength(1);
  });
});

describe('el color que se repite arriba y en el calzado', () => {
  const look = (top: GarmentColor, bottom: GarmentColor, shoe: GarmentColor, shoeColors: ColorSecundario[] = []) => [
    garment('t', 'Remera', 'arriba', top),
    garment('b', 'Pantalón', 'abajo', bottom),
    garment('s', 'Zapatillas', 'calzado', shoe, shoeColors),
  ];

  it('lleva el nombre del color si es el mismo y, si no, el de la familia que comparten', () => {
    expect(repeatedColor(look(BORDO, NEGRO, BORDO))?.name).toBe('Bordó');
    expect(repeatedColor(look(BORDO, NEGRO, ROJO))?.name).toBe('Rojo');
    expect(repeatedColor(look(VERDE, NEGRO, TURQUESA))?.name).toBe('Verde');
    expect(repeatedColor(look(TURQUESA, NEGRO, AZUL))?.name).toBe('Azul');
    expect(repeatedColor(look(ROJO, NEGRO, AZUL))).toBeNull();
  });

  it('la familia sale del nombre del color y no del tono exacto que midió la foto', () => {
    const [bordo, turquesa, oliva] = [{ ...BORDO, hex: '#6B1F33' }, { ...TURQUESA, hex: '#2A93AB' }, { name: 'Verde oliva', hex: '#6B7A3A' }];
    expect(repeatedColor(look(bordo, NEGRO, ROJO))?.name).toBe('Rojo'); // mide como un rosa
    expect(repeatedColor(look(VERDE, NEGRO, turquesa))?.name).toBe('Verde'); // mide como un azul
    expect(evaluatePalette(look(VERDE, NEGRO, turquesa, [NARANJA, ROJO])).discard).toBe(false);
    expect(repeatedColor(look(oliva, NEGRO, VERDE))?.name).toBe('Verde');
    // Un marrón que mide como un naranja y un rosa pastel que mide como un rojo.
    expect(repeatedColor(look(NARANJA, NEGRO, { name: 'Marrón', hex: '#7A4A22' }))).toBeNull();
    expect(repeatedColor(look({ name: 'Rosa pastel', hex: '#F4C2C2' }, NEGRO, ROJO))).toBeNull();
  });

  it('con un pantalón de color, los otros colores de ese calzado sí suman', () => {
    expect(evaluatePalette(look(AZUL, AMARILLO, AZUL)).discard).toBe(false);
    expect(evaluatePalette(look(AZUL, AMARILLO, AZUL, [ROJO, VERDE])).discard).toBe(true);
    expect(evaluatePalette(look(AZUL, NEGRO, AZUL, [ROJO, VERDE])).discard).toBe(false);
  });

  it('una camiseta verde y roja va con zapatillas verdes y rojas', () => {
    const camiseta = garment('t', 'Camiseta', 'arriba', VERDE, [{ ...ROJO, zona: 'grande' }]);
    const conCalzado = (color: GarmentColor, secondary: ColorSecundario[] = []) =>
      evaluatePalette([camiseta, pantalonNegro, garment('s', 'Zapatillas', 'calzado', color, secondary)]).discard;
    expect(conCalzado(VERDE, [ROJO])).toBe(false);
    expect(conCalzado(ROJO)).toBe(true);
  });

  it('un verde que la foto apagó cuenta por su nombre; el verde oliva sigue siendo neutro', () => {
    const verdeAgua = { name: 'Verde agua', hex: '#8AAD99' };
    const verdeClaro = { name: 'Verde claro', hex: '#9DB57A' };
    const oliva = { name: 'Verde oliva', hex: '#6B705C' };
    expect(repeatedColor(look(verdeClaro, NEGRO, verdeAgua))?.name).toBe('Verde');
    expect(repeatedColor(look(verdeClaro, NEGRO, oliva))).toBeNull();
    expect(evaluatePalette(look(oliva, NEGRO, oliva)).groups).toEqual([]);
  });

  it('un neutro no cuenta: "Negro de arriba a abajo" no existe', () => {
    expect(repeatedColor(look(NEGRO, ROJO, NEGRO))).toBeNull();
    expect(repeatedColor([garment('t', 'Camisa de jean', 'arriba', AZUL), pantalonNegro, garment('s', 'Zapatillas', 'calzado', AZUL)])).toBeNull();
  });

  it('los otros colores de ese calzado no chocan con el arriba, pero sí con el pantalón', () => {
    const rojoYAzul = [ROJO, AZUL];
    for (const shoe of [VERDE, TURQUESA]) {
      expect(evaluatePalette(look(VERDE, NEGRO, shoe, rojoYAzul))).toMatchObject({ discard: false, offRule: false });
    }
    expect(evaluatePalette(look(VERDE, NEGRO, BLANCO, rojoYAzul)).discard).toBe(true);
    expect(evaluatePalette(look(VERDE, VIOLETA, VERDE)).discard).toBe(false);
    expect(evaluatePalette(look(VERDE, VIOLETA, VERDE, [AMARILLO])).discard).toBe(true);
  });

  it('turquesa arriba y verde en los pies no tapan un choque: con un pantalón rojo sigue descartada', () => {
    expect(evaluatePalette(look(TURQUESA, ROJO, VERDE)).discard).toBe(true);
  });

  it('el puntaje de color le gana al de cualquier calzado neutro, y un secundario repetido no lo baja', () => {
    for (const bottom of [NEGRO, DENIM, AMARILLO, AZUL]) {
      const repeated = colorMatch(look(ROJO, bottom, ROJO));
      for (const neutral of [NEGRO, BLANCO, GRIS_OSCURO]) expect(repeated).toBeGreaterThanOrEqual(colorMatch(look(ROJO, bottom, neutral)));
      expect(colorMatch(look(ROJO, bottom, ROJO, [bottom]))).toBeGreaterThanOrEqual(repeated);
    }
  });

  it('la explicación nombra las prendas y no contradice el título', () => {
    const mismo = explainOutfit(look(ROJO, NEGRO, ROJO));
    expect(mismo.rule).toBe('monocromo');
    expect(mismo.ruleText).toContain('El rojo de tu remera vuelve en tus zapatillas');
    const familia = explainOutfit(look(VERDE, NEGRO, TURQUESA));
    expect(familia.rule).toBe('monocromo');
    expect(familia.ruleText).toContain('El verde de tu remera y el turquesa de tus zapatillas son de la misma familia');
    expect(familia.ruleText).not.toContain('arriesgada');
  });

  it('el mismo color arriba y abajo, sin calzado, también se lee bien', () => {
    const { rule, ruleText } = explainOutfit(look(ROJO, ROJO, BLANCO).slice(0, 2));
    expect(rule).toBe('monocromo');
    expect(ruleText).toContain('El rojo se repite en tu remera y tu pantalón');
  });
});

describe('SuggestOutfits con colores secundarios', () => {
  it('la musculosa de los Celtics no sale con las Jordan rojas: elige la zapatilla blanca y queda "Verde con neutros"', async () => {
    const outfits = await suggest([musculosaCeltics, jeanGris, jordan, zapatillaBlanca]);
    expect(outfits.map(ids)).toEqual([['celtics', 'jean-gris', 'blanca']]);
    expect(outfits[0].title).toBe('Verde con neutros');
  });

  it('si la Jordan es el único calzado, la idea sale sin calzado (nunca con el rojo)', async () => {
    const outfits = await suggest([musculosaCeltics, jeanGris, jordan]);
    expect(outfits.map(ids)).toEqual([['celtics', 'jean-gris']]);
  });

  it('camiseta del Milan + pantalón negro + zapatilla blanca: "Rojo con neutros"', async () => {
    const [outfit] = await suggest([camisetaMilan, pantalonNegro, zapatillaBlanca]);
    expect(ids(outfit)).toEqual(['milan', 'pantalon-negro', 'blanca']);
    expect(outfit.title).toBe('Rojo con neutros');
  });

  it('remera blanca + jean + zapatilla con secundario rojo: no es "Base neutra", es "Rojo con neutros"', async () => {
    const [outfit] = await suggest([remeraBlanca, jean, zapatillaConRojo]);
    expect(outfit.title).toBe('Rojo con neutros');
    expect(outfit.explanation.rule).toBe('acento');
    expect(outfit.explanation.ruleText).toContain('rojo');
  });

  it('la Jordan roja entra en una idea "Rojo con neutros"', async () => {
    const [outfit] = await suggest([camisetaMilan, pantalonNegro, jordan]);
    expect(ids(outfit)).toEqual(['milan', 'pantalon-negro', 'jordan']);
    expect(outfit.title).toBe('Rojo con neutros');
  });

  it('un acento de los detalles fuera de la regla deja el match por debajo de 90%', async () => {
    const top = garment('verde', 'Remera verde', 'arriba', VERDE, [], { corte: 'regular' });
    const shoe = garment('zapa-amarilla', 'Zapatilla blanca y amarilla', 'calzado', BLANCO, [AMARILLO], { calzadoTipo: 'baja' });
    const [outfit] = await suggest([top, jeanGris, shoe]);
    expect(evaluatePalette(outfit.garments).offRule).toBe(true);
    expect(outfit.matchPercent).toBeLessThanOrEqual(OFF_RULE_MAX_MATCH);
  });

  it('prendas sin secundarios: mismo título y mismo match que antes', async () => {
    const remeraRoja = garment('remera-roja', 'Remera roja', 'arriba', ROJO, [], { corte: 'regular' });
    const items = [remeraRoja, pantalonNegro, zapatillaBlanca];
    const [outfit] = await suggest(items);
    const before = finalMatch(
      scoreOutfit(items.map((item) => hexToHsl(item.colorHex)).map((hsl) => ({ hsl, neutral: isFashionNeutral(hsl) }))) + echoBonus(items),
      evaluateOutfitCoherence(remeraRoja, pantalonNegro, zapatillaBlanca).score,
    );
    expect(outfit.title).toBe('Rojo con neutros');
    expect(outfit.matchPercent).toBe(before);
  });
});

describe('paletteDots', () => {
  it('muestra el principal de cada prenda y el rojo de la Jordan', () => {
    expect(paletteDots([camisetaMilan, pantalonNegro, jordan]).map((color) => color.name)).toEqual(['Rojo', 'Negro', 'Blanco', 'Rojo']);
  });

  it('sin secundarios vivos, un punto por prenda como hoy', () => {
    expect(paletteDots([remeraBlanca, jean, zapatillaBlanca])).toHaveLength(3);
  });
});

describe('pesosDePaleta', () => {
  it('el principal pesa más que una zona grande, y esta más que un detalle; todo suma 1', () => {
    const remera = garment('r', 'Remera', 'arriba', NEGRO, [{ ...ROJO, zona: 'grande' }, { ...AMARILLO, zona: 'detalle' }]);
    const pesos = pesosDePaleta([remera]);
    expect(pesos.map(({ name, parte }) => [name, parte])).toEqual([['Negro', 0.6], ['Rojo', 0.3], ['Amarillo', 0.1]]);
  });

  it('un color que se repite suma lo de cada prenda y sale una sola vez', () => {
    const pesos = pesosDePaleta([
      garment('r', 'Remera', 'arriba', BLANCO),
      garment('p', 'Pantalón', 'abajo', NEGRO),
      garment('z', 'Zapatillas', 'calzado', { ...NEGRO, hex: '#111111' }),
    ]);
    expect(pesos.map(({ name, hex }) => [name, hex])).toEqual([['Negro', NEGRO.hex], ['Blanco', BLANCO.hex]]);
    expect(pesos[0].parte).toBeCloseTo(2 / 3);
    expect(pesos.reduce((suma, { parte }) => suma + parte, 0)).toBeCloseTo(1);
  });

  it('un look de un solo color ocupa toda la línea', () => {
    expect(pesosDePaleta([garment('r', 'Remera', 'arriba', NEGRO), garment('p', 'Pantalón', 'abajo', NEGRO)])).toEqual([{ ...NEGRO, parte: 1 }]);
  });
});
