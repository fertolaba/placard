import type { Garment } from '../entities/Garment';
import { azar, garment } from '../testing/catorcePrendas';
import { rateOutfit } from '../usecases/SuggestOutfits';
import { GARMENT_COLORS } from './garmentColors';
import { colorMatch, explainOutfit } from './outfitExplanation';
import { evaluatePalette, OFF_RULE_MAX_MATCH } from './outfitPalette';
import { coincidenciaWada, type CoincidenciaWada } from './wada';

// El diccionario de verdad, que se puede apagar: así se compara con el mismo cálculo sin sus puntos.
let mockApagado = false;
jest.mock('./wada', () => {
  const real = jest.requireActual('./wada');
  return { ...real, coincidenciaWada: (look: readonly Garment[]): CoincidenciaWada | null => (mockApagado ? null : real.coincidenciaWada(look)) };
});
function sinWada<T>(calcular: () => T): T {
  mockApagado = true;
  try {
    return calcular();
  } finally {
    mockApagado = false;
  }
}

type Look = [Garment, Garment, Garment];
/** `calzado`: el principal y, si trae, un secundario, que en el calzado es una zona grande. */
const look = (arriba: string, abajo: string, ...calzado: string[]): Look => [
  garment('a', 'Remera', 'arriba', [arriba], { corte: 'regular' }),
  garment('b', 'Pantalón', 'abajo', [abajo], { corte: 'straight' }),
  garment('c', 'Zapatillas', 'calzado', calzado, { calzadoTipo: 'baja' }),
];
const antesYDespues = (prendas: Look) => [sinWada(() => colorMatch(prendas)), colorMatch(prendas)];

describe('los puntos de Wada en colorMatch', () => {
  it('suma 3 de a tres y 2 de a dos', () => {
    expect(antesYDespues(look('Negro', 'Gris claro', 'Rojo'))).toEqual([91, 94]);
    expect(antesYDespues(look('Rojo', 'Gris', 'Rosa'))).toEqual([84, 86]);
    expect(antesYDespues(look('Negro', 'Negro', 'Rojo'))[0]).toBe(colorMatch(look('Negro', 'Negro', 'Rojo'))); // no coincide
  });

  it('no pasa de 100: bordó + negro + bordó ya estaba en 100', () => {
    expect(coincidenciaWada(look('Bordó', 'Negro', 'Bordó'))).not.toBeNull();
    expect(antesYDespues(look('Bordó', 'Negro', 'Bordó'))).toEqual([100, 100]);
  });

  it('con un acento fuera de regla no pasa de 89, y si ya estaba más arriba no lo baja', () => {
    const casos: [Look, number, number][] = [
      [look('Negro', 'Gris claro', 'Turquesa', 'Azul'), 82, 85],
      [look('Negro', 'Crudo', 'Terracota', 'Verde'), 87, 89],
      [look('Negro', 'Gris claro', 'Turquesa', 'Rojo'), 89, 89],
      [look('Negro', 'Crudo', 'Terracota', 'Azul'), 90, 90],
    ];
    for (const [prendas, antes, despues] of casos) {
      expect(evaluatePalette(prendas)).toMatchObject({ offRule: true, discard: false });
      expect(coincidenciaWada(prendas)).not.toBeNull();
      expect(antesYDespues(prendas)).toEqual([antes, despues]);
      expect(rateOutfit(...prendas).matchPercent).toBeLessThanOrEqual(OFF_RULE_MAX_MATCH);
    }
  });

  it('con todos los tríos de la lista: suma lo justo y solo si coincide, nunca resta y nunca salva uno descartado', () => {
    const nombres = GARMENT_COLORS.map(({ name }) => name);
    let coinciden = 0;
    let descartados = 0;
    nombres.forEach((arriba, i) =>
      nombres.forEach((abajo, j) =>
        nombres.forEach((calzado, k) => {
          if ((i + j + k) % 5 !== 0) return; // uno de cada cinco alcanza
          const prendas = look(arriba, abajo, calzado);
          const coincidencia = coincidenciaWada(prendas);
          const [antes, despues] = antesYDespues(prendas);
          if (despues !== Math.min(100, antes + (coincidencia?.puntos ?? 0))) throw new Error(`${arriba} + ${abajo} + ${calzado}: ${antes} → ${despues}`);
          if (!coincidencia) return;
          coinciden++;
          if (!evaluatePalette(prendas).discard) return;
          descartados++;
          if (rateOutfit(...prendas).conflict === null) throw new Error(`${arriba} + ${abajo} + ${calzado} se salvó`);
        }),
      ),
    );
    expect(coinciden).toBeGreaterThan(500);
    expect(descartados).toBeGreaterThan(50);
  });

  it('un calzado del color del arriba sigue sin quedar abajo de uno neutro, que puede repetir detalles y coincidir', () => {
    const letras = { zona: 'detalle' as const };
    for (const arriba of ['Rojo', 'Verde', 'Bordó', 'Azul', 'Mostaza', 'Rosa']) {
      for (const abajo of GARMENT_COLORS.map(({ name }) => name)) {
        const [remera, pantalon, calzado] = look(arriba, abajo, arriba);
        const repetido = colorMatch([remera, pantalon, calzado]);
        for (const neutro of ['Negro', 'Blanco', 'Crudo', 'Gris oscuro', 'Camel']) {
          const [, , zapatillas] = look(arriba, abajo, neutro);
          const conDetalles = { ...zapatillas, secondaryColors: [arriba, abajo].map((name) => ({ ...GARMENT_COLORS.find((color) => color.name === name)!, ...letras })) };
          expect(repetido).toBeGreaterThanOrEqual(colorMatch([remera, pantalon, conDetalles]));
        }
      }
    }
  });

  it('puntuar 2.000 looks no tarda más del doble que sin el diccionario', () => {
    const al = azar(7);
    const color = () => GARMENT_COLORS[Math.floor(al() * GARMENT_COLORS.length)].name;
    const variar = (cuantas: number) => Array.from({ length: cuantas }, () => look(color(), color(), color(), color()));
    const [arribas, abajos, calzados] = [variar(20), variar(10), variar(10)];
    const looks = arribas.flatMap(([a]) => abajos.flatMap(([, b]) => calzados.map(([, , c]) => [a, b, c])));
    expect(looks).toHaveLength(2000);
    const medir = () => {
      const inicio = performance.now();
      for (const prendas of looks) colorMatch(prendas);
      return performance.now() - inicio;
    };
    // Alternadas y la mejor de cada una, sin las primeras: ni el arranque ni lo que haga la máquina en el medio cuentan.
    const tiempos = Array.from({ length: 9 }, () => [medir(), sinWada(medir)]).slice(2);
    const [con, sin] = [0, 1].map((cual) => Math.min(...tiempos.map((par) => par[cual])));
    expect(con).toBeLessThan(2 * sin);
  }, 30_000);
});

