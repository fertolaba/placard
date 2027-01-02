import type { Garment } from '../../domain/entities/Garment';
import type { StyleId } from '../../domain/entities/StyleReference';
import { NO_PREFERENCES } from '../../domain/services/outfitPreferences';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';
import { sugerirAccesorios } from '../../domain/services/sugerirAccesorios';
import { cincoAccesorios, garment, placares } from '../../domain/testing/catorcePrendas';
import { rateOutfit, toOutfit } from '../../domain/usecases/SuggestOutfits';
import {
  conArticulo,
  cuantosLooks,
  enEseOrden,
  guardadoDeEstilo,
  conSusAccesorios,
  looksDelEstilo,
  loQueFalta,
  ordenDeEstilos,
  prendasPorZona,
  textoDeLaCarta,
  textoDelEstilo,
  textoDePrendas,
  textosDeLoQueFalta,
} from './porEstilo';
import { buildStyleVariants, MAX_VARIANTS, styleCoverage } from './styleVariants';

const estilo = (id: StyleId) => STYLE_REFERENCES.find((reference) => reference.id === id)!;
const cobertura = (id: StyleId, ...placard: Garment[]) => styleCoverage(estilo(id), placard);
const todas = (...placard: Garment[]) => STYLE_REFERENCES.map((reference) => styleCoverage(reference, placard));

const camiseta = garment('camiseta', 'Camiseta de Boca', 'arriba', ['Azul'], { sporty: true });
const remera = garment('remera', 'Remera negra', 'arriba', ['Negro'], { corte: 'oversize' });
const buzo = garment('buzo', 'Buzo gris', 'arriba', ['Gris'], { corte: 'oversize' });
const jean = garment('jean', 'Jean baggy', 'abajo', ['Celeste'], { corte: 'baggy' });
const jogger = garment('jogger', 'Jogger negro', 'abajo', ['Negro'], { corte: 'baggy' });
const botitas = garment('botitas', 'Botitas negras', 'calzado', ['Negro'], { calzadoTipo: 'botita' });
const zapas = garment('zapas', 'Zapatillas blancas', 'calzado', ['Blanco'], { calzadoTipo: 'baja' });

/** `n` prendas iguales a esa. */
const varias = (prenda: Garment, n: number) => Array.from({ length: n }, (_, i) => ({ ...prenda, id: `${prenda.id}-${i}` }));

describe('el orden de los estilos', () => {
  it('con las tres zonas vacías en todos, el del catálogo, aunque lleguen en otro orden', () => {
    const catalogo = STYLE_REFERENCES.map(({ id }) => id);
    expect(ordenDeEstilos(todas())).toEqual(catalogo);
    expect(ordenDeEstilos(todas().reverse())).toEqual(catalogo);
  });

  it('camiseta de Boca + jean baggy + zapatillas blancas + botitas negras: Blokecore completo va primero y Old Money, sin nada, último', () => {
    const coverages = todas(camiseta, jean, zapas, botitas);
    expect(coverages.map(({ missingZones }) => missingZones.length)).toEqual([1, 3, 1, 2, 0]);
    expect(ordenDeEstilos(coverages)).toEqual(['blokecore', 'streetwear', 'y2k', 'techwear', 'old-money']);
  });

  it('cargar una remera completa Streetwear, pero con el orden fijado no se mueve', () => {
    const orden = ordenDeEstilos(todas(camiseta, jean, zapas));
    const nuevas = todas(camiseta, jean, zapas, remera);
    expect(ordenDeEstilos(nuevas)[0]).toBe('streetwear');
    const fijas = enEseOrden(nuevas, orden);
    expect(fijas.map(({ reference }) => reference.id)).toEqual(orden);
    expect(fijas[1].complete).toBe(true); // las coberturas sí son las nuevas
  });

  it('un estilo que no estaba en el orden va al final, y uno que ya no está no molesta', () => {
    const coverages = todas().filter(({ reference }) => reference.id !== 'y2k');
    expect(enEseOrden(coverages, ['y2k', 'techwear']).map(({ reference }) => reference.id)).toEqual(['techwear', 'streetwear', 'old-money', 'blokecore']);
  });
});

