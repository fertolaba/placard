import { CATEGORY_ZONE, type ZonaDeLook, type Garment, type GarmentCategory } from '../entities/Garment';
import type { Outfit } from '../entities/Outfit';
import { cincoAccesorios, placares } from '../testing/catorcePrendas';
import { looksFor, SuggestOutfits } from '../usecases/SuggestOutfits';
import { MAX_OPCIONES, opcionesPara } from './combinarPrenda';
import { colorNamed, GARMENT_COLORS } from './garmentColors';
import { NO_PREFERENCES, outfitKey, type OutfitPreferences } from './outfitPreferences';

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
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}
const remera = (id: string, color: string) => garment(id, `Remera ${id}`, 'arriba', [color], { corte: 'regular' });
const pantalon = (id: string, color: string) => garment(id, `Pantalón ${id}`, 'abajo', [color], { corte: 'straight' });
const zapatillas = (id: string, ...colors: string[]) => garment(id, `Zapatillas ${id}`, 'calzado', colors, { calzadoTipo: 'baja' });
const botas = (id: string, color: string) => garment(id, `Botas ${id}`, 'calzado', [color], { calzadoTipo: 'botita' });

const verde = garment('verde', 'Remera verde', 'arriba', ['Verde'], { corte: 'regular' });
const bermudaClara = garment('clara', 'Bermuda de jean clara', 'abajo', ['Celeste'], { corte: 'straight' });
const bermudaOscura = garment('oscura', 'Bermuda de jean oscura', 'abajo', ['Azul marino'], { corte: 'straight' });
const jogger = garment('jogger', 'Jogger tech negro', 'abajo', ['Negro'], { corte: 'skinny' }); // no va con ninguna bota
const verdes = zapatillas('verdes', 'Verde', 'Blanco');
const seisZapatillas = [
  zapatillas('negras', 'Negro'),
  zapatillas('blancas', 'Blanco'),
  zapatillas('rojas', 'Rojo', 'Blanco'), // chocan con el verde
  verdes,
  zapatillas('azules', 'Azul', 'Blanco'),
  zapatillas('beige', 'Beige'),
];

const enZona = (garments: readonly Garment[], zona: ZonaDeLook) => garments.find(({ category }) => CATEGORY_ZONE[category] === zona)?.id ?? null;
const idsDe = (outfit: Outfit) => outfit.garments.map(({ id }) => id);
const clavesDe = (opciones: readonly Outfit[]) => opciones.map((outfit) => idsDe(outfit).join('+'));
const en = (opciones: readonly Outfit[], zona: ZonaDeLook) => opciones.map(({ garments }) => enZona(garments, zona));
const idsCon = (combinaCon: Record<ZonaDeLook, readonly Garment[]>) => Object.values(combinaCon).map((lista) => lista.map(({ id }) => id));
const descartadas = (...claves: string[]): OutfitPreferences => ({
  ...NO_PREFERENCES,
  excluded: new Set(claves.map((clave) => outfitKey(clave.split('+')))),
});

it('sumar 5 accesorios no cambia con qué se combina ninguna prenda, y un accesorio no se combina', () => {
  for (const { wardrobe: placard } of placares) {
    const conAccesorios = [...cincoAccesorios, ...placard];
    for (const prenda of placard) expect(opcionesPara(prenda, conAccesorios, NO_PREFERENCES)).toEqual(opcionesPara(prenda, placard, NO_PREFERENCES));
    for (const accesorio of cincoAccesorios) expect(opcionesPara(accesorio, conAccesorios, NO_PREFERENCES)).toMatchObject({ opciones: [], falta: [] });
  }
});

