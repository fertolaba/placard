import { CATEGORY_ZONE, type BodyZone, type Garment } from '../entities/Garment';

/**
 * El mazo por color, en dos pasos: arrangeDeck elige qué ideas salen y orderByMatch las pone de mayor a menor match.
 *
 * arrangeDeck recibe todas las ideas válidas, de mejor a peor, y arma un mazo variado:
 *
 * 1. Cobertura: primero ideas que no repiten ni la prenda de arriba ni el calzado mientras se pueda, y después las prendas de arriba
 *    o los calzados que faltan. Todo lo que tiene al menos una idea válida aparece.
 * 2. Rondas: los pares arriba + abajo que todavía no salieron, después la segunda idea de cada par y después la tercera.
 *
 * Al elegir la siguiente se cuidan las reglas de RULES, que mandan sobre la ronda y el puntaje. Una idea de más (su par y su calzado ya
 * salieron) que rompería una de las tres primeras no entra: el mazo termina antes. El orden en que las da decide después entre las que
 * empatan en todo.
 */

/** Lo máximo que sale un mismo arriba + abajo, cada vez con otro calzado. */
export const MAX_IDEAS_PER_PAIR = 3;
/** Nunca más de esta cantidad de ideas seguidas con la misma prenda de arriba o de abajo. */
export const DIVERSITY_RUN = 2;

/** Lo que cuesta romper cada regla: cada una pesa más que todas las de abajo juntas, y la última pesa más que la ronda (0 a 2). */
const RULES = {
  leavesOut: 128, // después no entraría un calzado o un par que todavía puede salir
  samePair: 64, // el mismo arriba + abajo que la anterior
  sameShoe: 32, // el mismo calzado que la anterior
  overShare: 16, // un calzado en más de un tercio del mazo
  repeatsEarly: 8, // repite una prenda de arriba o un calzado cuando todavía faltan otros, u obliga a hacerlo después
  longRun: 4, // más de DIVERSITY_RUN seguidas con la misma prenda de arriba o de abajo
} as const;
/** Desde acá, una idea de más no entra. */
const BREAKS_VARIETY = RULES.overShare;

/** Una idea con sus prendas numeradas. */
interface Idea {
  top: number;
  bottom: number;
  shoe: number | null;
  pair: number;
}

/** Todas las ideas y qué va con qué. */
interface Pool {
  ideas: readonly Idea[];
  tops: number;
  pairs: number;
  pairSizes: readonly number[]; // cuántas ideas tiene cada par
  shoeTops: readonly (readonly number[])[]; // calzado → las prendas de arriba con las que tiene alguna idea
  shoePairs: readonly (readonly number[])[]; // calzado → sus pares
  onlyShoe: readonly (number | null)[]; // prenda de arriba → su calzado, si todas sus ideas son con ese
}

function buildPool(looks: readonly { garments: readonly Garment[] }[]): Pool {
  const numbering = () => {
    const numbers = new Map<string, number>();
    const numberOf = (key: string) => numbers.get(key) ?? (numbers.set(key, numbers.size), numbers.size - 1);
    return { numbers, numberOf };
  };
  const [tops, bottoms, shoes, pairs] = [numbering(), numbering(), numbering(), numbering()];
  const ideas = looks.map(({ garments }): Idea => {
    const idIn = (zone: BodyZone) => garments.find((garment) => CATEGORY_ZONE[garment.category] === zone)?.id;
    const top = tops.numberOf(idIn('torso') ?? '');
    const bottom = bottoms.numberOf(idIn('piernas') ?? '');
    const shoe = idIn('pies');
    return { top, bottom, shoe: shoe === undefined ? null : shoes.numberOf(shoe), pair: pairs.numberOf(`${top}|${bottom}`) };
  });
  const pairSizes = new Array<number>(pairs.numbers.size).fill(0);
  const shoeTops = Array.from({ length: shoes.numbers.size }, () => new Set<number>());
  const shoePairs = Array.from({ length: shoes.numbers.size }, () => new Set<number>());
  for (const { top, shoe, pair } of ideas) {
    pairSizes[pair]++;
    if (shoe === null) continue;
    shoeTops[shoe].add(top);
    shoePairs[shoe].add(pair);
  }
  const onlyShoe = Array.from({ length: tops.numbers.size }, (_, top) => {
    const options = new Set(ideas.filter((idea) => idea.top === top).map(({ shoe }) => shoe));
    return options.size === 1 ? [...options][0] : null;
  });
  return {
    ideas,
    onlyShoe,
    tops: tops.numbers.size,
    pairs: pairs.numbers.size,
    pairSizes,
    shoeTops: shoeTops.map((set) => [...set]),
    shoePairs: shoePairs.map((set) => [...set]),
  };
}

