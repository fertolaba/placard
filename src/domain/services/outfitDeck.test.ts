import type { Garment, GarmentCategory } from '../entities/Garment';
import { azar } from '../testing/catorcePrendas';
import { arrangeDeck, DIVERSITY_RUN, MAX_IDEAS_PER_PAIR, orderByMatch } from './outfitDeck';

function garment(id: string, category: GarmentCategory): Garment {
  return {
    id,
    name: id,
    category,
    colorHex: '#26262B',
    colorName: 'Negro',
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
  };
}

type Look = { garments: Garment[] };
const look = (top: string, bottom: string, shoe?: string): Look => ({
  garments: [garment(top, 'arriba'), garment(bottom, 'abajo'), ...(shoe ? [garment(shoe, 'calzado')] : [])],
});
const topOf = ({ garments }: Look) => garments[0].id;
const bottomOf = ({ garments }: Look) => garments[1].id;
const shoeOf = ({ garments }: Look) => garments[2]?.id;
const pairOf = (item: Look) => `${topOf(item)}+${bottomOf(item)}`;
const nameOf = ({ garments }: Look) => garments.map(({ id }) => id).join('+');
const times = (items: readonly (string | undefined)[], id: string | undefined) => items.filter((item) => item === id).length;

/** Todas las combinaciones, en el orden de las listas. */
const every = (tops: string[], bottoms: string[], shoes: string[]) =>
  tops.flatMap((top) => bottoms.flatMap((bottom) => shoes.map((shoe) => look(top, bottom, shoe))));

