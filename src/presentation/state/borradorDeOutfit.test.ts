import type { Armado } from '../outfits/armado';
import { escribirBorrador, leerBorrador, olvidarBorrador } from './borradorDeOutfit';

const armado = (arriba: string): Armado => ({
  eleccion: { arriba, abajo: 'jean', calzado: null },
  fijas: [],
  vistas: [],
  nombre: null,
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
