import type { Garment, GarmentCategory } from '../entities/Garment';
import { rateOutfit } from '../usecases/SuggestOutfits';
import {
  claveDeCombinacion,
  filasDeRopa,
  leerCombinacion,
  mezclar,
  type Combinacion,
  type Fila,
  type PedidoDeMezcla,
} from './armarOutfit';
import { colorNamed, GARMENT_COLORS } from './garmentColors';
import { buildPreferences, likesDePropios, outfitKey } from './outfitPreferences';

const NOW = new Date('2026-12-03T12:00:00Z');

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
const zapatillas = (id: string, color: string) => garment(id, `Zapatillas ${id}`, 'calzado', [color], { calzadoTipo: 'baja' });
const pantalon = (id: string, color: string) => garment(id, `Pantalón ${id}`, 'abajo', [color], { corte: 'straight' });

const roja = garment('roja', 'Remera roja', 'arriba', ['Rojo'], { corte: 'regular' });
const verde = garment('verde', 'Remera verde', 'arriba', ['Verde'], { corte: 'regular' });
const blanca = garment('blanca', 'Remera blanca', 'arriba', ['Blanco'], { corte: 'regular' });
const oversize = garment('oversize', 'Remera oversize', 'arriba', ['Negro'], { corte: 'oversize' });
const chomba = garment('chomba', 'Chomba blanca', 'arriba', ['Blanco'], { corte: 'regular', classic: true });
const camperaTech = garment('campera', 'Campera tech negra', 'arriba', ['Negro'], { corte: 'ajustado' });
const bermudaClara = garment('bermuda', 'Bermuda clara', 'abajo', ['Beige'], { corte: 'straight' });
const jean = garment('jean', 'Jean', 'abajo', ['Azul denim'], { corte: 'straight' });
const pantalonRojo = garment('pantalon-rojo', 'Pantalón rojo', 'abajo', ['Rojo'], { corte: 'straight' });
const joggerTech = garment('jogger', 'Jogger tech negro', 'abajo', ['Negro'], { corte: 'skinny' });
const sastrero = garment('sastrero', 'Pantalón sastrero', 'abajo', ['Gris'], { corte: 'straight', classic: true });
const rojas = garment('z-rojas', 'Zapatillas rojas', 'calzado', ['Rojo'], { calzadoTipo: 'baja' });
const blancas = garment('z-blancas', 'Zapatillas blancas', 'calzado', ['Blanco'], { calzadoTipo: 'baja' });
const negras = garment('z-negras', 'Zapatillas negras', 'calzado', ['Negro'], { calzadoTipo: 'baja' });
const botas = garment('botas', 'Botas negras', 'calzado', ['Negro'], { calzadoTipo: 'botita' });

const armar = (arriba: Garment, abajo: Garment, calzado: Garment | null = null): Combinacion => ({ arriba, abajo, calzado });
const idsOf = ({ arriba, abajo, calzado }: Combinacion) => [arriba.id, abajo.id, calzado?.id ?? null];
const clave = (...garments: Garment[]) => outfitKey(garments.map(({ id }) => id));

/** Un azar que se puede repetir. */
function azar(semilla = 1): () => number {
  let estado = semilla;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 2 ** 32;
  };
}

/** Los resultados de mezclar muchas veces desde el mismo lugar. */
const propuestas = (pedido: PedidoDeMezcla, veces = 60) => {
  const random = azar();
  return Array.from({ length: veces }, () => mezclar({ random, ...pedido }));
};
const distintas = (combinaciones: (Combinacion | null)[]) => new Set(combinaciones.map((item) => item && claveDeCombinacion(item)));
const NINGUNA: ReadonlySet<Fila> = new Set();

