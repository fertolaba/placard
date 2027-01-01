import type { Garment, GarmentCategory } from '../entities/Garment';
import { explainOutfit } from './outfitExplanation';
import { empiezaPorLoQueEs, vaConTus } from './nombreEnFrase';

const prenda = (name: string, category: GarmentCategory = 'calzado', colorHex = '#C0392B', colorName = 'Rojo'): Garment => ({
  id: name,
  name,
  category,
  colorHex,
  colorName,
  secondaryColors: [],
  seasons: ['verano'],
  sporty: false,
  classic: false,
  photoRef: null,
  imageUri: null,
  createdAt: new Date(0),
});

it.each([
  ['Zapatillas verde agua', true, true],
  ['Zapatilla negra', true, false],
  ['Nike SB Dunk Low Rodeo', false, true],
  ['Asics Gel-1130', false, true],
  ['Jordan rojas', false, true],
])('un calzado: %s', (name, porLoQueEs, conTus) => {
  expect([empiezaPorLoQueEs(prenda(name)), vaConTus(prenda(name))]).toEqual([porLoQueEs, conTus]);
});

it('en otra prenda la marca no la hace plural', () => {
  expect(vaConTus(prenda('Adidas negra', 'arriba'))).toBe(false);
  expect(empiezaPorLoQueEs(prenda('Remera de Boca', 'arriba'))).toBe(true);
});

it('la explicación de un outfit nombra el modelo como se escribe', () => {
  const look = [prenda('Remera', 'arriba', '#EDEAE4', 'Blanco'), prenda('Jean', 'abajo', '#26262B', 'Negro'), prenda('Nike SB Dunk Low')];
  expect(JSON.stringify(explainOutfit(look))).toContain('El rojo de tus Nike SB Dunk Low');
});
