import { createFiltroDeCuentas, createFiltroDeTitulos, nombreParaBuscar, type ArtistaDeLooks } from './titulosLooks';

const KANYE: ArtistaDeLooks = { nombre: 'Kanye West', alias: ['Ye', 'Yeezy', 'Kanye', 'Kanye Omari West', 'The Artist'], instagram: 'ye' };
const MESSI: ArtistaDeLooks = { nombre: 'Lionel Messi', alias: ['Leo', 'Messi', 'Leo Messi', 'Lionel Andrés Messi'], instagram: 'leomessi' };
const HARRY: ArtistaDeLooks = { nombre: 'Harry Styles', alias: ['Styles', 'Harry Edward Styles'], instagram: 'harrystyles' };
const ROCKY: ArtistaDeLooks = { nombre: 'A$AP Rocky', alias: ['Rakim Athelaston Mayers', 'Lord Flacko'], instagram: 'asaprocky' };
const BALVIN: ArtistaDeLooks = { nombre: 'J. Balvin', alias: ['José Álvaro Osorio Balvín'], instagram: 'jbalvin' };
const BEYONCE: ArtistaDeLooks = { nombre: 'Beyoncé', alias: ['Beyoncé Knowles', 'Queen Bey'], instagram: 'beyonce' };
const BENITO: ArtistaDeLooks = { nombre: 'Bad Bunny', alias: ['Benito Antonio Martínez Ocasio', 'Benito'], instagram: 'badbunnypr' };
const ZENDAYA: ArtistaDeLooks = { nombre: 'Zendaya', alias: ['Zendaya Coleman'], instagram: 'zendaya' };
const DRAKE: ArtistaDeLooks = { nombre: 'Drake', alias: ['Drizzy', 'Aubrey Drake Graham'], instagram: 'champagnepapi' };
const SELENA: ArtistaDeLooks = { nombre: 'Selena', alias: ['Selena Quintanilla'], instagram: null };
const TYLER: ArtistaDeLooks = { nombre: 'Tyler, the Creator', alias: ['Tyler Okonma'], instagram: 'feliciathegoat' };
const LILNASX: ArtistaDeLooks = { nombre: 'Lil Nas X', alias: [], instagram: 'lilnasx' };
const PINK: ArtistaDeLooks = { nombre: 'P!nk', alias: ['Alecia Beth Moore'], instagram: 'pink' };
const SIMON: ArtistaDeLooks = { nombre: 'Angus & Julia Stone', alias: [], instagram: null };

const pasa = (persona: ArtistaDeLooks, titulo: string, valeLaCuenta = false) => createFiltroDeTitulos(persona)(titulo, valeLaCuenta) === 'si';

/** Con el nombre adelante, para que se lea en el resultado del test. */
const casos = (filas: [ArtistaDeLooks, string][]) => filas.map(([persona, titulo]) => [persona.nombre, titulo, persona] as const);

describe('títulos que nombran al artista: pasan', () => {
  it.each(
    casos([
      [KANYE, 'Kanye West street style'],
      [KANYE, 'KANYE WEST OUTFITS'],
      [KANYE, "Kanye West's Best Street Style Looks"],
      [KANYE, 'Kanye West with black hoodie'],
      [KANYE, 'Kanye West w/ a leather jacket'],
      [KANYE, 'Kanye West in jeans and boots, Paris 2022'],
      [KANYE, 'Kanye West in Black and White Outfit | GQ'],
      [KANYE, 'Kanye West Outfits & Style'],
      [KANYE, 'Kanye West and his best outfits'],
      [KANYE, 'Kanye Omari West at Paris Fashion Week'],
      [KANYE, 'Pin by Marcus and Leo on Kanye West'],
      [KANYE, 'Kanye West out and about in New York | E! News'],
      [KANYE, 'Kanye West wears dad shoes in Calabasas'],
      [KANYE, 'kanye west | Kanye fashion, Kanye west style, Yeezy fashion'],
      [KANYE, 'Kanye West fancy suit'], // "fancy" no es "fan"
      [KANYE, 'Kanye street style'], // un alias de una palabra, que es parte de su nombre
      [KANYE, "Kanye West: Kanye's Balenciaga era"], // con el nombre entero, el alias suelto no se mira
      [MESSI, 'Messi street style'],
      [MESSI, 'El look de Messi en Miami'],
      [ROCKY, 'ASAP Rocky street style'],
      [ROCKY, 'A$AP Rocky wearing a grey suit and tie'],
      [ROCKY, '#asaprocky #streetstyle'],
      [BALVIN, 'J Balvin con campera de cuero y jean'],
      [BALVIN, 'José Alvaro Osorio Balvin en la semana de la moda'],
      [BEYONCE, 'beyonce street style'],
      [BEYONCE, 'Los mejores looks de Beyoncé'],
      [BEYONCE, "Queen Bey's denim outfit"],
      [BENITO, 'Los mejores outfits de Bad Bunny'],
      [BENITO, 'Top 10 looks de Bad Bunny'],
      [BENITO, 'Bad Bunny y su look en la Met Gala'],
      [BENITO, 'Bad Bunny con un gran abrigo negro'],
      [ZENDAYA, 'Zendaya steps out in New York'],
      [ZENDAYA, 'La actriz Zendaya en París'],
      [ZENDAYA, 'Así luce Zendaya en la alfombra roja'],
      [ZENDAYA, 'Zendaya, 27, Rocks a Crop Top and Cargo Pants'],
      [DRAKE, 'Rapper Drake leaving a restaurant'],
      [DRAKE, "Drake's best outfits of 2023"],
      [TYLER, 'Tyler The Creator Outfits'],
      [LILNASX, 'Lil Nas X red carpet look'],
      [PINK, 'P!nk street style'],
      [PINK, 'Singer Pink in a denim jacket'],
      [SIMON, 'Angus and Julia Stone outfits'],
    ]),
  )('%s: %s', (_, titulo, persona) => {
    expect(pasa(persona, titulo)).toBe(true);
  });
});

