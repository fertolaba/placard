import { CATEGORY_ZONE, type ZonaDeLook, type Garment, type GarmentCategory } from '../../domain/entities/Garment';
import { combinaConFrase, conTu, loQueFalta, nombreEnFrase } from './frases';

function prenda(name: string, category: GarmentCategory, extra: Partial<Garment> = {}): Garment {
  return {
    id: name,
    name,
    category,
    colorHex: '#3E7B4F',
    colorName: 'Verde',
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}

describe('conTu', () => {
  it.each<[string, GarmentCategory, string]>([
    ['Remera verde', 'arriba', 'Con tu remera verde'],
    ['Zapatillas rojas', 'calzado', 'Con tus zapatillas rojas'],
    ['Bermuda de jean clara', 'abajo', 'Con tu bermuda de jean clara'],
    ['Jeans rotos', 'abajo', 'Con tus jeans rotos'],
    ['Rompevientos azul', 'arriba', 'Con tu rompevientos azul'],
    ['Calzado negro', 'calzado', 'Con tu calzado negro'],
    // Los nombres propios conservan la mayúscula, y el número lo pone lo que es.
    ['Nike Dunk', 'calzado', 'Con tus Nike Dunk'],
    ['Samba', 'calzado', 'Con tus Samba'],
    ['Fila Disruptor', 'calzado', 'Con tus Fila Disruptor'],
    ['Adidas negra', 'arriba', 'Con tu Adidas negra'],
    ['Nike Tech', 'arriba', 'Con tu Nike Tech'],
    // Los que ya vienen con una palabra que acompaña.
    ['Mis Samba', 'calzado', 'Con tus Samba'],
    ['Mi remera de la suerte', 'arriba', 'Con tu remera de la suerte'],
    ['La de siempre', 'arriba', 'Con la de siempre'],
    ['Los de la montaña', 'calzado', 'Con los de la montaña'],
    ['REMERA NEGRA', 'arriba', 'Con tu REMERA NEGRA'],
  ])('"%s" (%s): %s', (name, category, frase) => {
    expect(conTu(prenda(name, category))).toBe(frase);
  });

  it('a los nombres que pone la IA, que no dicen el color, se lo suma', () => {
    expect(conTu(prenda('Remera', 'arriba'))).toBe('Con tu remera verde');
    expect(conTu(prenda('Campera deportiva', 'arriba', { colorName: 'Negro' }))).toBe('Con tu campera deportiva negra');
    expect(conTu(prenda('Zapatillas', 'calzado', { colorName: 'Blanco' }))).toBe('Con tus zapatillas blancas');
    expect(conTu(prenda('Remera de Boca', 'arriba', { colorName: 'Azul', sporty: true }))).toBe('Con tu remera de Boca');
  });
});

it('en una lista, igual que en la frase', () => {
  expect([prenda('Remera', 'arriba'), prenda('Short de jean', 'abajo'), prenda('Nike Dunk', 'calzado')].map(nombreEnFrase)).toEqual([
    'remera verde',
    'short de jean',
    'Nike Dunk',
  ]);
});

/** Las opciones de una prenda que combina con estas. */
function opciones(combinaCon: readonly Garment[], falta: readonly ZonaDeLook[] = []) {
  const enZona = (zona: ZonaDeLook) => combinaCon.filter(({ category }) => CATEGORY_ZONE[category] === zona);
  return { prenda: prenda('Remera', 'arriba'), opciones: [], combinaCon: { torso: enZona('torso'), piernas: enZona('piernas'), pies: enZona('pies') }, falta };
}
const varias = (cuantas: number, name: string, category: GarmentCategory) =>
  Array.from({ length: cuantas }, (_, i) => prenda(`${name} ${i + 1}`, category));

describe('combinaConFrase', () => {
  const chino = prenda('Chino beige', 'abajo');
  const jean = prenda('Jean', 'abajo');

  it.each<[string, readonly Garment[], string]>([
    ['pantalones distintos y zapatillas', [jean, chino, ...varias(5, 'Zapatillas', 'calzado')], '2 pantalones y 5 zapatillas'],
    ['una de cada una', [chino, prenda('Samba', 'calzado')], '1 pantalón y 1 par de zapatillas'],
    ['bermudas', [...varias(2, 'Bermuda de jean', 'abajo'), ...varias(6, 'Zapatillas', 'calzado')], '2 bermudas y 6 zapatillas'],
    ['una bermuda y un short', [prenda('Bermuda', 'abajo'), prenda('Short', 'abajo')], '2 shorts'],
    ['jeans', varias(3, 'Jean', 'abajo'), '3 jeans'],
    ['polleras', varias(2, 'Pollera', 'pollera'), '2 polleras'],
    ['una pollera y un pantalón', [prenda('Pollera', 'pollera'), jean], '2 prendas de abajo'],
    ['una de abajo que no se sabe qué es', [prenda('El negro ancho', 'abajo')], '1 pantalón'],
    ['borcegos', [chino, ...varias(2, 'Borcegos', 'calzado')], '1 pantalón y 2 borcegos'],
    ['calzado de todo tipo', [chino, prenda('Botas', 'calzado'), prenda('Zapatillas', 'calzado')], '1 pantalón y 2 pares de calzado'],
    ['un calzado que no se sabe qué es', [chino, prenda('Calzado negro', 'calzado')], '1 pantalón y 1 par de calzado'],
    ['sin calzado que vaya', [jean, chino], '2 pantalones'],
    [
      'desde una de abajo',
      [...varias(5, 'Remera', 'arriba'), prenda('Buzo', 'arriba'), ...varias(3, 'Zapatillas', 'calzado')],
      '6 prendas de arriba y 3 zapatillas',
    ],
    ['desde un calzado', [...varias(4, 'Remera', 'arriba'), jean, chino], '4 remeras y 2 pantalones'],
    ['una remera sola', [prenda('Remera', 'arriba'), ...varias(2, 'Botas', 'calzado')], '1 remera y 2 botas'],
  ])('%s', (_, combinaCon, frase) => {
    expect(combinaConFrase(opciones(combinaCon))).toBe(`Combina con ${frase} que ya tenés`);
  });

  it('null si no combina con nada', () => {
    expect(combinaConFrase(opciones([]))).toBeNull();
  });
});

it('loQueFalta', () => {
  expect(loQueFalta(opciones([], ['piernas']))).toBe('Cargá un pantalón para ver con qué va');
  expect(loQueFalta(opciones([], ['torso']))).toBe('Cargá una prenda de arriba para ver con qué va');
  expect(loQueFalta(opciones([], ['piernas', 'torso']))).toBe('Cargá una prenda de arriba y un pantalón para ver con qué va');
  expect(loQueFalta(opciones([]))).toBeNull();
});