describe('remera verde con 2 bermudas de jean y 6 zapatillas', () => {
  const placard = [verde, bermudaClara, bermudaOscura, ...seisZapatillas];

  it('la primera es la bermuda clara con las zapatillas verdes, en cualquier orden de carga', () => {
    // Con las verdes, las dos bermudas llegan al mismo puntaje: gana la más clara.
    for (const orden of [placard, [...placard].reverse()]) {
      const { opciones } = opcionesPara(verde, orden, NO_PREFERENCES);
      expect(idsDe(opciones[0])).toEqual(['verde', 'clara', 'verdes']);
      expect(opciones[0].title).toBe('Verde de arriba a abajo');
    }
  });

  it('las 5 van con otro calzado y las bermudas se alternan', () => {
    const { opciones } = opcionesPara(verde, placard, NO_PREFERENCES);
    expect(new Set(en(opciones, 'pies')).size).toBe(5);
    expect(en(opciones, 'piernas')).toEqual(['clara', 'oscura', 'clara', 'oscura', 'clara']);
  });

  it('cuenta las prendas de todas las ideas válidas, en el orden del placard: las rojas no van', () => {
    const { combinaCon, falta } = opcionesPara(verde, placard, NO_PREFERENCES);
    expect(idsCon(combinaCon)).toEqual([[], ['clara', 'oscura'], ['negras', 'blancas', 'verdes', 'azules', 'beige']]);
    expect(falta).toEqual([]);
  });

  it('la primera es la misma que la del mazo, y el match no cambia', async () => {
    const mazo = await new SuggestOutfits({ getAll: async () => placard } as never).execute(1);
    expect(opcionesPara(verde, placard, NO_PREFERENCES).opciones[0]).toEqual(mazo[0]);
  });
});

describe('las otras 4 son variadas', () => {
  const blanca = remera('blanca', 'Blanco');
  const cincoCalzados = ['Negro', 'Gris', 'Beige', 'Camel', 'Blanco'].map((color) => zapatillas(color, color));

  it('5 pantalones y 5 zapatillas: ningún pantalón ni calzado se repite', () => {
    const pantalones = ['Negro', 'Gris', 'Beige', 'Camel', 'Azul marino'].map((color) => pantalon(`p-${color}`, color));
    const { opciones } = opcionesPara(blanca, [...pantalones, blanca, ...cincoCalzados], NO_PREFERENCES);
    for (const zona of ['piernas', 'pies'] as const) expect(new Set(en(opciones, zona)).size).toBe(5);
  });

  it('un solo pantalón con 5 zapatillas: salen las 5', () => {
    const { opciones } = opcionesPara(blanca, [blanca, bermudaClara, ...cincoCalzados], NO_PREFERENCES);
    expect(new Set(en(opciones, 'pies')).size).toBe(5);
  });

  it('jogger tech que solo va con las blancas: se las queda, aunque con otro pantalón puntúen más', () => {
    const [jean, chino] = [pantalon('jean', 'Azul denim'), pantalon('chino', 'Negro')];
    const calzados = [zapatillas('blancas', 'Blanco'), botas('verdes', 'Verde'), botas('negras', 'Negro'), botas('marrones', 'Marrón'), botas('grises', 'Gris')];
    const puntaje = (abajo: Garment) => [...looksFor(verde, abajo, calzados.slice(0, 1), NO_PREFERENCES)][0]!.rank;
    expect(puntaje(chino)).toBeGreaterThan(puntaje(jogger));

    const { opciones } = opcionesPara(verde, [verde, jean, chino, jogger, ...calzados], NO_PREFERENCES);
    expect(clavesDe(opciones)).toContain('verde+jogger+blancas');
    expect(new Set(en(opciones, 'piernas')).size).toBe(3);
    expect(new Set(en(opciones, 'pies')).size).toBe(5);
  });

  it('jogger tech cuando solo hay botas: se ve igual, sin calzado', () => {
    const cincoBotas = ['Negro', 'Gris', 'Beige', 'Camel', 'Marrón'].map((color) => botas(color, color));
    const { opciones } = opcionesPara(blanca, [blanca, bermudaClara, jogger, ...cincoBotas], NO_PREFERENCES);
    expect(opciones).toHaveLength(5);
    expect(clavesDe(opciones)).toContain('blanca+jogger');
  });

  it('jogger tech que puntúa menos que la bermuda: no quedan más bermudas pegadas de las que hacen falta', () => {
    const calzados = [verdes, ...['Negro', 'Blanco', 'Gris', 'Beige'].map((color) => zapatillas(color, color))];
    const { opciones } = opcionesPara(verde, [verde, bermudaClara, jogger, ...calzados], NO_PREFERENCES);
    const puntajes = opciones.map(({ matchPercent }) => matchPercent);
    expect(en(opciones, 'piernas')).toEqual(['clara', 'clara', 'clara', 'jogger', 'clara']);
    expect(puntajes[3]).toBeLessThan(puntajes[4]); // por puntaje iría último
  });

  it('con un solo calzado se repite: no pasa adelante una idea sin calzado', () => {
    const jeans = ['Azul denim', 'Negro', 'Gris', 'Beige', 'Camel'].map((color) => pantalon(`jean-${color}`, color));
    const { opciones } = opcionesPara(blanca, [blanca, jogger, ...jeans, botas('negras', 'Negro')], NO_PREFERENCES);
    expect(en(opciones, 'pies')).toEqual(['negras', 'negras', 'negras', 'negras', 'negras']);
    expect(new Set(en(opciones, 'piernas')).size).toBe(5);
  });
});