describe('títulos que no nombran al artista o nombran a otra persona: quedan afuera', () => {
  it.each(
    casos([
      // No lo nombran.
      [KANYE, 'Street style full body outfit'],
      [KANYE, 'Kim Kardashian street style'],
      [KANYE, 'West Coast street style'],
      [KANYE, 'Yeezy outfit men'], // un alias que también es una marca
      [KANYE, 'What did ye wear in Paris'],
      [KANYE, 'The Artist street style'],
      [MESSI, 'Leo street style'], // un alias que es cualquier Leo
      [HARRY, 'Styles for summer outfits'], // un alias que es una palabra de moda
      [BENITO, 'Badminton bunny outfit'],
      [BENITO, 'Benito street style'],
      [PINK, 'Pink outfit street style'],
      // Nombran a otra persona.
      [KANYE, 'Kanye West with Bianca Censori'],
      [KANYE, 'Kanye West and Kim Kardashian street style'],
      [KANYE, 'Kim Kardashian & Kanye West'],
      [KANYE, 'Kanye West w/ Jay-Z'],
      [KANYE, 'Kanye West vs. Drake: who wore it better'],
      [KANYE, 'Kanye West ft. Rihanna'],
      [KANYE, 'Kanye West x Virgil Abloh'],
      [KANYE, 'Kanye West y Kim Kardashian'],
      [KANYE, 'Kanye West con Bianca Censori'],
      [KANYE, 'Kanye West junto a su hija North'],
      [KANYE, 'Kanye West in black and Bianca Censori'],
      [BEYONCE, 'Beyoncé with Blue Ivy'], // un color no alcanza
      [BEYONCE, 'Beyoncé and Pink'],
      // Hablan de alguien suyo.
      [KANYE, "Kanye West's wife steps out in Paris"],
      [KANYE, "Kanye West's son at the airport"],
      [KANYE, "Kanye West's bodyguard street style"],
      [KANYE, "Kanye West's Censori era"],
      [KANYE, 'La novia de Kanye West'],
      [KANYE, 'North, hija de Kanye West'],
      [KANYE, 'Bianca Censori wears Kanye West’s new collection'],
      [KANYE, 'Julia Fox in Kanye West'],
      [KANYE, 'How to dress like Kanye West'],
      // El nombre suelto es de otra persona.
      [MESSI, 'Thiago Messi outfit'],
      [MESSI, 'Antonela Messi street style'],
      [DRAKE, 'Nick Drake street style'],
      [DRAKE, 'Drake Bell outfit'],
      [SELENA, 'Selena Gomez street style'],
      [SELENA, 'selena gomez outfit'],
    ]),
  )('%s: %s', (_, titulo, persona) => {
    expect(pasa(persona, titulo)).toBe(false);
  });
});