describe('la combinación en la explicación', () => {
  const FINAL = 'del diccionario de Sanzo Wada, un artista y diseñador de vestuario japonés de los años 30.';

  it('de a tres: "Tus colores", con todos los de la combinación', () => {
    const { wada } = explainOutfit(look('Negro', 'Rosa', 'Verde'));
    expect(wada).toEqual({
      numero: 242,
      colores: [expect.any(String), expect.any(String), expect.any(String), expect.any(String)],
      texto: `Tus colores se parecen a la combinación 242 ${FINAL}`,
    });
  });

  it.each<[string, string, Partial<Garment>, string]>([
    ['Remera', 'Zapatillas', {}, 'La remera y las zapatillas'],
    ['Buzo Nike', 'Nike Dunk', {}, 'El buzo Nike y las Nike Dunk'],
    ['Chomba roja', 'Mocasines', {}, 'La chomba roja y los mocasines'],
    ['Nike roja', 'Mis Samba', { subtipo: 'campera_deportiva' }, 'La Nike roja y las Samba'],
  ])('de a dos nombra las prendas: %s y %s', (arriba, calzado, extra, quienes) => {
    const [remera, pantalon, zapatillas] = look('Rojo', 'Gris', 'Rosa');
    const prendas = [{ ...zapatillas, name: calzado }, pantalon, { ...remera, name: arriba, ...extra }]; // en otro orden
    expect(explainOutfit(prendas).wada).toMatchObject({ numero: 97, texto: `${quienes} se parecen a la combinación 97 ${FINAL}` });
  });

  it('null si no coincide, y está también cuando el color se repite arriba y en los pies', () => {
    expect(explainOutfit(look('Negro', 'Negro', 'Rojo')).wada).toBeNull();
    expect(explainOutfit(look('Rojo', 'Gris', 'Rosa').slice(0, 2)).wada).toBeNull();
    expect(explainOutfit(look('Bordó', 'Negro', 'Bordó'))).toMatchObject({ ruleName: 'Color repetido', wada: { numero: 337 } });
  });
});
