import type { Garment, GarmentCategory } from '../entities/Garment';
import { explainOutfit } from './outfitExplanation';
import { conSuArticulo, empiezaPorLoQueEs, vaConTus } from './nombreEnFrase';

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

it.each<[string, GarmentCategory, Partial<Garment>, string]>([
  ['Remera verde', 'arriba', {}, 'la remera verde'],
  ['Buzo', 'arriba', {}, 'el buzo'],
  ['Crop top', 'top', {}, 'el crop top'],
  ['Pantalón sastrero', 'abajo', {}, 'el pantalón sastrero'],
  ['Shorts de jean', 'abajo', {}, 'los shorts de jean'],
  ['Zapatilla negra', 'calzado', {}, 'la zapatilla negra'],
  ['Mocasines', 'calzado', {}, 'los mocasines'],
  ['Nike SB Dunk Low', 'calzado', {}, 'las Nike SB Dunk Low'],
  ['Adidas negra', 'arriba', { subtipo: 'campera_deportiva' }, 'la Adidas negra'],
  ['Adidas negro', 'arriba', { subtipo: 'buzo' }, 'el Adidas negro'], // la marca termina en "a", pero es un buzo
  ['Mis Samba', 'calzado', {}, 'las Samba'],
  ['La de siempre', 'arriba', {}, 'la de siempre'],
  ['REMERA BOCA', 'arriba', {}, 'la REMERA BOCA'],
])('con su artículo: %s', (name, category, extra, texto) => {
  expect(conSuArticulo({ ...prenda(name, category), ...extra })).toBe(texto);
});

it('la explicación de un outfit nombra el modelo como se escribe', () => {
  const look = [prenda('Remera', 'arriba', '#EDEAE4', 'Blanco'), prenda('Jean', 'abajo', '#26262B', 'Negro'), prenda('Nike SB Dunk Low')];
  expect(JSON.stringify(explainOutfit(look))).toContain('El rojo de tus Nike SB Dunk Low');
});