/** A cuántos de estos calzados se les puede dar un lugar a la vez (el emparejamiento máximo, con el algoritmo de Kuhn). */
function maxPlaced(shoes: readonly number[], options: readonly (readonly number[])[], room: (option: number) => number): number {
  const holders = new Map<number, number[]>();
  const place = (shoe: number, visited: Set<number>): boolean => {
    for (const option of options[shoe]) {
      if (visited.has(option)) continue;
      visited.add(option);
      const inside = holders.get(option) ?? [];
      if (inside.length < room(option)) {
        holders.set(option, [...inside, shoe]);
        return true;
      }
      // Lleno: se prueba mudar a uno de los que están.
      const moved = inside.findIndex((other) => place(other, visited));
      if (moved < 0) continue;
      inside[moved] = shoe;
      return true;
    }
    return false;
  };
  return shoes.filter((shoe) => place(shoe, new Set())).length;
}

/** Cuántas veces puede salir un calzado en un mazo de `size` ideas: un tercio; la mitad si hay dos y sin tope si hay uno solo. */
function shoeShare(size: number, shoes: number): number {
  if (shoes < 2) return Infinity;
  return shoes === 2 ? Math.ceil(size / 2) : Math.max(1, Math.floor(size / 3));
}

/** Arma un mazo de hasta `size` ideas (las posiciones en el pozo). Sale más corto si las que quedan romperían la variedad. */
function deal(pool: Pool, size: number): number[] {
  const { ideas } = pool;
  const shoes = pool.shoePairs.length;
  const share = shoeShare(size, shoes);
  const deck: number[] = [];
  const used = new Set<number>();
  // Cuántas veces salió cada una, y cuántas faltan estrenar.
  const topShown = new Array<number>(pool.tops).fill(0);
  const pairShown = new Array<number>(pool.pairs).fill(0);
  const shoeShown = new Array<number>(shoes).fill(0);
  let pendingTops = pool.tops;
  let pendingPairs = pool.pairs;
  let coveredAt = Infinity; // desde qué lugar ya salieron todas las prendas de arriba y todos los calzados

  const isAvailable = (index: number) => !used.has(index) && pairShown[ideas[index].pair] < MAX_IDEAS_PER_PAIR;
  const isNewShoe = ({ shoe }: Idea) => shoe !== null && shoeShown[shoe] === 0;
  const isMissing = (idea: Idea) => pairShown[idea.pair] === 0 || isNewShoe(idea); // si no, es una idea de más
  const isOverShare = ({ shoe }: Idea) => shoe !== null && shoeShown[shoe] >= share;
  const hasSamePair = (a: Idea, b: Idea | undefined) => a.pair === b?.pair;
  const hasSameShoe = (a: Idea, b: Idea | undefined) => shoes > 1 && a.shoe !== null && a.shoe === b?.shoe;

  /** Si poniendo esta idea en ese lugar quedan más de DIVERSITY_RUN seguidas con la misma prenda de arriba o de abajo. */
  const makesRun = (idea: Idea, place = deck.length) =>
    (['top', 'bottom'] as const).some((zone) => {
      const isSame = (index: number | undefined) => index !== undefined && ideas[index][zone] === idea[zone];
      let [from, to] = [place, place];
      while (isSame(deck[from - 1])) from--;
      while (isSame(deck[to])) to++;
      return to - from >= DIVERSITY_RUN;
    });

  /**
   * Si las prendas de arriba que faltarían después de `next` pueden salir una atrás de la otra sin pegar el calzado: las que van con
   * uno solo necesitan otras en el medio.
   */
  const canAlternate = (next?: Idea): boolean => {
    const last = next ?? (ideas[deck[deck.length - 1]] as Idea | undefined);
    const tied = new Map<number, number>();
    let waiting = 0;
    for (let top = 0; top < pool.tops; top++) {
      if (topShown[top] > 0 || top === next?.top) continue;
      waiting++;
      const shoe = pool.onlyShoe[top];
      if (shoe !== null) tied.set(shoe, (tied.get(shoe) ?? 0) + 1);
    }
    return shoes < 2 || [...tied].every(([shoe, count]) => count <= waiting - count + (last?.shoe === shoe ? 0 : 1));
  };

  /** Lo que queda por cubrir si ya hubiera salido `next` (o ahora mismo, sin `next`), y si entra en los lugares que quedan. */
  const outlook = (next?: Idea) => {
    const slots = size - deck.length - (next ? 1 : 0);
    const pendingShoes = [...shoeShown.keys()].filter((shoe) => shoeShown[shoe] === 0 && shoe !== next?.shoe);
    const tops = pendingTops - (next && topShown[next.top] === 0 ? 1 : 0);
    const pairs = pendingPairs - (next && pairShown[next.pair] === 0 ? 1 : 0);
    const times = (pair: number) => pairShown[pair] + (pair === next?.pair ? 1 : 0);
    // Los calzados que todavía pueden salir, y cuántos pueden hacerlo a la vez que una prenda de arriba o que un par que falta.
    const reachable = maxPlaced(pendingShoes, pool.shoePairs, (pair) => MAX_IDEAS_PER_PAIR - times(pair));
    const debuts = maxPlaced(pendingShoes, pool.shoeTops, (top) => (topShown[top] > 0 || top === next?.top ? 0 : 1));
    const withNewPair = pairs > slots ? 0 : maxPlaced(pendingShoes, pool.shoePairs, (pair) => (times(pair) === 0 ? 1 : 0));
    return {
      reachable,
      debuts,
      garmentsFit: tops + reachable - debuts <= slots,
      pairsFit: pairs + reachable - withNewPair <= slots,
      topsAlternate: canAlternate(next),
    };
  };
  type Outlook = ReturnType<typeof outlook>;

  const leavesOut = (idea: Idea, now: Outlook, after = outlook(idea)) =>
    after.reachable < now.reachable - (isNewShoe(idea) ? 1 : 0) ||
    (now.garmentsFit && !after.garmentsFit) ||
    (now.pairsFit && !after.pairsFit);

  /** La idea que menos rompe para ir al final; a igualdad, la de la ronda más temprana y la que más puntúa. null si no hay. */
  const cheapest = (now: Outlook): { index: number; cost: number } | null => {
    // Una idea de la ronda más temprana que queda y que no rompe nada ya no se puede mejorar.
    const floor = Math.min(...pairShown.filter((times, pair) => times < Math.min(pool.pairSizes[pair], MAX_IDEAS_PER_PAIR)));
    const last = ideas[deck[deck.length - 1]] as Idea | undefined;
    let best: { index: number; cost: number } | null = null;
    for (let index = 0; index < ideas.length && !(best && best.cost <= floor); index++) {
      if (!isAvailable(index)) continue;
      const idea = ideas[index];
      let cost = pairShown[idea.pair];
      if (hasSamePair(idea, last)) cost += RULES.samePair;
      if (hasSameShoe(idea, last)) cost += RULES.sameShoe;
      if (isOverShare(idea)) cost += RULES.overShare;
      if (cost >= BREAKS_VARIETY && !isMissing(idea)) continue;
      if (makesRun(idea)) cost += RULES.longRun;
      const isDebut = topShown[idea.top] === 0 && isNewShoe(idea);
      const covers = topShown[idea.top] === 0 || isNewShoe(idea);
      const repeats = now.debuts > 0 ? !isDebut : !covers && pendingTops + now.reachable > 0;
      if (repeats) cost += RULES.repeatsEarly;
      if (best && cost >= best.cost) continue;
      // Lo que falta es más lento de calcular: solo si la idea todavía puede ganar.
      const after = outlook(idea);
      const takesTwo = isDebut && after.debuts < now.debuts - 1; // les saca el estreno a otros dos
      if (!repeats && (takesTwo || (now.topsAlternate && !after.topsAlternate))) cost += RULES.repeatsEarly;
      if (leavesOut(idea, now, after)) cost += RULES.leavesOut;
      if (!best || cost < best.cost) best = { index, cost };
    }
    return best;
  };

  /**
   * El último lugar, entre las que ya están, donde esta idea no queda pegada a su par ni a su calzado; null si no hay. Una de más va
   * recién cuando ya salieron todas las prendas, y ninguna adelanta una prenda de arriba repetida a otra que falta. La primera elegida,
   * que es de las mejores, solo cambia como último recurso.
   */
  const gapFor = (idea: Idea, lastResort: boolean): number | null => {
    const first = !isMissing(idea) ? coveredAt : lastResort ? 0 : 1;
    for (let place = deck.length - 1; place >= first; place--) {
      const neighbors = [ideas[deck[place - 1]], ideas[deck[place]]];
      if (neighbors.some((other) => hasSamePair(idea, other) || hasSameShoe(idea, other))) continue;
      if (!lastResort && place < coveredAt && topShown[idea.top] > 0) continue;
      if (lastResort || !makesRun(idea, place)) return place;
    }
    return null;
  };

  /** Una idea que entra más arriba sin romper la variedad: `preferred` si se puede; si no, la que más puntúa. */
  const squeezeIn = (preferred: number[], now: Outlook, lastResort: boolean): { index: number; place: number } | null => {
    for (const index of [...preferred, ...ideas.keys()]) {
      if (!isAvailable(index) || isOverShare(ideas[index])) continue;
      const place = gapFor(ideas[index], lastResort);
      if (place !== null && !leavesOut(ideas[index], now)) return { index, place };
    }
    return null;
  };

  while (deck.length < size) {
    const now = outlook();
    if (pendingTops + now.reachable === 0) coveredAt = Math.min(coveredAt, deck.length);
    const best = cheapest(now);
    const preferred = best ? [best.index] : [];
    const breaksVariety = !best || best.cost >= RULES.sameShoe; // un calzado que pasa de su parte pasa igual en cualquier lugar
    const breaksRun = best !== null && (best.cost & RULES.longRun) > 0;
    // Si al final toda idea rompe una regla, quizás alguna entra más arriba.
    const next =
      (breaksVariety || breaksRun ? squeezeIn(preferred, now, false) : null) ??
      (breaksVariety ? squeezeIn(preferred, now, true) : null) ??
      (best && { index: best.index, place: deck.length });
    if (!next) break;

    const { top, shoe, pair } = ideas[next.index];
    deck.splice(next.place, 0, next.index);
    used.add(next.index);
    if (next.place < coveredAt) coveredAt++;
    if (topShown[top]++ === 0) pendingTops--;
    if (pairShown[pair]++ === 0) pendingPairs--;
    if (shoe !== null) shoeShown[shoe]++;
  }
  return deck;
}

