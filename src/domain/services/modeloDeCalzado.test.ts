import { esEspejada, marcaDeFoto } from './fotoEspejada';
import { diceElModelo, esElMismoModelo, recortarPorPalabra } from './modeloDeCalzado';

it('un nombre dice el modelo si tiene todas sus palabras, en cualquier orden y sin mirar mayúsculas ni signos', () => {
  expect(diceElModelo('Mis Dunk Low de NIKE', 'Nike Dunk Low')).toBe(true);
  expect(diceElModelo('Asics gel 1130', 'Asics Gel-1130')).toBe(true);
  expect(diceElModelo('Nike Dunk', 'Nike Dunk Low')).toBe(false);
  expect(diceElModelo('Zapatilla', '')).toBe(false);
});

it('es el mismo modelo aunque uno diga más que el otro', () => {
  expect(esElMismoModelo('Nike SB Dunk Low', 'Nike SB Dunk Low Rodeo')).toBe(true);
  expect(esElMismoModelo('Adidas Samba OG', 'Adidas Samba')).toBe(true);
  expect(esElMismoModelo('Nike Dunk Low', 'Nike Dunk High Panda')).toBe(false);
  expect(esElMismoModelo('Asics Gel-1130', 'Asics Gel-1090')).toBe(false);
  expect(esElMismoModelo('Nike Air Jordan 1 High', 'Air Jordan 1 High Bred')).toBe(true);
  expect(esElMismoModelo('Nike Air Jordan 1', 'Air Jordan 11')).toBe(false);
  expect(esElMismoModelo('New Balance 990 v6', 'New Balance 990v6')).toBe(true);
  expect(esElMismoModelo('New Balance 990v5', 'New Balance 990v6')).toBe(false);
});

it('un nombre largo se corta entre palabras', () => {
  expect(recortarPorPalabra('Nike SB Dunk Low Rodeo')).toBe('Nike SB Dunk Low Rodeo');
  expect(recortarPorPalabra('New Balance 990v6 Made in USA Teddy Santis')).toBe('New Balance 990v6 Made in USA Teddy');
  expect(recortarPorPalabra('  Converse   Chuck 70 ')).toBe('Converse Chuck 70');
});

it('la referencia dice si la foto está espejada; las de antes cuentan como al derecho', () => {
  const ref = (espejada: boolean) => `ana/m1abc-x7k2pq${marcaDeFoto(espejada)}.jpg`;
  expect(esEspejada(ref(true))).toBe(true);
  expect(esEspejada(ref(false))).toBe(false);
  expect(esEspejada('ana/m1abc-x7k2pq-espejada.PNG')).toBe(true);
  expect(esEspejada('ana-espejada/foto.jpg')).toBe(false);
  expect(esEspejada(null)).toBe(false);
});
