import { ordenarPorMatch } from './match';

it('de mayor a menor; si empatan queda el orden de antes, y las que chocan van al final', () => {
  const opciones = [
    { id: 'a', match: 85 },
    { id: 'choca', match: null },
    { id: 'b', match: 92 },
    { id: 'c', match: 85 },
    { id: 'd', match: 97 },
    { id: 'e', match: 92 },
  ];
  expect(ordenarPorMatch(opciones).map(({ id }) => id)).toEqual(['d', 'b', 'e', 'a', 'c', 'choca']);
});
