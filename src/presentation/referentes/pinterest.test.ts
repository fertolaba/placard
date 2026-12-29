import { busquedaEnPinterest } from './pinterest';

describe('buscar en Pinterest', () => {
  it.each(['A$AP Rocky', 'Rosalía', 'Tyler, the Creator', 'Simon & Garfunkel', '¿Téo?', 'C#'])('busca "%s outfit" tal cual', (nombre) => {
    const url = busquedaEnPinterest(nombre);
    expect(url).toMatch(/^https:\/\/www\.pinterest\.com\/search\/pins\/\?q=[^\s&#$]+$/);
    expect(new URL(url).searchParams.get('q')).toBe(`${nombre} outfit`);
  });
});