it('partiendo de un pantalón, está en todas y cambian las de arriba', () => {
  const remeras = ['Blanco', 'Negro', 'Gris'].map((color) => remera(color, color));
  const { opciones, combinaCon } = opcionesPara(bermudaClara, [verde, ...remeras, bermudaOscura, bermudaClara, ...seisZapatillas], NO_PREFERENCES);
  expect(opciones).toHaveLength(5);
  expect(new Set(en(opciones, 'piernas'))).toEqual(new Set(['clara']));
  expect(new Set(en(opciones, 'torso')).size).toBe(4);
  expect(new Set(en(opciones, 'pies')).size).toBe(5);
  expect(combinaCon.piernas).toEqual([]);
  expect(combinaCon.torso).toHaveLength(4);
});

describe('partiendo de un calzado', () => {
  it('está en todas, y se ven los distintos pantalones con distintas remeras', () => {
    const remeras = ['Blanco', 'Negro', 'Gris'].map((color) => remera(color, color));
    const { opciones, combinaCon } = opcionesPara(verdes, [verde, ...remeras, bermudaClara, bermudaOscura, jogger, ...seisZapatillas], NO_PREFERENCES);
    expect(new Set(en(opciones, 'pies'))).toEqual(new Set(['verdes']));
    expect(new Set(en(opciones, 'piernas')).size).toBe(3);
    expect(new Set(en(opciones, 'torso')).size).toBe(4);
    expect(combinaCon.pies).toEqual([]);
  });

  it('botas con un jogger tech: no van, y el par sin calzado no es una opción', () => {
    const negras = botas('negras', 'Negro');
    const { opciones, combinaCon, falta } = opcionesPara(negras, [verde, jogger, negras], NO_PREFERENCES);
    expect(opciones).toEqual([]);
    expect(idsCon(combinaCon)).toEqual([[], [], []]);
    expect(falta).toEqual([]);
  });
});