describe('cuántos looks', () => {
  it.each([
    [1, 1, 1],
    [3, 4, 5], // justo 60
    [61, 1, 1],
    [7, 3, 3],
    [40, 40, 40], // pasa también el tope de combinaciones a puntuar
    [2001, 1, 1],
  ])('%i arriba, %i abajo y %i calzados: es el largo de la lista', (arriba, abajo, calzado) => {
    const coverage = cobertura('streetwear', ...varias(remera, arriba), ...varias(jean, abajo), ...varias(zapas, calzado));
    expect(cuantosLooks(coverage)).toBe(Math.min(arriba * abajo * calzado, MAX_VARIANTS));
    expect(buildStyleVariants(coverage)).toHaveLength(cuantosLooks(coverage));
  });

  it.each(placares)('en cada estilo del placard de 14 prendas ($name)', ({ wardrobe }) => {
    for (const coverage of STYLE_REFERENCES.map((reference) => styleCoverage(reference, wardrobe))) {
      expect(looksDelEstilo(coverage, NO_PREFERENCES)).toHaveLength(cuantosLooks(coverage));
    }
  });

  it('sin calzado no hay looks, aunque haya combinaciones de remera y jean', () => {
    const coverage = cobertura('streetwear', remera, buzo, jean);
    expect(coverage.combinations).toBe(2);
    expect(cuantosLooks(coverage)).toBe(0);
    expect(looksDelEstilo(coverage, NO_PREFERENCES)).toEqual([]);
  });

  it('debajo del nombre', () => {
    expect(textoDelEstilo(cobertura('streetwear', remera, jean, zapas))).toBe('1 look');
    expect(textoDelEstilo(cobertura('streetwear', remera, buzo, jean, jogger, ...varias(zapas, 3)))).toBe('12 looks');
    expect(textoDelEstilo(cobertura('streetwear', ...varias(remera, 61), jean, zapas))).toBe('60 looks');
    expect(textoDelEstilo(cobertura('streetwear', remera, jean))).toBe('Te falta 1');
    expect(textoDelEstilo(cobertura('streetwear', remera))).toBe('Te faltan 2');
    expect(textoDelEstilo(cobertura('streetwear'))).toBe('Te faltan 3');
  });

  it('en la carta', () => expect(textoDeLaCarta(94, 0, 12)).toBe('94% match · 1 de 12'));
});

describe('lo que falta', () => {
  it('Blokecore con jean y zapatillas: la camiseta de fútbol', () => {
    expect(loQueFalta(cobertura('blokecore', jean, zapas))).toEqual([{ zona: 'torso', label: 'camiseta de fútbol' }]);
  });

  it('Streetwear con una remera: el pantalón y las zapatillas', () => {
    expect(loQueFalta(cobertura('streetwear', remera))).toEqual([
      { zona: 'piernas', label: 'pantalón o pollera' },
      { zona: 'pies', label: 'zapatillas claras' },
    ]);
  });

  it('Techwear vacío: tres etiquetas, aunque tenga dos piezas de arriba', () => {
    expect(loQueFalta(cobertura('techwear'))).toEqual([
      { zona: 'torso', label: 'prenda base ajustada' },
      { zona: 'piernas', label: 'pantalón o jogger ajustado' },
      { zona: 'pies', label: 'botitas o zapatillas de suela gruesa' },
    ]);
  });

  it('completo no falta nada', () => {
    const coverage = cobertura('blokecore', camiseta, jean, zapas);
    expect(loQueFalta(coverage)).toEqual([]);
    expect(textosDeLoQueFalta(coverage)).toBeNull();
  });
});