/** Cuántas veces un mazo rompe la variedad: el mismo par o el mismo calzado pegados, y los calzados que pasan de su parte. */
function flaws(pool: Pool, deck: readonly number[]): number {
  const shoes = pool.shoePairs.length;
  const share = shoeShare(deck.length, shoes);
  const times = new Map<number, number>();
  return deck.reduce((total, index, i) => {
    const { pair, shoe } = pool.ideas[index];
    const last = i > 0 ? pool.ideas[deck[i - 1]] : null;
    if (last?.pair === pair) total++;
    if (shoe === null || shoes < 2) return total;
    times.set(shoe, (times.get(shoe) ?? 0) + 1);
    return total + (last?.shoe === shoe ? 1 : 0) + (times.get(shoe)! > share ? 1 : 0);
  }, 0);
}

/** Las ideas que salen en el mazo, en un orden variado (el que se ve lo pone orderByMatch). `ranked` son todas las válidas, de mejor a peor. */
export function arrangeDeck<T extends { garments: readonly Garment[] }>(ranked: readonly T[], limit = ranked.length): T[] {
  const pool = buildPool(ranked);
  const covered = (deck: readonly number[]) =>
    new Set(deck.map((index) => pool.ideas[index].pair)).size + new Set(deck.flatMap((index) => pool.ideas[index].shoe ?? [])).size;
  const longest = Math.min(limit, pool.pairSizes.reduce((total, ideas) => total + Math.min(ideas, MAX_IDEAS_PER_PAIR), 0));
  let best = deal(pool, longest);
  let bestFlaws = flaws(pool, best);
  // El tercio es sobre las ideas que salen: a veces un mazo un poco más corto lo cumple. Nunca tan corto que falte un par o un calzado.
  for (let size = longest - 1; size > 0 && bestFlaws > 0; size--) {
    const deck = deal(pool, size);
    if (covered(deck) < covered(best)) break;
    const deckFlaws = flaws(pool, deck);
    if (deckFlaws < bestFlaws) [best, bestFlaws] = [deck, deckFlaws];
  }
  return best.map((index) => ranked[index]);
}

