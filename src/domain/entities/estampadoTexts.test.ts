import { ESTAMPADOS, estampadoTextsFor, GARMENT_CATEGORIES } from './Garment';

const shown = (category: (typeof GARMENT_CATEGORIES)[number]) => {
  const { title, labels } = estampadoTextsFor(category);
  return [title, ...ESTAMPADOS.map((value) => labels[value])];
};

describe('textos del estampado según la categoría', () => {
  it('en calzado se muestra como "Diseño"', () => {
    expect(shown('calzado')).toEqual(['Diseño', 'Liso', 'Logo discreto', 'Llamativo']);
  });

  it('en el resto de las categorías sigue siendo "Estampado"', () => {
    for (const category of GARMENT_CATEGORIES.filter((item) => item !== 'calzado')) {
      expect(shown(category)).toEqual(['Estampado', 'Liso', 'Logo chico', 'Estampa grande']);
    }
  });

  it('cada opción tiene su ejemplo', () => {
    expect(estampadoTextsFor('calzado').examples).toEqual({ liso: 'Un solo color', logo: 'Tonos neutros', grafico: 'Colores fuertes' });
    expect(estampadoTextsFor('arriba').examples).toEqual({ liso: 'Sin dibujos', logo: 'Marca en el pecho', grafico: 'Letras, dibujos' });
  });
});
