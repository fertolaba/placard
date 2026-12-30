import { createFiltroDeCuentas, createFiltroDePines, createFiltroDeTitulos, nombreParaBuscar, sinQuienLoSubio, type ArtistaDeLooks, type TextosDePin } from './titulosLooks';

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
const OMAR: ArtistaDeLooks = { nombre: 'Omar Courtz', alias: ['Joshua Omar Medina Cruz'], instagram: 'omarcourtz' };
const ROSALIA: ArtistaDeLooks = { nombre: 'Rosalía', alias: ['Rosalía Vila Tobella'], instagram: 'rosalia.vt' };
const EMILIA: ArtistaDeLooks = { nombre: 'Emilia Mernes', alias: ['Emilia', 'Emilia Mernes Rueda'], instagram: 'emiliamernes' };
const NICKI: ArtistaDeLooks = { nombre: 'Nicki Nicole', alias: ['Nicole Denise Cucco'], instagram: 'nicki.nicole' };
const RAUW: ArtistaDeLooks = { nombre: 'Rauw Alejandro', alias: ['Raúl Alejandro Ocasio Ruiz'], instagram: 'rauwalejandro' };
const TRUENO: ArtistaDeLooks = { nombre: 'Trueno', alias: ['Mateo Palacios Corazzina'], instagram: 'trueno' };
const DUKI: ArtistaDeLooks = { nombre: 'Duki', alias: ['Mauro Ezequiel Lombardo'], instagram: 'duki' };
const KAROL: ArtistaDeLooks = { nombre: 'Karol G', alias: ['Carolina Giraldo Navarro'], instagram: 'karolg' };
const SHAKIRA: ArtistaDeLooks = { nombre: 'Shakira', alias: ['Shakira Isabel Mebarak Ripoll'], instagram: 'shakira' };
const MORA: ArtistaDeLooks = { nombre: 'Mora', alias: ['Gabriel Mora Quintero'], instagram: 'mora' };
const JLO: ArtistaDeLooks = { nombre: 'Jennifer Lopez', alias: ['Jennifer Lynn Lopez'], instagram: 'jlo' };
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