describe('filasDeRopa', () => {
  const top = garment('top', 'Top', 'top', ['Negro']);
  const pollera = garment('pollera', 'Pollera', 'pollera', ['Negro']);
  const placard = [rojas, pollera, roja, top, jean, blancas, blanca];
  const ids = (sex: Parameters<typeof filasDeRopa>[1]) => {
    const { arriba, abajo, calzado } = filasDeRopa(placard, sex);
    return [arriba.map(({ id }) => id), abajo.map(({ id }) => id), calzado.map((item) => item?.id ?? null)];
  };

  it('con perfil femenino, arriba suma tops y abajo suma polleras; con uno masculino, no. En el orden que traen', () => {
    const todas = [['roja', 'top', 'blanca'], ['pollera', 'jean'], ['z-rojas', 'z-blancas', null]];
    expect(ids('femenino')).toEqual(todas);
    expect(ids(null)).toEqual(todas);
    expect(ids('masculino')).toEqual([['roja', 'blanca'], ['jean'], ['z-rojas', 'z-blancas', null]]);
  });

  it('sin calzado cargado queda solo "Sin calzado"', () => {
    expect(filasDeRopa([roja, jean], 'masculino')).toEqual({ arriba: [roja], abajo: [jean], calzado: [null] });
    expect(filasDeRopa([], null)).toEqual({ arriba: [], abajo: [], calzado: [null] });
  });
});

describe('claveDeCombinacion', () => {
  it('es la misma que usan los descartes y Guardados, con y sin calzado', () => {
    expect(claveDeCombinacion(armar(roja, jean, rojas))).toBe(outfitKey(['z-rojas', 'jean', 'roja']));
    expect(claveDeCombinacion(armar(roja, jean))).toBe(outfitKey(['roja', 'jean']));
  });
});

describe('leerCombinacion', () => {
  it('remera roja + bermuda clara + zapatillas rojas: "Rojo de arriba a abajo"', () => {
    expect(leerCombinacion(armar(roja, bermudaClara, rojas))).toEqual({
      titulo: 'Rojo de arriba a abajo',
      detalle: 'El color de arriba vuelve en los pies',
      aviso: null,
    });
  });

  it('remera blanca + jean: "Base neutra", con y sin calzado', () => {
    for (const calzado of [blancas, null]) {
      expect(leerCombinacion(armar(blanca, jean, calzado))).toEqual({ titulo: 'Base neutra', detalle: 'Neutros que no compiten entre sí', aviso: null });
    }
  });

  it.each([
    ['remera verde + pantalón rojo', armar(verde, pantalonRojo), 'Dos colores fuertes. Si te gusta, va igual.'],
    ['remera verde + jean + zapatillas rojas', armar(verde, jean, rojas), 'Dos colores fuertes. Si te gusta, va igual.'],
    [
      'remera amarilla + pantalón rojo + zapatillas azules',
      armar(remera('amarilla', 'Amarillo'), pantalonRojo, zapatillas('azules', 'Azul')),
      'Muchos colores juntos. Si te gusta, va igual.',
    ],
    ['chomba + jogger tech', armar(chomba, joggerTech), 'Son dos estilos distintos. Si te gusta, va igual.'],
    ['campera tech + pantalón sastrero + zapatillas negras', armar(camperaTech, sastrero, negras), 'Son dos estilos distintos. Si te gusta, va igual.'],
    ['remera oversize + pantalón sastrero', armar(oversize, sastrero), 'Son cortes muy distintos. Si te gusta, va igual.'],
    ['remera oversize + pantalón sastrero + zapatillas blancas', armar(oversize, sastrero, blancas), 'Son cortes muy distintos. Si te gusta, va igual.'],
    ['campera tech + jogger tech + botas', armar(camperaTech, joggerTech, botas), 'Ese calzado va por otro lado. Si te gusta, va igual.'],
  ])('%s: avisa con amabilidad', (_nombre, combinacion, aviso) => {
    expect(leerCombinacion(combinacion).aviso).toBe(aviso);
  });

  it('avisa justo cuando el mazo no la mostraría, y el detalle nunca es negativo', () => {
    const arribas = [chomba, camperaTech, oversize, ...GARMENT_COLORS.map(({ name }) => remera(name, name))];
    const abajos = [jean, joggerTech, sastrero, ...GARMENT_COLORS.map(({ name }) => pantalon(name, name))];
    const calzados = [null, botas, ...GARMENT_COLORS.map(({ name }) => zapatillas(name, name))];
    const detalles = new Set<string>();
    arribas.forEach((arriba, i) =>
      abajos.forEach((abajo, j) => {
        const calzado = calzados[(i * 7 + j) % calzados.length];
        const { detalle, aviso } = leerCombinacion(armar(arriba, abajo, calzado));
        const { conflict, coherence } = rateOutfit(arriba, abajo, calzado);
        expect(aviso !== null).toBe(conflict !== null || coherence.score < 0.4);
        if (aviso) expect(aviso).toMatch(/^.{1,40}\. Si te gusta, va igual\.$/);
        detalles.add(detalle.replace(/toque de .* sobre/, 'toque de X sobre'));
      }),
    );
    expect(detalles.size).toBeGreaterThan(5);
    for (const detalle of detalles) {
      expect(detalle).not.toMatch(/arriesgad|choca|no combina/);
      expect(detalle.length).toBeLessThanOrEqual(45);
    }
  });
});

