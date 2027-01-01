import { bermudaNegra, blancas, garment, remera } from '../testing/catorcePrendas';
import { tapaLasMedias } from './accesoriosDelLook';
import { ordenarAccesorios } from './ordenarAccesorios';

const gorra = (id: string, ...colores: string[]) => garment(id, id, 'accesorio', colores, { subtipo: 'gorra' });
const leer = (look: Parameters<typeof ordenarAccesorios>[1], ...gorras: ReturnType<typeof gorra>[]) =>
  ordenarAccesorios(gorras, look).map(({ accesorio, motivo }) => [accesorio.id, motivo]);

const look = [remera('verde', 'Remera verde', ['Verde']), bermudaNegra, blancas];

it('con una remera verde: primero lo que repite el verde, después los neutros y al final lo que suma color', () => {
  expect(leer(look, gorra('roja', 'Rojo'), gorra('negra', 'Negro'), gorra('blanca y verde', 'Blanco', 'Verde'), gorra('verde', 'Verde'), gorra('beige', 'Beige'))).toEqual([
    ['verde', 'Repite el verde'],
    ['blanca y verde', 'Repite el verde'],
    ['negra', 'Va con todo'],
    ['beige', 'Va con todo'],
    ['roja', 'Le da color'],
  ]);
});

it('un negro con negro "va con todo", y el azul de un jean no cuenta como color para repetir', () => {
  const jean = garment('jean', 'Jean', 'abajo', ['Azul denim'], { subtipo: 'jean' });
  expect(leer([remera('negra', 'Remera negra', ['Negro']), jean], gorra('azul', 'Azul'), gorra('negra', 'Negro'))).toEqual([
    ['negra', 'Va con todo'],
    ['azul', 'Le da color'],
  ]);
});

it('las medias casi no se ven con un pantalón largo; con una bermuda o una pollera, sí', () => {
  expect(tapaLasMedias(garment('j', 'Jean', 'abajo', ['Negro'], { subtipo: 'jean' }))).toBe(true);
  expect(tapaLasMedias(bermudaNegra)).toBe(false);
  expect(tapaLasMedias(garment('p', 'Pollera', 'pollera', ['Negro']))).toBe(false);
});