describe('las descartadas hace poco', () => {
  const [negras, blancas] = seisZapatillas;

  it('van al final, después de las que puntúan menos, y siguen contando', () => {
    const placard = [verde, bermudaClara, negras, blancas, verdes];
    const { opciones, combinaCon } = opcionesPara(verde, placard, descartadas('verde+clara+verdes'));
    expect(en(opciones, 'pies')).toHaveLength(3);
    expect(en(opciones, 'pies')[2]).toBe('verdes');
    expect(combinaCon.pies).toEqual([negras, blancas, verdes]);
  });

  it('un calzado que solo queda en una descartada sale al final, antes que repetir otro', () => {
    // El jogger tech no va con las botas: solo quedan con la bermuda.
    const placard = [verde, bermudaClara, bermudaOscura, jogger, negras, blancas, verdes, seisZapatillas[5], botas('botas', 'Negro')];
    const conBotas = ['verde+clara+botas', 'verde+oscura+botas'];
    expect(clavesDe(opcionesPara(verde, placard, NO_PREFERENCES).opciones).some((clave) => clave.endsWith('botas'))).toBe(true);
    const { opciones } = opcionesPara(verde, placard, descartadas(...conBotas));
    expect(new Set(en(opciones, 'pies')).size).toBe(5);
    expect(conBotas).toContain(clavesDe(opciones)[4]);
  });

  it('un calzado descartado no hace que la ropa salga sin calzado', () => {
    for (const prenda of [verde, bermudaClara, verdes]) {
      const { opciones } = opcionesPara(prenda, [verde, bermudaClara, verdes], descartadas('verde+clara+verdes'));
      expect(clavesDe(opciones)).toEqual(['verde+clara+verdes']);
    }
  });

  it('si están todas descartadas, la primera es la mejor', () => {
    const { opciones } = opcionesPara(verde, [verde, bermudaClara, negras, verdes], descartadas('verde+clara+verdes', 'verde+clara+negras'));
    expect(clavesDe(opciones)).toEqual(['verde+clara+verdes', 'verde+clara+negras']);
  });
});

describe('cuando no hay opciones', () => {
  const vacias = { torso: [], piernas: [], pies: [] };

  it('placard vacío o una sola prenda: dice qué falta', () => {
    expect(opcionesPara(verde, [], NO_PREFERENCES)).toEqual({ prenda: verde, opciones: [], combinaCon: vacias, falta: ['piernas'] });
    expect(opcionesPara(verde, [verde], NO_PREFERENCES).falta).toEqual(['piernas']);
    expect(opcionesPara(bermudaClara, [bermudaClara], NO_PREFERENCES).falta).toEqual(['torso']);
    expect(opcionesPara(verdes, [verdes], NO_PREFERENCES)).toMatchObject({ opciones: [], falta: ['torso', 'piernas'] });
    expect(opcionesPara(verdes, [verdes, verde], NO_PREFERENCES)).toMatchObject({ opciones: [], falta: ['piernas'] });
  });

  it('campera tech + pantalón sastrero: hay ropa, pero no combina', () => {
    const campera = garment('campera', 'Campera tech negra', 'arriba', ['Negro'], { corte: 'ajustado' });
    const sastrero = garment('sastrero', 'Pantalón sastrero', 'abajo', ['Gris'], { corte: 'straight', classic: true });
    for (const prenda of [campera, sastrero]) {
      expect(opcionesPara(prenda, [campera, sastrero, verdes], NO_PREFERENCES)).toEqual({ prenda, opciones: [], combinaCon: vacias, falta: [] });
    }
  });

  it('sin calzado cargado, el outfit sale sin calzado', () => {
    const { opciones, falta } = opcionesPara(verde, [verde, bermudaClara], NO_PREFERENCES);
    expect(clavesDe(opciones)).toEqual(['verde+clara']);
    expect(falta).toEqual([]);
  });
});

it('una prenda recién cargada que todavía no está en la lista, o que está con los datos de antes', () => {
  const resto = [bermudaClara, ...seisZapatillas];
  const conLista = opcionesPara(verde, [verde, ...resto], NO_PREFERENCES);
  expect(opcionesPara(verde, resto, NO_PREFERENCES)).toEqual(conLista);
  // Antes estaba cargada como pantalón: no se combina con ella misma.
  expect(opcionesPara(verde, [{ ...verde, category: 'abajo' }, ...resto], NO_PREFERENCES)).toEqual(conLista);
});