describe('mezclar', () => {
  // Todo va con todo: neutros de cortes comunes.
  const arribas = ['Blanco', 'Gris', 'Negro', 'Crudo'].map((color) => remera(color, color));
  const abajos = ['Gris oscuro', 'Beige', 'Negro'].map((color) => pantalon(`p-${color}`, color));
  const calzados = ['Blanco', 'Negro', 'Gris'].map((color) => zapatillas(`z-${color}`, color));
  const filas = filasDeRopa([...arribas, ...abajos, ...calzados], null);
  const actual = armar(arribas[0], abajos[0], calzados[0]);

  it.each<[Fila[]]>([[['arriba']], [['abajo']], [['calzado']], [['arriba', 'abajo']], [['arriba', 'calzado']], [['abajo', 'calzado']]])(
    'nunca cambia lo fijado: %j',
    (fijas) => {
      for (const desde of [actual, armar(arribas[0], abajos[0])]) {
        const todas = propuestas({ filas, actual: desde, fijas: new Set(fijas), ultimas: [] });
        expect(distintas(todas).size).toBeGreaterThan(1);
        for (const combinacion of todas) {
          for (const fila of fijas) expect(combinacion![fila]).toBe(desde[fila]);
          expect(claveDeCombinacion(combinacion!)).not.toBe(claveDeCombinacion(desde));
        }
      }
    },
  );

  it('tampoco cambia lo fijado si nada va con eso: chomba + jogger tech fijos, o botas fijas', () => {
    const conConflicto = filasDeRopa([chomba, camperaTech, joggerTech, negras, blancas, botas], null);
    for (const combinacion of propuestas({ filas: conConflicto, actual: armar(chomba, joggerTech, negras), fijas: new Set(['arriba', 'abajo']), ultimas: [] })) {
      expect(idsOf(combinacion!).slice(0, 2)).toEqual(['chomba', 'jogger']);
      expect(combinacion!.calzado).not.toBeNull(); // ninguna va: una al azar, con calzado
    }
    for (const combinacion of propuestas({ filas: conConflicto, actual: armar(chomba, joggerTech, botas), fijas: new Set(['calzado']), ultimas: [] })) {
      expect(idsOf(combinacion!)).toEqual(['campera', 'jogger', 'botas']);
    }
  });

  it('con las tres fijas no hay nada para cambiar', () => {
    for (const desde of [actual, armar(arribas[0], abajos[0])]) {
      expect(mezclar({ filas, actual: desde, fijas: new Set(['arriba', 'abajo', 'calzado']), ultimas: [] })).toBeNull();
    }
  });

  it('tocando muchas veces seguidas no repite ninguna de las últimas 5, y todas son válidas', () => {
    for (const fijas of [NINGUNA, new Set<Fila>(['arriba']), new Set<Fila>(['calzado'])]) {
      const random = azar();
      const vistas = [claveDeCombinacion(actual)];
      let ahora = actual;
      for (let i = 0; i < 40; i++) {
        ahora = mezclar({ filas, actual: ahora, fijas, ultimas: vistas, random })!;
        const nueva = claveDeCombinacion(ahora);
        expect(vistas.slice(-5)).not.toContain(nueva);
        expect(ahora.calzado).not.toBeNull(); // hay calzado que va
        expect(leerCombinacion(ahora).aviso).toBeNull();
        vistas.push(nueva);
      }
    }
  });

  it('desde el mismo lugar no propone siempre lo mismo, y tira a las que mejor quedan', () => {
    // Unas van perfecto entre sí y otras apenas: cortes, formalidad y colores distintos.
    const variadas = filasDeRopa([blanca, roja, oversize, chomba, camperaTech, jean, sastrero, pantalonRojo, bermudaClara, blancas, negras, rojas], null);
    const match = ({ arriba, abajo, calzado }: Combinacion) => rateOutfit(arriba, abajo, calzado).matchPercent;
    const validas = variadas.arriba.flatMap((arriba) =>
      variadas.abajo.flatMap((abajo) =>
        [blancas, negras, rojas].map((calzado) => armar(arriba, abajo, calzado)).filter((combinacion) => leerCombinacion(combinacion).aviso === null),
      ),
    );
    const buenas = validas.map(match).sort((a, b) => b - a)[Math.floor(validas.length / 3)]; // el mejor tercio
    const todas = propuestas({ filas: variadas, actual: armar(chomba, pantalonRojo), fijas: NINGUNA, ultimas: [] }, 200);
    const deLasBuenas = (combinaciones: Combinacion[]) => combinaciones.filter((item) => match(item) >= buenas).length / combinaciones.length;
    expect(distintas(todas).size).toBeGreaterThan(20);
    expect(deLasBuenas(todas.map((combinacion) => combinacion!))).toBeGreaterThan(deLasBuenas(validas) + 0.1);
  });

  describe('cuando quedan pocas', () => {
    const pocas = filasDeRopa([blanca, jean, blancas, negras, rojas], null);
    const fijas = new Set<Fila>(['arriba', 'abajo']);

    it('si las válidas ya se vieron todas, primero una que no se vio; si no queda, la que hace más que no se ve', () => {
      const [conBlancas, conNegras, conRojas, sinCalzado] = [blancas, negras, rojas, null].map((calzado) => armar(blanca, jean, calzado));
      const despuesDe = (...vistas: Combinacion[]) =>
        propuestas({ filas: pocas, actual: vistas[vistas.length - 1], fijas, ultimas: vistas.map(claveDeCombinacion) });
      for (const combinacion of despuesDe(conNegras, conBlancas, conRojas)) expect(combinacion).toEqual(sinCalzado);
      for (const combinacion of despuesDe(sinCalzado, conNegras, conBlancas, conRojas)) expect(combinacion).toEqual(sinCalzado);
      // "Sin calzado" se volvió a ver después.
      for (const combinacion of despuesDe(sinCalzado, conNegras, conBlancas, sinCalzado, conRojas)) expect(combinacion).toEqual(conNegras);
    });

    it('sin ninguna válida, una al azar que no sea de las últimas; si tampoco queda, la más vieja', () => {
      const nada = filasDeRopa([chomba, joggerTech, blancas, negras, rojas], null);
      const [conBlancas, conNegras, conRojas, sinCalzado] = [blancas, negras, rojas, null].map((calzado) => armar(chomba, joggerTech, calzado));
      const pedido = { filas: nada, actual: conBlancas, fijas: NINGUNA };
      expect(distintas(propuestas({ ...pedido, ultimas: [] }))).toEqual(new Set([conNegras, conRojas].map(claveDeCombinacion)));
      expect(mezclar({ ...pedido, ultimas: [claveDeCombinacion(conNegras)] })).toEqual(conRojas);
      expect(mezclar({ ...pedido, ultimas: [conRojas, conNegras, sinCalzado, conBlancas].map(claveDeCombinacion) })).toEqual(conRojas);
    });

    it('con una sola prenda por fila: alterna con "Sin calzado"; con el calzado fijo o sin calzado cargado, no hay otra', () => {
      const una = filasDeRopa([blanca, jean, blancas], null);
      const [con, sin] = [armar(blanca, jean, blancas), armar(blanca, jean)];
      expect(mezclar({ filas: una, actual: con, fijas: NINGUNA, ultimas: [] })).toEqual(sin);
      expect(mezclar({ filas: una, actual: sin, fijas: NINGUNA, ultimas: [claveDeCombinacion(con), claveDeCombinacion(sin)] })).toEqual(con);
      expect(mezclar({ filas: una, actual: con, fijas: new Set(['calzado']), ultimas: [] })).toBeNull();
      expect(mezclar({ filas: filasDeRopa([blanca, jean], null), actual: sin, fijas: NINGUNA, ultimas: [] })).toBeNull();
    });
  });

  describe('"Sin calzado"', () => {
    it('sin calzado cargado, mezcla la ropa', () => {
      const sinCalzado = filasDeRopa([...arribas, ...abajos], null);
      const todas = propuestas({ filas: sinCalzado, actual: armar(arribas[0], abajos[0]), fijas: NINGUNA, ultimas: [] });
      expect(distintas(todas).size).toBeGreaterThan(5);
      for (const combinacion of todas) expect(combinacion!.calzado).toBeNull();
    });

    it('con calzado cargado, solo si ninguno va con esa ropa: campera tech + jogger tech + botas', () => {
      const soloBotas = filasDeRopa([camperaTech, joggerTech, jean, botas], null);
      const todas = propuestas({ filas: soloBotas, actual: armar(camperaTech, jean), fijas: NINGUNA, ultimas: [] });
      expect(distintas(todas)).toEqual(new Set([clave(camperaTech, joggerTech), clave(camperaTech, jean, botas)]));
    });

    it('fijado, nunca trae un calzado', () => {
      const todas = propuestas({ filas, actual: armar(arribas[0], abajos[0]), fijas: new Set(['calzado']), ultimas: [] });
      for (const combinacion of todas) expect(combinacion!.calzado).toBeNull();
    });
  });

  describe('con lo aprendido', () => {
    const placard = [verde, blanca, pantalonRojo, blancas, negras];
    const pedido: PedidoDeMezcla = { filas: filasDeRopa(placard, null), actual: armar(blanca, pantalonRojo, blancas), fijas: NINGUNA, ultimas: [] };
    const propios = (...garments: Garment[]) =>
      buildPreferences([], NOW, likesDePropios([{ id: 'propio', garmentIds: garments.map(({ id }) => id), styleId: null, propioDesde: NOW.toISOString() }], placard));

    it('propone la que armó la persona aunque choque (remera verde + pantalón rojo + zapatillas blancas), y no una parecida', () => {
      expect(distintas(propuestas(pedido))).toEqual(new Set([clave(blanca, pantalonRojo, negras)]));
      expect(distintas(propuestas({ ...pedido, preferencias: propios(verde, pantalonRojo, blancas) }))).toEqual(
        new Set([clave(blanca, pantalonRojo, negras), clave(verde, pantalonRojo, blancas)]),
      );
    });

    it('la armada sin calzado también sale, aunque haya calzado que va', () => {
      expect(distintas(propuestas({ ...pedido, preferencias: propios(blanca, pantalonRojo) }))).toEqual(
        new Set([clave(blanca, pantalonRojo, negras), clave(blanca, pantalonRojo)]),
      );
    });

    it('no propone una descartada hace poco en el mazo', () => {
      const ids = [blanca.id, pantalonRojo.id, negras.id];
      const descarte = { id: 'x', outfitKey: outfitKey(ids), garmentIds: ids, paletteRule: null, sharedStyleId: null, value: 'dislike' as const, createdAt: NOW };
      const otras = filasDeRopa([...placard, rojas], null);
      const todas = distintas(propuestas({ ...pedido, filas: otras, preferencias: buildPreferences([descarte], NOW) }));
      expect(todas).toEqual(new Set([clave(blanca, pantalonRojo, rojas)]));
    });
  });

  it('con 200 prendas no recorre todas las combinaciones, ni cuando ninguna va', () => {
    const muchas = <T,>(cantidad: number, crear: (i: number) => T) => Array.from({ length: cantidad }, (_, i) => crear(i));
    const placard = [
      ...muchas(90, (i) => remera(`t${i}`, 'Verde')),
      ...muchas(60, (i) => pantalon(`p${i}`, 'Rojo')),
      ...muchas(50, (i) => zapatillas(`z${i}`, GARMENT_COLORS[i % GARMENT_COLORS.length].name)),
    ];
    const grandes = filasDeRopa(placard, null);
    const inicio = performance.now();
    const combinacion = mezclar({ filas: grandes, actual: armar(grandes.arriba[0], grandes.abajo[0]), fijas: NINGUNA, ultimas: [], random: azar() });
    expect(performance.now() - inicio).toBeLessThan(1500); // las 270.000 tardan varios segundos
    expect(combinacion?.calzado).not.toBeNull();
  });
});