describe('títulos que nombran al artista, pero no son una foto suya', () => {
  it.each([
    'Kanye West fan outfit',
    'Kanye West inspired outfit',
    'Outfit inspirado en Kanye West',
    'Kanye West lookalike street style',
    'Kanye West costume',
    'Disfraz de Kanye West',
    'Kanye West cosplay',
    'Kanye West concert outfit',
    'Outfits para el concierto de Kanye West',
    'Kanye West drawing',
    'Dibujo de Kanye West',
    'Kanye West fan art',
    'Kanye West Funko Pop',
    'Muñeco de Kanye West',
    'Kanye West action figure',
    'Kanye West album cover',
    'Tapa del disco de Kanye West',
    'Kanye West covers GQ',
    'Kanye West en la tapa de Vogue',
    'Kanye West poster',
    'Kanye West wallpaper HD',
    'Kanye West leather jacket for sale',
    'Comprar campera Kanye West',
    'Kanye West jacket $120',
    'Kanye West jacket 90 €',
    'Zapatillas de Kanye West',
    'Kanye West vintage t-shirt',
    'Chica con remera de Kanye West',
    'Shop the look: Kanye West',
    'Best dressed rappers: Kanye West',
  ])('%s', (titulo) => {
    expect(pasa(KANYE, titulo)).toBe(false);
  });
});

it('"ideas" e "inspo" quedan en duda; con otra persona, afuera', () => {
  const veredicto = createFiltroDeTitulos(KANYE);
  for (const titulo of ['Kanye West outfit ideas', '900+ Kanye West outfits ideas', 'kanye west inspo', 'Kanye West style inspiration']) {
    expect(veredicto(titulo, false)).toBe('quizas');
  }
  expect(veredicto('Kanye West and Bianca Censori outfit ideas', false)).toBe('no');
  expect(veredicto('Kanye West inspired outfit ideas', false)).toBe('no');
});

it('con un nombre de una o dos letras se busca por su alias', () => {
  expect(nombreParaBuscar({ nombre: 'Ye', alias: ['Yeezy', 'Kanye West'] })).toBe('Kanye West');
  expect(nombreParaBuscar({ nombre: 'Ye', alias: ['Yeezy'] })).toBe('Ye');
  expect(nombreParaBuscar({ nombre: 'Kanye West', alias: ['Kanye Omari West'] })).toBe('Kanye West');
});

describe('la cuenta oficial de Instagram', () => {
  it('vale en los resultados de Instagram, entera', () => {
    expect(pasa(BENITO, 'badbunnypr | Paris 2023', true)).toBe(true);
    expect(pasa(BENITO, 'Benito (@badbunnypr) • Instagram photos and videos', true)).toBe(true);
    expect(pasa(BENITO, 'BAD BUNNY (@badbunnypr) • Fotos y videos de Instagram', true)).toBe(true);
    expect(pasa(BENITO, 'badbunnyprfits | Paris 2023', true)).toBe(false);
    expect(pasa(BENITO, 'badbunnypr.daily | Paris 2023', true)).toBe(false);
  });

  it('en los demás no alcanza', () => {
    expect(pasa(BENITO, '@badbunnypr outfit')).toBe(false);
  });

  it('si es muy corta, tiene que llevar la arroba', () => {
    expect(pasa(KANYE, 'ye olde street style', true)).toBe(false);
    expect(pasa(KANYE, '@ye in Paris', true)).toBe(true);
  });
});

describe('cuentas de fans', () => {
  const esDeFans = (titulo: string, cuenta: string | null = null, persona = BENITO) => createFiltroDeCuentas(persona)(titulo, cuenta);

  it.each(['badbunnyfits', 'badbunny', 'bad.bunny.pr', 'badbunnypr_', 'benitomartinez.fans', 'outfits.daily', 'reggaeton_fc', 'celebrity.closet', 'streetstyle', 'thebunnyworld'])(
    '%s, afuera',
    (cuenta) => {
      expect(esDeFans('Bad Bunny en París', cuenta)).toBe(true);
      expect(esDeFans(`Bad Bunny en París (@${cuenta})`)).toBe(true);
    },
  );

  it('la oficial y la de una revista, adentro', () => {
    for (const cuenta of ['badbunnypr', 'BadBunnyPR', 'gq', 'voguemagazine', 'hypebeast', null]) expect(esDeFans('Bad Bunny en París', cuenta)).toBe(false);
    expect(esDeFans('Bad Bunny (@badbunnypr) • Instagram photos')).toBe(false);
    expect(esDeFans('voguemagazine on Instagram: "Bad Bunny"')).toBe(false);
  });

  it('distingue el nombre para mostrar de un usuario', () => {
    expect(esDeFans('Rosalia on Instagram: "París"', null, { nombre: 'Rosalía', alias: [], instagram: 'rosalia.vt' })).toBe(false);
    expect(esDeFans('rosaliafits on Instagram: "París"', null, { nombre: 'Rosalía', alias: [], instagram: 'rosalia.vt' })).toBe(true);
  });
});