describe('arrangeDeck', () => {
  it(`nunca más de ${DIVERSITY_RUN} ideas seguidas con la misma prenda de arriba`, () => {
    const ranked = [look('remera', 'jean'), look('remera', 'pantalon'), look('remera', 'cargo'), look('buzo', 'jean')];
    const tops = arrangeDeck(ranked).map(topOf);
    expect(tops).toHaveLength(4);
    expect(tops.slice(0, 3)).toContain('buzo');
    expect(tops.slice(1)).toContain('buzo');
  });

  it('con una sola prenda de arriba no puede cumplirse: respeta el orden y no saca ideas', () => {
    const ranked = [look('remera', 'jean'), look('remera', 'pantalon'), look('remera', 'cargo')];
    expect(arrangeDeck(ranked)).toEqual(ranked);
  });

  it('dos remeras, cuatro pantalones y un calzado: ninguna prenda sale tres veces seguidas', () => {
    const deck = arrangeDeck(every(['remera', 'buzo'], ['jean', 'negro', 'gris', 'cargo'], ['zapas']));
    expect(deck).toHaveLength(8);
    for (let i = DIVERSITY_RUN; i < deck.length; i++) {
      const window = deck.slice(i - DIVERSITY_RUN, i + 1);
      for (const idOf of [topOf, bottomOf]) expect(new Set(window.map(idOf)).size).toBeGreaterThan(1);
    }
  });

  it('las primeras ideas no repiten ni la prenda de arriba ni el calzado, aunque las mejores sean todas con el mismo', () => {
    const ranked = ['blancas', 'negras', 'rojas'].flatMap((shoe) => every(['remera', 'buzo', 'camisa'], ['jean', 'negro'], [shoe]));
    const first = arrangeDeck(ranked).slice(0, 3);
    expect(nameOf(first[0])).toBe('remera+jean+blancas'); // la mejor va primero
    expect(new Set(first.map(topOf)).size).toBe(3);
    expect(new Set(first.map(shoeOf)).size).toBe(3);
  });

  it('una remera que solo va con un calzado se lo queda en la primera vuelta', () => {
    const ranked = [look('buzo', 'jean', 'blancas'), look('buzo', 'jean', 'negras'), look('verde', 'jean', 'blancas')];
    expect(arrangeDeck(ranked).slice(0, 2).map(nameOf).sort()).toEqual(['buzo+jean+negras', 'verde+jean+blancas']);
  });

  it('todas las de arriba salen antes de repetir una, aunque dos vayan con un solo calzado', () => {
    // Dos remeras que solo van con las blancas necesitan otra en el medio: hay que guardarles una.
    const ranked = [...every(['a', 'b'], ['jean'], ['blancas', 'negras']), ...every(['verde', 'oliva'], ['jean'], ['blancas'])];
    const deck = arrangeDeck(ranked);
    expect(new Set(deck.slice(0, 4).map(topOf)).size).toBe(4);
    const shoes = deck.map(shoeOf);
    shoes.slice(1).forEach((shoe, i) => expect(shoe).not.toBe(shoes[i]));
  });

  it(`un solo par con cinco calzados sale ${MAX_IDEAS_PER_PAIR} veces, con los mejores`, () => {
    const ranked = every(['remera'], ['jean'], ['a', 'b', 'c', 'd', 'e']);
    expect(arrangeDeck(ranked).map(shoeOf)).toEqual(['a', 'b', 'c']);
  });

  it('con dos calzados van alternados, mitad y mitad', () => {
    const shoes = arrangeDeck(every(['remera', 'buzo'], ['jean', 'negro'], ['blancas', 'negras'])).map(shoeOf);
    expect(shoes).toHaveLength(8);
    expect(times(shoes, 'blancas')).toBe(4);
    shoes.slice(1).forEach((shoe, i) => expect(shoe).not.toBe(shoes[i]));
  });

  it('una idea de más que rompería la variedad no entra', () => {
    // El par con las blancas y con las negras ya salió: otra con las blancas quedaría pegada o pasaría de la mitad.
    const ranked = [look('remera', 'jean', 'blancas'), look('remera', 'negro', 'blancas'), look('remera', 'negro', 'negras')];
    expect(arrangeDeck(ranked).map(nameOf)).toEqual(['remera+jean+blancas', 'remera+negro+negras']);
  });

  it('un par que solo va con un calzado aparece aunque ese calzado pase de su parte', () => {
    const ranked = [...every(['a', 'b', 'c', 'd'], ['jean'], ['blancas']), look('a', 'jean', 'negras'), look('b', 'jean', 'rojas')];
    expect(new Set(arrangeDeck(ranked).map(pairOf)).size).toBe(4);
  });

  it('corta en el límite y no arma nada sin ideas', () => {
    expect(arrangeDeck(every(['remera', 'buzo'], ['jean', 'negro'], ['a', 'b', 'c']), 6)).toHaveLength(6);
    expect(arrangeDeck([])).toEqual([]);
  });
});

describe('arrangeDeck con placares al azar', () => {
  const random = azar(20261231);
  const upTo = (max: number) => 1 + Math.floor(random() * max);
  const names = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => `${prefix}${index}`);

  const closets = Array.from({ length: 400 }, () => {
    const [validShoe, validPair] = [0.3 + random() * 0.7, 0.5 + random() * 0.5];
    const shoes = names('z', upTo(7) - 1);
    const looks = names('r', upTo(8)).flatMap((top) =>
      names('p', upTo(5)).flatMap((bottom) => {
        if (random() > validPair) return [];
        const going = shoes.filter(() => random() < validShoe);
        return going.length > 0 ? going.map((shoe) => look(top, bottom, shoe)) : [look(top, bottom)];
      }),
    );
    // De mejor a peor, mezcladas.
    const ranked = looks.map((item) => ({ item, rank: random() })).sort((a, b) => b.rank - a.rank);
    return { ranked: ranked.map(({ item }) => item), limit: 5 + Math.floor(random() * 40) };
  });

  it(`no repite ideas, respeta el límite y no pasa de ${MAX_IDEAS_PER_PAIR} por par`, () => {
    for (const { ranked, limit } of closets) {
      const deck = arrangeDeck(ranked, limit);
      const pairs = deck.map(pairOf);
      expect(new Set(deck.map(nameOf)).size).toBe(deck.length);
      expect(deck.length).toBeLessThanOrEqual(limit);
      for (const pair of pairs) expect(times(pairs, pair)).toBeLessThanOrEqual(MAX_IDEAS_PER_PAIR);
    }
  });

  it('todo par, toda prenda de arriba y todo calzado con una idea válida aparece si entra en el límite', () => {
    for (const { ranked, limit } of closets) {
      const deck = arrangeDeck(ranked, limit);
      const shown = (idOf: (item: Look) => string | undefined) => new Set(deck.map(idOf));
      const all = (idOf: (item: Look) => string | undefined) => [...new Set(ranked.map(idOf))].filter((id) => id !== undefined);
      const [tops, pairs, shoes] = [all(topOf), all(pairOf), all(shoeOf)];
      if (tops.length + shoes.length <= limit) expect(tops.filter((top) => !shown(topOf).has(top))).toEqual([]);
      if (pairs.length + shoes.length <= limit) expect(pairs.filter((pair) => !shown(pairOf).has(pair))).toEqual([]);
      if (tops.length + shoes.length > limit) continue;
      for (const shoe of shoes.filter((id) => !shown(shoeOf).has(id))) {
        // Solo puede faltar si todos sus pares ya salieron el máximo de veces.
        const full = ranked.filter((item) => shoeOf(item) === shoe).map((item) => times(deck.map(pairOf), pairOf(item)));
        expect(Math.min(...full)).toBe(MAX_IDEAS_PER_PAIR);
      }
    }
  });
});