describe('los pines de Pinterest', () => {
  const pin = (textos: Partial<TextosDePin> | string): TextosDePin => ({
    titulo: '',
    descripcion: '',
    alternativo: '',
    tablero: '',
    ...(typeof textos === 'string' ? { titulo: textos } : textos),
  });
  const veredicto = (persona: Parameters<typeof createFiltroDePines>[0], textos: Partial<TextosDePin> | string) => createFiltroDePines(persona)(pin(textos));
  const pines = (filas: [ArtistaDeLooks, Partial<TextosDePin> | string][]) =>
    filas.map(([persona, textos]) => [persona.nombre, typeof textos === 'string' ? textos : Object.values(textos).join(' / '), persona, textos] as const);

  describe('lo nombran: van primero', () => {
    it.each(
      pines([
        [BENITO, 'Bad Bunny'],
        [BENITO, 'BAD BUNNY OUTFITS'],
        [BENITO, 'Bad Bunny outfit ideas'], // con su nombre se toleran
        [BENITO, 'bad bunny inspo ♡'],
        [BENITO, 'Bad Bunny aesthetic wallpaper'],
        [BENITO, 'Los mejores looks de Bad Bunny 🐰🔥'],
        [BENITO, 'El traje de Bad Bunny en la Met Gala'],
        [BENITO, "Bad Bunny's 25 Best Outfits, From Skirts to Suits"],
        [BENITO, 'Bad Bunny x Adidas Campaign'],
        [BENITO, 'Bad Bunny x Calvin Klein'],
        [BENITO, 'Bad Bunny and His New Haircut'],
        [BENITO, '#badbunny #streetstyle #outfits'],
        [BENITO, 'Pin by Kendall Smith on Bad Bunny'], // quién lo guardó no importa
        [BENITO, { titulo: 'Benito 🥵', descripcion: 'Bad Bunny en París. Guardalo y seguime para más.' }],
        [BENITO, { descripcion: "Bad Bunny's style is bold and he never misses. Save it and follow for more!" }],
        [BENITO, { alternativo: 'bad bunny standing next to a car and holding a phone' }],
        [BENITO, { alternativo: 'Bad Bunny walking in front of fans and a statue' }],
        [BENITO, { titulo: '📸 @badbunnypr', tablero: 'fits' }],
        [BENITO, { tablero: 'Bad Bunny ❤️' }],
        [BENITO, { titulo: 'Bad Bunny en los Grammy', tablero: 'Travis Scott' }], // el tablero es de quien lo guardó
        [BENITO, { titulo: 'Bad Bunny street style', tablero: 'ootd' }],
        [OMAR, 'Omar Courtz fit'],
        [OMAR, { titulo: 'primera clase', descripcion: 'Omar Courtz 🇵🇷' }],
        [DRAKE, 'Drake fits'],
        [DRAKE, 'Vintage Drake Aesthetic'],
        [DRAKE, { alternativo: 'drake is wearing a black jacket and sunglasses' }],
        [PINK, 'P!nk Outfits'],
        [KANYE, 'Kanye outfits'],
        [KANYE, 'old kanye west fits 2009'],
        [KANYE, 'Ye (Kanye West) in Paris'],
        [ROSALIA, 'ROSALÍA OUTFITS 🦋'],
        [ROSALIA, 'la rosalia con botas y campera de cuero'],
        [ROCKY, 'A$AP Rocky and his Best Fits'],
        [OMAR, 'Omar Courtz outfits inspo aesthetic'],
        [OMAR, { titulo: 'Outfit inspo', tablero: 'Omar Courtz' }],
        // Lo que se puso el artista en un show no es ropa para ir a verlo.
        [KAROL, 'Karol G concert looks'],
        [KAROL, 'Karol G Mañana Será Bonito Tour outfits'],
        [SHAKIRA, 'Shakira Wolf Tour outfits'],
        [BENITO, 'Concierto de Bad Bunny en San Juan'],
        [OMAR, 'Omar Courtz concert look'],
        [OMAR, 'El outfit que usó Omar Courtz en el concierto'],
        [OMAR, 'What Omar Courtz wore to the concert'],
        [BENITO, "Bad Bunny's outfit for the concert"],
        [BENITO, 'Bad Bunny & Marni'],
        [EMILIA, 'Emilia Mernes con vestido de novia'],
        [EMILIA, 'Emilia look'],
        [EMILIA, 'Emilia ✨'],
        [DUKI, 'Duki outfit'],
        [MORA, 'Mora outfits'],
        [BENITO, '𝖇𝖆𝖉 𝖇𝖚𝖓𝖓𝖞'], // letras de adorno
        [BENITO, 'Conejo Malo en París'], // un apodo que no está entre sus alias
        [JLO, "JLo's street style"],
        [KAROL, 'Karol G Barbie premiere'],
      ]),
    )('%s: %s', (_, __, persona, textos) => {
      expect(veredicto(persona, textos)).toBe('lo_nombra');
    });
  });

  describe('si el título lo nombra, los demás textos pesan menos', () => {
    const conElNombre = (textos: Partial<TextosDePin>) => veredicto(BENITO, { titulo: 'Bad Bunny', ...textos });

    it.each(['collage', 'drawing references', 'Halloween costumes', 'how to dress', 'fan', 'concert outfits', 'Travis Scott'])('el tablero "%s" no lo descarta', (tablero) => {
      expect(conElNombre({ tablero })).toBe('lo_nombra');
    });

    it.each([
      'greets his fans in Puerto Rico',
      'His look was inspired by Puerto Rican culture',
      'The theme was Superfine',
      'Buy the May issue now',
      'Bad Bunny and Rimas Entertainment announce the tour',
    ])('una palabra suelta en la descripción, tampoco: "%s"', (descripcion) => {
      expect(conElNombre({ descripcion })).toBe('lo_nombra');
    });

    it.each(['Outfit inspired by Bad Bunny', 'cute inspired look', 'fan edit', 'fan art', 'What people wore', 'What to wear to his concert', 'grwm', '#ootd', '#badbunny #karolg'])(
      'una frase sobre la foto, u otro artista, sí: "%s"',
      (descripcion) => {
        expect(conElNombre({ descripcion })).toBe('no');
      },
    );
  });

  it('sin título, una descripción que es una oración tampoco se descarta por una palabra suelta', () => {
    expect(veredicto(BENITO, { descripcion: 'Bad Bunny greets his fans in Puerto Rico' })).toBe('lo_nombra');
    for (const descripcion of ['Bad Bunny fans', 'This is what people wore to the Bad Bunny concert last night', 'Bad Bunny inspired outfit for a night out with friends']) {
      expect(veredicto(BENITO, { descripcion })).toBe('no');
    }
  });

  it.each([
    'Outfits que la gente usó en el concierto de Omar Courtz',
    'Los looks del público en el concierto de Omar Courtz',
    'outfit omar courtz concert',
    'fit check omar courtz concert',
    'Outfit para ir a Omar Courtz',
    'Look para la residencia de Omar Courtz',
    'girls night: Omar Courtz edition',
    'Omar Courtz and his baby',
  ])('es de quienes lo van a ver, o de otro, aunque lo nombre: "%s"', (titulo) => {
    expect(veredicto(OMAR, titulo)).toBe('no');
  });

  it('"Maluma Baby" es él, no su hijo', () => {
    expect(veredicto({ nombre: 'Maluma', alias: ['Juan Luis Londoño Arias'], instagram: 'maluma' }, 'Maluma Baby')).not.toBe('no');
  });

  it('un tocayo no es él', () => {
    for (const titulo of ['Benito Skinner', 'Prince Harry', 'Lionel Richie']) expect(veredicto(BENITO, titulo)).toBe('no');
  });

  describe('el alternativo lo escribe una máquina', () => {
    it.each(['a man dressed up in a suit and tie', 'a man dressed as a cowboy', 'a man in a costume', 'a man standing in front of a poster'])('"%s" no descarta nunca', (alternativo) => {
      expect(veredicto(BENITO, { alternativo })).toBe('sin_nombre');
      expect(veredicto(BENITO, { titulo: 'Bad Bunny', alternativo })).toBe('lo_nombra');
    });

    it.each(['a drawing of a man in a hat', 'a cartoon of a man', 'an image of a cartoon character', 'a collage of photos'])('"%s", siempre', (alternativo) => {
      expect(veredicto(BENITO, { alternativo })).toBe('no');
      expect(veredicto(BENITO, { titulo: 'Bad Bunny', alternativo })).toBe('no');
    });
  });

  describe('no nombran a nadie: entran igual', () => {
    it.each(
      pines([
        [BENITO, {}], // un pin sin ningún texto
        [BENITO, 'Cozy Fall Vibes'],
        [BENITO, 'Streetwear baggy jeans outfit'],
        [BENITO, 'Mens fashion casual'],
        [BENITO, 'Paris Fashion Week Street Style'],
        [BENITO, 'Old Money Summer Outfits'],
        [BENITO, 'San Juan street style'],
        [BENITO, 'Calvin Klein jeans, Air Jordan 1 y remera blanca'],
        [BENITO, 'Benito 😍'], // puede ser él, pero no es seguro
        [BENITO, { alternativo: 'a man in a black jacket standing next to a car and two people' }],
        [BENITO, { alternativo: 'the man is wearing a hat and holding a microphone in front of a statue' }],
        [BENITO, { titulo: 'Street style. Photo by Mario Rossi' }],
        [BENITO, { titulo: 'via @hypebeast' }],
        [BENITO, { tablero: 'Outfits' }],
        [BENITO, { tablero: 'Style inspo ♡' }],
        [BENITO, { tablero: 'fits' }],
        [BENITO, { tablero: 'couples and celebrities for men' }],
        [BENITO, { tablero: "Sofia's style" }], // el tablero es de Sofía; la foto, no se sabe
        [ROSALIA, 'Rosalía Motomami'], // podría ser un apellido
        [ROSALIA, 'moto girl outfit'],
        [KANYE, 'Yeezy season outfit'],
        [DRAKE, { titulo: 'OVO', tablero: 'Rappers' }],
        [OMAR, 'outfits urbanos para hombre'],
        [OMAR, 'omar courts outfit'], // mal escrito: no es el apellido de otro
        [EMILIA, 'vestido color mora'], // un color, no el cantante
      ]),
    )('%s: %s', (_, __, persona, textos) => {
      expect(veredicto(persona, textos)).toBe('sin_nombre');
    });
  });

  describe('nombran a otra persona: afuera', () => {
    it.each(
      pines([
        [BENITO, 'Hailey Bieber street style'],
        [BENITO, 'hailey bieber outfits'],
        [BENITO, 'Travis Scott outfits'],
        [BENITO, "Zendaya's look"],
        [BENITO, 'Marcus Oakford outfits'], // no hace falta que sea famoso
        [BENITO, 'Emma’s best street style looks'],
        [BENITO, 'kevin outfits'],
        [BENITO, '@juanfits en Madrid'],
        [BENITO, '#omarcourtz #fits'],
        [BENITO, { alternativo: 'Jacob Elordi wearing a white shirt' }],
        [BENITO, { descripcion: 'Karol G en los Latin Grammy' }],
        [BENITO, { titulo: 'street style', tablero: 'Hailey Bieber' }],
        [BENITO, { tablero: 'Bad Bunny & Travis Scott' }],
        [BENITO, 'Bad Bunny and Kendall Jenner'],
        [BENITO, 'bad bunny y gabriela en la playa'],
        [BENITO, 'Bad Bunny con Residente'],
        [BENITO, "Bad Bunny's girlfriend street style"],
        [BENITO, 'La novia de Bad Bunny'],
        [BENITO, 'Fulana wearing Bad Bunny merch'],
        [BENITO, { alternativo: 'a man wearing a t - shirt with bad bunny on it' }],
        [BENITO, { titulo: 'Kendall Jenner', tablero: 'Bad Bunny' }],
        [DRAKE, 'Nick Drake street style'],
        [DRAKE, 'Drake Bell outfit'],
        [DRAKE, 'Drake and Rihanna'],
        [SELENA, 'Selena Gomez street style'],
        [MESSI, 'Thiago Messi outfit'],
        [HARRY, 'Harry Potter outfit'],
        [KANYE, 'North West street style'],
        [KANYE, 'Bianca Censori outfits'],
        [ROSALIA, 'Rosalía y Rauw Alejandro'],
        // Comparten el nombre o un alias.
        [EMILIA, 'Emilia Clarke outfits'],
        [EMILIA, 'Emilia Attias'],
        [EMILIA, 'Emilia Clarke premiere look'],
        [EMILIA, 'Emilia Jones'], // tampoco hace falta que sea famosa
        [OMAR, 'Omar Apollo'],
        [OMAR, 'Omar Montes'],
        [NICKI, 'Nicole Kidman'],
        [RAUW, 'Alejandro Sanz'],
        [TRUENO, 'Mateo Retegui'],
        [DUKI, 'Mauro Icardi'],
        [ROSALIA, 'Rosalía de Castro'],
        // Los urbanos, con un nombre que también es una palabra.
        [OMAR, 'Mora outfits'],
        [OMAR, 'Trueno outfits'],
        ...['Álvaro Díaz', 'yandel', 'Lunay', 'Tiago PZK', 'Nathy Peluso', 'Danna Paola look', 'Kenia Os', 'Bryant Myers fit', 'jc reyes', 'Gabito Ballesteros'].map(
          (titulo): [ArtistaDeLooks, string] => [OMAR, titulo],
        ),
      ]),
    )('%s: %s', (_, __, persona, textos) => {
      expect(veredicto(persona, textos)).toBe('no');
    });
  });

  describe('no son una foto del artista, aunque lo nombren', () => {
    it.each(
      pines([
        [OMAR, 'What people wore to the Omar Courtz concert'],
        [OMAR, 'Omar Courtz concert outfit'],
        [OMAR, 'outfit para el concierto de omar courtz'],
        [OMAR, 'Outfit para concierto de Omar Courtz'],
        [BENITO, 'Bad Bunny concert outfit ideas'],
        [BENITO, 'Outfit para ver a Bad Bunny'],
        [BENITO, 'outfit para ir a ver a bad bunny'],
        [OMAR, 'OMAR COURTZ fan edit'],
        [BENITO, 'What to wear to a Bad Bunny show'],
        [BENITO, 'Bad Bunny inspired outfit'],
        [BENITO, 'Outfit inspirado en Bad Bunny'],
        [BENITO, 'outfits al estilo Bad Bunny'],
        [BENITO, 'how to dress like bad bunny'],
        [BENITO, 'Bad Bunny tour outfit ideas'],
        [BENITO, 'Bad Bunny ootd'],
        [BENITO, 'GRWM Bad Bunny'],
        [BENITO, 'get ready with me: Bad Bunny edition'],
        [BENITO, 'my outfit 🐰 #badbunny'],
        [BENITO, 'Bad Bunny cosplay'],
        [BENITO, 'Disfraz de Bad Bunny'],
        [BENITO, 'Dibujo de Bad Bunny'],
        [BENITO, 'Bad Bunny fanart'],
        [BENITO, { titulo: 'Bad Bunny', alternativo: 'a drawing of a man with sunglasses' }],
        [BENITO, 'Bad Bunny AI generated'],
        [BENITO, 'Bad Bunny hecho con IA'],
        [BENITO, '@badbunnyfans'],
        [BENITO, 'Bad Bunny outfits collage'],
        [BENITO, { alternativo: 'a collage of photos of a man in different outfits' }],
        [BENITO, 'Bad Bunny jacket $120'],
        [BENITO, { titulo: 'Bad Bunny look', descripcion: 'Campera 45 €, jean 30 €' }],
        [BENITO, 'Shop the look: Bad Bunny'],
        [BENITO, 'camiseta de bad bunny'],
        [BENITO, { descripcion: 'outfit of the day' }],
        [BENITO, { tablero: 'OOTD' }], // no lo nombra nadie, y el tablero es de fotos propias
        [BENITO, { tablero: 'Bad Bunny concert' }],
      ]),
    )('%s: %s', (_, __, persona, textos) => {
      expect(veredicto(persona, textos)).toBe('no');
    });
  });

  it('con un nombre que es una palabra común, solo entran los que nombran a la persona', () => {
    // "Pink outfits" trae ropa rosa.
    for (const textos of ['Pink outfit', 'cute pink outfits', '', { alternativo: 'a woman in a pink dress' }]) expect(veredicto(PINK, textos)).toBe('no');
    expect(veredicto(PINK, 'Singer Pink in a denim jacket')).toBe('lo_nombra');
    // "Ye" se busca como "Kanye West": ahí Pinterest no se confunde.
    expect(veredicto({ nombre: 'Ye', alias: ['Yeezy', 'Kanye West'], instagram: 'ye' }, '')).toBe('sin_nombre');
  });

  it('ideas, inspo y aesthetic, sin su nombre, son ropa de cualquiera; en un tablero no dicen nada', () => {
    for (const texto of ['Outfit ideas ✨', 'Outfit ideas for men', 'men outfit inspo', 'moto girl aesthetic', 'Inspiración de looks']) {
      expect(veredicto(BENITO, texto)).toBe('no');
      expect(veredicto(BENITO, { descripcion: texto })).toBe('no');
      expect(veredicto(BENITO, { alternativo: texto })).toBe('no');
    }
    expect(veredicto(BENITO, { tablero: 'Style inspo' })).toBe('sin_nombre');
  });

  describe('ropa para el otro género', () => {
    const [hombre, mujer] = [{ ...BENITO, genero: 'male' as const }, { ...KAROL, genero: 'female' as const }];

    it.each(['Bad Bunny outfits mujer', 'bad bunny outfits for women', 'bad bunny outfit for girls', 'bad bunny festival outfit women', 'Outfits para mujer'])('de un hombre, no: %s', (titulo) => {
      expect(veredicto(hombre, titulo)).toBe('no');
    });

    it('de una mujer, tampoco la de hombre; vale también en la descripción', () => {
      for (const titulo of ['Karol G outfits for men', 'Karol G outfit hombre', 'Outfits hombre']) expect(veredicto(mujer, titulo)).toBe('no');
      expect(veredicto(hombre, { titulo: 'Bad Bunny', descripcion: 'cute outfits for women' })).toBe('no');
    });

    it('una mujer en la foto no es ropa de mujer, y sin saber el género no se descarta a nadie', () => {
      for (const titulo of ['Bad Bunny with a woman in red', 'Bad Bunny outfits for men and women', 'Bad Bunny Outfits Men']) expect(veredicto(hombre, titulo)).toBe('lo_nombra');
      expect(veredicto(BENITO, 'Bad Bunny outfits mujer')).toBe('lo_nombra');
      expect(veredicto({ ...BENITO, genero: 'unisex' }, 'Outfits para mujer')).toBe('sin_nombre');
    });

    it('si algo lo nombra, lo que diga una máquina o el tablero no cuenta', () => {
      expect(veredicto(hombre, { titulo: 'Bad Bunny', alternativo: 'outfits for women', tablero: 'outfits mujer' })).toBe('lo_nombra');
      expect(veredicto(mujer, { titulo: 'Karol G', alternativo: 'a young man with tattoos' })).toBe('lo_nombra');
      expect(veredicto(mujer, { tablero: 'Karol G', alternativo: 'a young man with tattoos' })).toBe('lo_nombra');
    });

    it('si nadie lo nombra y se ve solo a alguien del otro género, no', () => {
      expect(veredicto(hombre, { alternativo: 'a woman in a red dress' })).toBe('no');
      expect(veredicto(mujer, { alternativo: 'a young man with tattoos' })).toBe('no');
      expect(veredicto(hombre, { alternativo: 'a man and a woman walking down the street' })).toBe('sin_nombre');
      expect(veredicto(hombre, { titulo: 'Mens fashion', alternativo: 'a woman in a black coat' })).toBe('sin_nombre');
      expect(veredicto(hombre, { alternativo: 'a person wearing a red jacket' })).toBe('sin_nombre');
      expect(veredicto(BENITO, { alternativo: 'a woman in a red dress' })).toBe('sin_nombre'); // no se sabe su género
    });
  });

  it('un texto larguísimo no hace lenta la lectura', () => {
    const inicio = Date.now();
    for (const texto of [`via${' '.repeat(200_000)}x`, 'photo by '.repeat(50_000), '@'.repeat(200_000), 'Bad '.repeat(50_000)]) {
      veredicto(BENITO, { titulo: texto, descripcion: texto, alternativo: texto, tablero: texto });
    }
    expect(Date.now() - inicio).toBeLessThan(1_000);
  });

  it('una foto de chicos no entra por no tener nombre', () => {
    for (const titulo of ['Toddler boy outfits', 'ropa para niños', 'kids streetwear']) expect(veredicto(BENITO, titulo)).toBe('no');
  });

  it('saca el nombre de quien lo subió', () => {
    expect(sinQuienLoSubio('Pin by Marcus Lee on Bad Bunny')).toBe('Bad Bunny');
    expect(sinQuienLoSubio('Pin de Ana López en Outfits')).toBe('Outfits');
    expect(sinQuienLoSubio('Jean ancho. This Pin was discovered by Ana López. Discover (and save!) your own Pins on Pinterest')).toBe('Jean ancho.');
    expect(sinQuienLoSubio('Bad Bunny en París')).toBe('Bad Bunny en París');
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
