import { buscoOtroNombre, looksEnGoogle, looksEnPinterest, masLooksEnPinterest } from './busquedasDeLooks';

const YE = { nombre: 'Kanye West', alias: ['Ye'] };

describe('las búsquedas de looks', () => {
  it('Pinterest: el nombre y "outfits", y la página 2 con el mismo texto', () => {
    expect(looksEnPinterest(YE)).toEqual({ en: 'pinterest', texto: 'Kanye West outfits' });
    expect(looksEnPinterest(YE, 'abc')).toEqual({ en: 'pinterest', texto: 'Kanye West outfits', siguiente: 'abc' });
  });

  it('"Buscar más" es otra búsqueda de Pinterest', () => {
    expect(masLooksEnPinterest(YE)).toEqual({ en: 'pinterest', texto: 'Kanye West street style' });
  });

  it('el respaldo de Google va con el nombre entre comillas', () => {
    expect(looksEnGoogle(YE)).toEqual({ en: 'google', texto: '"Kanye West" outfit full body street style' });
  });

  it.each([
    ['Earl "Sweatshirt" Kgositsile', 'Earl Sweatshirt Kgositsile'],
    ['«Bad» “Bunny”', 'Bad Bunny'],
    ["Sinéad O'Connor", "Sinéad O'Connor"], // un apóstrofo no es una comilla
  ])('a Pinterest nunca le llegan comillas, y a Google solo las que envuelven el nombre: %s', (nombre, limpio) => {
    const persona = { nombre, alias: [] };
    expect(looksEnPinterest(persona).texto).toBe(`${limpio} outfits`);
    expect(masLooksEnPinterest(persona).texto).toBe(`${limpio} street style`);
    expect(looksEnGoogle(persona).texto).toMatch(new RegExp(`^"${limpio}" `));
  });

  it('un nombre demasiado corto se busca por un alias que no se confunda', () => {
    const persona = { nombre: 'Ye', alias: ['Kanye West'] };
    expect(looksEnPinterest(persona).texto).toBe('Kanye West outfits');
  });
});

describe('si Pinterest corrigió la consulta', () => {
  const pedido = (nombre: string) => looksEnPinterest({ nombre, alias: [] }).texto;

  it.each([
    ['Rosalía', 'rosalia outfits'],
    ['Bad Bunny', 'badbunny outfit'],
    ['A$AP Rocky', 'asap rocky outfits'],
    ['Ke$ha', 'kesha outfits'],
    ['BLACKPINK', 'black pink outfits'],
    ['The Weeknd', 'weeknd outfits'],
    ["Destiny's Child", 'destinys child outfits'],
    ['Tyler, the Creator', 'tyler the creator outfits'],
    ['21 Savage', '21 savage outfits'],
  ])('%s es el mismo que "%s"', (nombre, buscado) => {
    expect(buscoOtroNombre(pedido(nombre), buscado)).toBe(false);
  });

  it('otro nombre es otra persona', () => {
    expect(buscoOtroNombre(pedido('Omar Courtz'), 'omar courts outfits')).toBe(true);
    expect(buscoOtroNombre(pedido('Duki'), 'duke outfits')).toBe(true);
    expect(buscoOtroNombre(masLooksEnPinterest({ nombre: 'Omar Courtz', alias: [] }).texto, 'omar courtz street style')).toBe(false);
  });
});