describe('los textos de la carta cuando falta algo', () => {
  it('una: dice cuántos looks va a haber, y es verdad al cargarla', () => {
    expect(textosDeLoQueFalta(cobertura('blokecore', jean, jogger, zapas))).toEqual({
      titulo: 'Ya casi tenés Blokecore',
      detalle: 'Con una camiseta de fútbol ya armás 2 looks.',
      conBoton: true,
    });
    expect(textoDelEstilo(cobertura('blokecore', jean, jogger, zapas, camiseta))).toBe('2 looks');
  });

  it('una, con un solo look o con más que el tope', () => {
    expect(textosDeLoQueFalta(cobertura('streetwear', remera, jean))?.detalle).toBe('Con unas zapatillas claras ya armás 1 look.');
    expect(textosDeLoQueFalta(cobertura('streetwear', ...varias(jean, 61), zapas))?.detalle).toBe('Con un buzo, remera o top ya armás 60 looks.');
  });

  it('dos', () => {
    expect(textosDeLoQueFalta(cobertura('blokecore', jean))).toEqual({ titulo: 'Te faltan 2 prendas', detalle: 'Lo demás ya lo tenés.', conBoton: false });
  });

  it('las tres', () => {
    expect(textosDeLoQueFalta(cobertura('old-money'))).toEqual({
      titulo: 'Old Money en 3 prendas',
      detalle: 'El color de cada etiqueta es el que tenés que buscar.',
      conBoton: false,
    });
  });

  it('el artículo de todas las piezas del catálogo: una pieza nueva se suma acá', () => {
    const labels = [...new Set(STYLE_REFERENCES.flatMap(({ slots }) => slots.map(({ label }) => label)))];
    expect(labels.map(conArticulo).sort()).toEqual(
      [
        'un buzo, remera o top',
        'un pantalón o pollera',
        'unas zapatillas claras',
        'una camisa o sweater claro',
        'un pantalón o pollera neutra',
        'unos mocasines oscuros',
        'un top de color',
        'un jean, pantalón baggy o pollera',
        'una prenda base ajustada',
        'un buzo o campera ajustada',
        'un pantalón o jogger ajustado',
        'unas botitas o zapatillas de suela gruesa',
        'una camiseta de fútbol',
        'un jean o pollera',
        'unas zapatillas',
      ].sort(),
    );
  });
});

describe('los looks del estilo', () => {
  const placard = [remera, buzo, jean, jogger, zapas, ...cincoAccesorios];
  const coverage = cobertura('streetwear', ...placard);
  const sinAccesorios = looksDelEstilo(coverage, NO_PREFERENCES);
  const conAccesorios = conSusAccesorios(sinAccesorios, placard);

  it('son los de buildStyleVariants, en el mismo orden y con el mismo porcentaje, con accesorios o sin ellos', () => {
    const esperados = buildStyleVariants(coverage).map(({ id, matchPercent }) => ({ id, matchPercent }));
    expect(esperados).toHaveLength(4);
    for (const looks of [conAccesorios, sinAccesorios]) expect(looks.map(({ id, matchPercent }) => ({ id, matchPercent }))).toEqual(esperados);
  });

  it('se titulan igual que en el mazo por color', () => {
    for (const { garments, top, bottom, shoe, id, titulo } of sinAccesorios) {
      const carta = toOutfit({ garments, rating: rateOutfit(top, bottom, shoe) });
      expect({ id, titulo }).toEqual({ id: carta.id, titulo: carta.title });
    }
  });

  it('los accesorios son los de sugerirAccesorios para toda la lista; con el botón apagado, ninguno', () => {
    const sugeridos = sugerirAccesorios(conAccesorios.map(({ garments }) => garments), placard);
    expect(sugeridos.flat().length).toBeGreaterThan(0);
    expect(conAccesorios.map(({ accesorios }) => accesorios)).toEqual(sugeridos);
    expect(sinAccesorios.flatMap(({ accesorios }) => accesorios)).toEqual([]);
  });

  it('se guarda con su estilo y los accesorios que se ven, sin título', () => {
    const [look] = conAccesorios;
    expect(guardadoDeEstilo(look, 'streetwear')).toEqual({
      id: look.id,
      styleId: 'streetwear',
      garmentIds: [look.top.id, look.bottom.id, look.shoe.id],
      accesorioIds: look.accesorios.map(({ id }) => id),
    });
    expect(guardadoDeEstilo(sinAccesorios[0], 'streetwear')).not.toHaveProperty('accesorioIds');
  });
});

describe('tus prendas', () => {
  it('agrupadas de arriba a abajo, sin los grupos vacíos', () => {
    const grupos = prendasPorZona(cobertura('streetwear', zapas, remera, buzo));
    expect(grupos.map(({ titulo, prendas }) => [titulo, prendas.length])).toEqual([
      ['Arriba', 2],
      ['Calzado', 1],
    ]);
    expect(prendasPorZona(cobertura('streetwear'))).toEqual([]);
  });

  it('"1 prenda", "7 prendas"', () => expect([1, 7].map(textoDePrendas)).toEqual(['1 prenda', '7 prendas']));
});