/** Lo que decide el lugar de una idea. */
export interface DeckPlace {
  garments: readonly Garment[];
  match: number; // el porcentaje que se muestra
  learned: number; // cuánto le gusta a la persona, según lo aprendido (ver learnedPoints)
}

/** Una diferencia más chica que esta en lo aprendido es por los decimales: es un empate. */
const SAME_LEARNED = 1e-9;

/**
 * El orden en que se ven las ideas, en el mazo y en "Por estilo": siempre de mayor a menor match. A igual match, primero lo que más le
 * gusta a la persona; si también empatan en eso, se acomodan para no dejar pegadas dos con el mismo calzado ni con la misma prenda de
 * arriba, y en cada lugar va la primera de `looks` que se pueda.
 */
export function orderByMatch<T>(looks: readonly T[], placeOf: (look: T) => DeckPlace): T[] {
  const places = looks.map(placeOf);
  const sorted = [...looks.keys()].sort((a, b) => places[b].match - places[a].match || places[b].learned - places[a].learned);
  const ties: number[][] = [];
  sorted.forEach((index, i) => {
    const [place, previous] = [places[index], places[sorted[i - 1]]];
    if (i > 0 && place.match === previous.match && previous.learned - place.learned < SAME_LEARNED) ties[ties.length - 1].push(index);
    else ties.push([index]);
  });
  const inOrder = ties.map((tie) => tie.sort((a, b) => a - b));
  return spread(buildPool(places), inOrder).map((index) => looks[index]);
}

