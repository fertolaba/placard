import { enPalabras, esElMismoNombre, nombreCoincide } from './nombreCoincide';

describe('nombreCoincide', () => {
  it('lo escrito coincide con un nombre si cada palabra empieza una del nombre', () => {
    expect(nombreCoincide('Bad Bunny', 'bad bun')).toBe(true);
    expect(nombreCoincide('Rosalía', 'ROSALIA')).toBe(true);
    expect(nombreCoincide('Lionel Messi', 'messi')).toBe(true);
    expect(nombreCoincide('Debra Messing', 'leo messi')).toBe(false);
    expect(nombreCoincide('Central Español', 'central cee')).toBe(false);
  });

  it('Rauw Alejandro no es Raúl Cáceres ni Alejandro Rae', () => {
    expect(nombreCoincide('Rauw Alejandro', 'Rauw Alejandro')).toBe(true);
    expect(nombreCoincide('Raúl Alejandro Cáceres', 'Rauw Alejandro')).toBe(false);
    expect(nombreCoincide('Alejandro Rae', 'Rauw Alejandro')).toBe(false);
  });

  it('el signo de "A$AP" es una letra, y algo sin letras no coincide con nadie', () => {
    expect(enPalabras('A$AP Rocky')).toEqual(['asap', 'rocky']);
    expect(nombreCoincide('A$AP Rocky', 'asap')).toBe(true);
    expect(nombreCoincide('Bad Bunny', '¿?')).toBe(false);
  });
});

it('el mismo nombre es el nombre completo, no una parte', () => {
  expect(esElMismoNombre('Rosalía', 'rosalia')).toBe(true);
  expect(esElMismoNombre('Rosalía Lombardo', 'rosalia')).toBe(false);
  expect(esElMismoNombre('', '')).toBe(false);
});