it('con placares al azar, no hay un grupo de 5 mejor (probándolos todos)', () => {
  let seed = 20261231;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const una = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const varias = (max: number, crear: (i: number) => Garment) => Array.from({ length: 1 + Math.floor(random() * max) }, (_, i) => crear(i));
  const grupos = <T>(items: readonly T[], cuantos: number): T[][] =>
    cuantos === 0 ? [[]] : items.flatMap((item, i) => grupos(items.slice(i + 1), cuantos - 1).map((resto) => [item, ...resto]));

  for (let vuelta = 0; vuelta < 150; vuelta++) {
    const color = () => una(GARMENT_COLORS).name;
    const soloBotas = random() < 0.3; // con varios joggers, hay ideas sin calzado
    const placard = [
      ...varias(4, (i) => remera(`r${i}`, color())),
      ...varias(4, (i) => (random() < 0.4 ? { ...jogger, id: `p${i}` } : pantalon(`p${i}`, color()))),
      ...varias(5, (i) => (soloBotas || random() < 0.4 ? botas(`z${i}`, color()) : zapatillas(`z${i}`, color()))),
    ];
    const prenda = una(placard);
    const zona = CATEGORY_ZONE[prenda.category];
    const de = (otra: ZonaDeLook) => (otra === zona ? [prenda] : placard.filter(({ category }) => CATEGORY_ZONE[category] === otra));
    const ideas = de('torso').flatMap((arriba) =>
      de('piernas').flatMap((abajo) =>
        [...looksFor(arriba, abajo, de('pies'), NO_PREFERENCES)].flatMap((look) =>
          look?.garments.includes(prenda) ? { rank: look.rank, garments: look.garments, clave: look.garments.map(({ id }) => id).join('+') } : [],
        ),
      ),
    );
    type Idea = (typeof ideas)[number];
    const fuera = new Set(ideas.filter(() => random() < 0.3).map(({ clave }) => clave));
    const { opciones } = opcionesPara(prenda, placard, descartadas(...fuera));
    const elegidas = clavesDe(opciones).map((clave) => ideas.find((idea) => idea.clave === clave)!);

    // La mejor primero, las descartadas al final, ninguna repetida y ninguna de menos.
    const quedan = ideas.filter(({ clave }) => !fuera.has(clave));
    expect(new Set(elegidas).size).toBe(Math.min(MAX_OPCIONES, ideas.length));
    if (elegidas.length === 0) continue;
    expect(elegidas[0].rank).toBe(Math.max(...(quedan.length > 0 ? quedan : ideas).map(({ rank }) => rank)));
    const rechazadas = elegidas.map(({ clave }) => fuera.has(clave));
    expect(rechazadas).toEqual([...rechazadas].sort());

    const [zonaA, zonaB]: ZonaDeLook[] = zona === 'pies' ? ['piernas', 'torso'] : ['pies', zona === 'torso' ? 'piernas' : 'torso'];
    const distintas = (grupo: readonly Idea[], otra: ZonaDeLook) => new Set(grupo.flatMap(({ garments }) => enZona(garments, otra) ?? [])).size;
    /** [repetidas habiendo otra sin mostrar, descartadas, distintas de la otra zona, puntaje], para comparar en ese orden. */
    const valor = (grupo: readonly Idea[]) => {
      const con = grupo.filter(({ garments }) => enZona(garments, zonaA) !== null).length;
      const sinMostrar = distintas(ideas, zonaA) - distintas(grupo, zonaA);
      return [
        -Math.min(con - distintas(grupo, zonaA), sinMostrar),
        -grupo.filter(({ clave }) => fuera.has(clave)).length,
        distintas(grupo, zonaB),
        grupo.reduce((total, { rank }) => total + rank, 0),
      ];
    };
    const comparar = (a: number[], b: number[]) => a.map((n, j) => n - b[j]).find((resta) => Math.abs(resta) > 1e-6) ?? 0;
    const resto = ideas.filter((idea) => idea !== elegidas[0]);
    const mejor = grupos(resto, elegidas.length - 1)
      .map((grupo) => valor([elegidas[0], ...grupo]))
      .reduce((a, b) => (comparar(b, a) > 0 ? b : a));
    expect({ vuelta, valor: valor(elegidas), comparado: comparar(valor(elegidas), mejor), mejor }).toMatchObject({ comparado: 0 });
  }
});