/** Cuántos órdenes a medio armar se siguen a la vez, como máximo. Con más casi no se separan mejor, y tarda el triple. */
const MAX_PATHS = 8;

/** Un orden a medio armar. */
interface Path {
  deck: readonly number[];
  left: readonly number[]; // las del grupo que todavía no tienen lugar
  repeats: number; // cuántas veces quedó pegado un calzado o una prenda de arriba
  least: number; // en cuántas termina como mínimo, con las que faltan
}

/**
 * Acomoda las ideas de cada grupo, sin mezclar los grupos, para que quede pegada la menor cantidad posible de calzados y de prendas de
 * arriba, también entre un grupo y el siguiente. Va poniendo una por vez en los mejores órdenes a medio armar.
 */
function spread({ ideas, shoePairs }: Pool, groups: readonly (readonly number[])[]): readonly number[] {
  // Con un solo calzado no hay con qué alternar: no cuenta como repetirlo.
  const zones = shoePairs.length > 1 ? (['top', 'shoe'] as const) : (['top'] as const);
  const isSame = (zone: 'top' | 'shoe', garment: number | null, other: Idea | undefined) => garment !== null && garment === other?.[zone];

  /** Cuántas quedan pegadas sí o sí: una prenda que está en más de la mitad de las que faltan no tiene con qué alternar. */
  const unavoidable = (left: readonly number[], last?: Idea) =>
    zones.reduce((total, zone) => {
      const times = new Map<number, number>();
      for (const index of left) {
        const garment = ideas[index][zone];
        if (garment !== null) times.set(garment, (times.get(garment) ?? 0) + 1);
      }
      for (const [garment, count] of times) total += Math.max(0, 2 * count - left.length - (isSame(zone, garment, last) ? 0 : 1));
      return total;
    }, 0);

  /** Los mejores órdenes con una idea más, hasta `width`. Si empatan, primero los que siguen el orden de llegada. */
  const addOne = (paths: readonly Path[], width: number): Path[] => {
    const floor = Math.min(...paths.map(({ least }) => least)); // ninguno puede terminar con menos
    const longer = new Map<string, Path>();
    let best = 0;
    for (const { deck, left, repeats } of paths) {
      const last = ideas[deck[deck.length - 1]] as Idea | undefined;
      for (const index of left) {
        const idea = ideas[index];
        // Dos con el mismo arriba y el mismo calzado dan igual: va la primera.
        if (left.find((other) => ideas[other].top === idea.top && ideas[other].shoe === idea.shoe) !== index) continue;
        const rest = left.filter((other) => other !== index);
        const total = repeats + zones.filter((zone) => isSame(zone, idea[zone], last)).length;
        // Si otro orden llega a la misma idea con las mismas por poner, sigue el que repite menos.
        const key = `${index}/${rest.join()}`;
        if ((longer.get(key)?.repeats ?? Infinity) <= total) continue;
        const path = { deck: [...deck, index], left: rest, repeats: total, least: total + unavoidable(rest, idea) };
        longer.set(key, path);
        if (path.least === floor && ++best === width) return [...longer.values()].filter(({ least }) => least === floor);
      }
    }
    return [...longer.values()].sort((a, b) => a.least - b.least).slice(0, width);
  };

  const arrange = (width: number): Path => {
    let paths: Path[] = [{ deck: [], left: [], repeats: 0, least: 0 }];
    for (const group of groups) {
      paths = paths.map((path) => ({ ...path, left: group, least: path.repeats + unavoidable(group, ideas[path.deck[path.deck.length - 1]]) }));
      for (let placed = 0; placed < group.length; placed++) paths = addOne(paths, width);
    }
    return paths[0];
  };
  // Siguiendo uno solo casi siempre alcanza, y es mucho más rápido: se prueban más si quedó pegada alguna que quizás se puede separar.
  const quick = arrange(1);
  const isBest = quick.repeats === groups.reduce((total, group) => total + unavoidable(group), 0);
  return (isBest ? quick : arrange(MAX_PATHS)).deck;
}
