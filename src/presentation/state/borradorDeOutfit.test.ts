import type { Armado } from '../outfits/armado';
import { cualBorrador, escribirBorrador, leerBorrador, olvidarBorrador } from './borradorDeOutfit';

const armado = (arriba: string): Armado => ({
  eleccion: { arriba, abajo: 'jean', calzado: null },
  fijas: [],
  vistas: [],
  nombre: null,
  accesorios: {},
  cambio: true,
});

it('hay uno por cuenta y por outfit que se edita', () => {
  const [nuevo, editado] = [armado('remera'), armado('camisa')];
  escribirBorrador('juli', null, nuevo);
  escribirBorrador('juli', 'propio-1', editado);
  expect(leerBorrador('juli', null)).toBe(nuevo);
  expect(leerBorrador('juli', 'propio-1')).toBe(editado);
  expect(leerBorrador('juli', 'propio-2')).toBeNull();
  expect(leerBorrador('otra cuenta', null)).toBeNull();
  expect(leerBorrador(null, null)).toBeNull();
});

it('al guardar se olvida solo ese', () => {
  olvidarBorrador('juli', 'propio-1');
  expect(leerBorrador('juli', 'propio-1')).toBeNull();
  expect(leerBorrador('juli', null)).not.toBeNull();
});

it('"Cambiar algo" no toca el de "+ Armar" ni el de un propio, y cada entrada empieza de cero', () => {
  const fijada = { id: 'remera', outfit: ['remera', 'jean'] };
  const [nuevo, editado] = [armado('remera'), armado('camisa')];
  escribirBorrador('ana', cualBorrador({ propioId: null, fijada: null }, ':r1:'), nuevo);
  escribirBorrador('ana', cualBorrador({ propioId: 'propio-1', fijada: null }, ':r2:'), editado);

  const cual = cualBorrador({ propioId: null, fijada }, ':r3:');
  expect(leerBorrador('ana', cual)).toBeNull();
  escribirBorrador('ana', cual, armado('buzo'));
  expect(leerBorrador('ana', cualBorrador({ propioId: null, fijada }, ':r4:'))).toBeNull();
  olvidarBorrador('ana', cual);

  expect(cualBorrador({ propioId: null, fijada: null, desdeId: 'del mazo' }, ':r5:')).toBe(cualBorrador({ propioId: null, fijada }, ':r5:'));
  expect(leerBorrador('ana', null)).toBe(nuevo);
  expect(leerBorrador('ana', 'propio-1')).toBe(editado);
});