describe('orderByMatch', () => {
  /** "remera+jean+blancas 97", con lo aprendido si hay: "remera+jean+blancas 97 2.5". */
  const idea = (text: string) => {
    const [names, match, learned = '0'] = text.split(' ');
    const [top, bottom, shoe] = names.split('+');
    return { ...look(top, bottom, shoe), match: Number(match), learned: Number(learned) };
  };
  const ordered = (...texts: string[]) => orderByMatch(texts.map(idea), (item) => item).map(nameOf);
  /** Cuántas veces queda pegado el calzado (si hay más de uno) o la prenda de arriba. */
  const repeatsIn = (looks: readonly Look[]) => {
    const shoes = new Set(looks.map(shoeOf).filter((shoe) => shoe !== undefined)).size;
    return looks.slice(1).reduce((total, item, i) => {
      const sameShoe = shoes > 1 && shoeOf(item) !== undefined && shoeOf(item) === shoeOf(looks[i]);
      return total + Number(topOf(item) === topOf(looks[i])) + Number(sameShoe);
    }, 0);
  };

  it('va de mayor a menor match, aunque queden pegados el calzado y la prenda de arriba', () => {
    expect(ordered('buzo+jean+negras 90', 'remera+jean+blancas 95', 'remera+negro+blancas 97')).toEqual([
      'remera+negro+blancas',
      'remera+jean+blancas',
      'buzo+jean+negras',
    ]);
  });

  it('a igual match gana lo aprendido, que nunca le gana a un punto más de match', () => {
    expect(ordered('a+jean+blancas 95 -2', 'b+jean+negras 95 4', 'c+jean+rojas 96 -21', 'd+jean+azules 95 1.5')).toEqual([
      'c+jean+rojas',
      'b+jean+negras',
      'd+jean+azules',
      'a+jean+blancas',
    ]);
  });

  it('una diferencia de redondeo en lo aprendido es un empate: queda el orden en que vienen', () => {
    expect(ordered(`a+jean+blancas 95 ${0.1 + 0.2}`, 'b+jean+negras 95 0.3', `c+jean+rojas 95 ${0.3 + 1e-12}`)).toEqual([
      'a+jean+blancas',
      'b+jean+negras',
      'c+jean+rojas',
    ]);
  });

  it('a igual todo, no deja pegados ni el calzado ni la prenda de arriba, y cambia lo justo', () => {
    expect(ordered('a+jean+blancas 95', 'a+negro+negras 95', 'b+jean+negras 95', 'c+jean+rojas 95')).toEqual([
      'a+jean+blancas',
      'b+jean+negras',
      'c+jean+rojas',
      'a+negro+negras',
    ]);
    const sinRepetidas = ['a+jean+blancas 95', 'b+jean+negras 95', 'a+negro+blancas 95', 'c+jean+rojas 95'];
    expect(ordered(...sinRepetidas)).toEqual(sinRepetidas.map((text) => text.split(' ')[0])); // ya estaban bien: no se tocan
  });

  it('también mira la última de las que tienen más match, y la primera de las que tienen menos', () => {
    expect(ordered('a+jean+blancas 97', 'a+negro+negras 95', 'b+jean+blancas 95', 'c+jean+rojas 95')).toEqual([
      'a+jean+blancas',
      'c+jean+rojas',
      'a+negro+negras',
      'b+jean+blancas',
    ]);
    expect(ordered('a+jean+blancas 97', 'b+jean+negras 97', 'b+jean+rojas 95')).toEqual(['b+jean+negras', 'a+jean+blancas', 'b+jean+rojas']);
  });

  it('con un solo calzado, o sin calzado, solo cuenta la prenda de arriba', () => {
    expect(ordered('a+jean+blancas 95', 'b+jean+blancas 95', 'a+negro+blancas 95')).toEqual(['a+jean+blancas', 'b+jean+blancas', 'a+negro+blancas']);
    expect(ordered('a+jean 95', 'a+negro 95', 'b+jean 95')).toEqual(['a+jean', 'b+jean', 'a+negro']);
    expect(ordered()).toEqual([]);
  });

  it('60 empatadas que llegan agrupadas por remera: ninguna queda pegada', () => {
    const looks = every(['a', 'b', 'c'], ['jean', 'negro', 'gris', 'cargo'], ['v', 'w', 'x', 'y', 'z']);
    const deck = orderByMatch(looks, ({ garments }) => ({ garments, match: 100, learned: 0 }));
    expect(new Set(deck)).toEqual(new Set(looks));
    expect(repeatsIn(deck)).toBe(0);
    expect(orderByMatch(looks, ({ garments }) => ({ garments, match: 100, learned: 0 }))).toEqual(deck); // siempre igual
  });

  it('con mazos al azar, no hay un orden con menos repetidas pegadas (probándolos todos)', () => {
    const random = azar(20261231);
    const upTo = (max: number) => 1 + Math.floor(random() * max);
    type Ranked = Look & { match: number };
    /** El mínimo entre todos los órdenes que van de mayor a menor match. */
    const fewest = (left: readonly Ranked[], before: readonly Look[] = []): number => {
      if (left.length === 0) return repeatsIn(before);
      const top = Math.max(...left.map(({ match }) => match));
      return Math.min(...left.filter(({ match }) => match === top).map((item) => fewest(left.filter((other) => other !== item), [...before, item])));
    };
    let avoided = 0;
    for (let round = 0; round < 250; round++) {
      const [tops, bottoms, shoes] = [upTo(4), upTo(3), upTo(4)];
      const pool = every(
        Array.from({ length: tops }, (_, i) => `r${i}`),
        Array.from({ length: bottoms }, (_, i) => `p${i}`),
        Array.from({ length: shoes }, (_, i) => `z${i}`),
      );
      const looks = pool
        .map((item) => ({ item, at: random() }))
        .sort((a, b) => a.at - b.at)
        .slice(0, upTo(7))
        .map(({ item }): Ranked => ({ ...item, match: 95 + upTo(2) }));
      const deck = orderByMatch(looks, (item) => ({ ...item, learned: 0 }));
      expect(deck.map(({ match }) => match)).toEqual(looks.map(({ match }) => match).sort((a, b) => b - a));
      expect({ round, repeats: repeatsIn(deck) }).toEqual({ round, repeats: fewest(looks) });
      if (repeatsIn(deck) < repeatsIn([...looks].sort((a, b) => b.match - a.match))) avoided++;
    }
    expect(avoided).toBeGreaterThan(50);
  });
});
