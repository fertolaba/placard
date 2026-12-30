import {
  esOcupacionPublica,
  leerDescripcion,
  loQueLaDescribe,
  OCUPACIONES_CONOCIDAS,
  rubroDeOcupacion,
  rubroParaBuscar,
  type LoQueDice,
  type NombresDeOcupacion,
} from './rubros';

describe('ocupación pública', () => {
  it.each([
    ['futbolista', 'association football player'],
    ['', 'basketball player'],
    ['modelo', 'model'],
    ['fotomodelo', 'fashion model'],
    ['disc-jockey', 'disc jockey'],
    ['productor discográfico', 'record producer'],
    ['director de orquesta', 'conductor'],
    ['presentador de televisión', 'television presenter'],
    ['piloto de automovilismo', 'racing automobile driver'],
    ['luchador profesional', 'professional wrestler'],
    ['celebridad de Internet', 'Internet celebrity'],
    ['youtuber', 'YouTuber'],
    ['seiyū', 'seiyū'],
    ['bailarín', ''],
  ])('sí: %s / %s', (es, en) => expect(esOcupacionPublica({ es, en })).toBe(true));

  it.each([
    ['político', 'politician'],
    ['oficial militar', 'military officer'],
    ['modelador', 'model maker'],
    ['productor agropecuario', 'agricultural producer'],
    ['conductor de tren', 'train driver'],
    ['conductor de camión', 'truck driver'],
    ['luchador por la libertad', 'freedom fighter'],
    ['actor pornográfico', 'pornographic film actor'],
    ['jugador', 'gambler'],
    ['asesino en serie', 'serial killer'],
    ['', ''],
  ])('no: %s / %s', (es, en) => expect(esOcupacionPublica({ es, en })).toBe(false));
});

describe('las ocupaciones incluidas en el código', () => {
  it.each(Object.entries(OCUPACIONES_CONOCIDAS))('%s es pública y de un rubro: %j', (id, nombres) => {
    expect(id).toMatch(/^Q[1-9]\d+$/);
    expect(esOcupacionPublica(nombres)).toBe(true);
    expect(['musica', 'modelo', 'actor']).toContain(rubroDeOcupacion(nombres));
  });
});

describe('rubro de una ocupación', () => {
  it.each<[string, string, ReturnType<typeof rubroDeOcupacion>]>([
    ['guitarrista', 'guitar player', 'musica'],
    ['', 'trumpet player', 'musica'],
    ['ídolo japonés', 'Japanese idol', 'musica'],
    ['', 'gravure idol', 'modelo'],
    ['fotomodelo', 'fashion model', 'modelo'],
    ['actor de voz', 'voice actor', 'actor'],
    ['futbolista', 'association football player', 'deporte'],
    ['jugador de ajedrez', 'chess player', 'deporte'],
    ['director de orquesta', 'conductor', 'otro'],
    ['director de videos musicales', 'music video director', 'otro'],
    ['presentador de televisión', 'television presenter', 'otro'],
    ['', 'YouTuber', 'otro'],
    ['bailarín', 'dancer', null],
    ['', 'bandoneon player', 'musica'],
    ['diseñador de moda', 'fashion designer', null],
    ['actor pornográfico', 'pornographic film actor', null],
    ['modelador', 'model maker', null],
    ['político', 'politician', null],
  ])('%s / %s → %s', (es, en, rubro) => expect(rubroDeOcupacion({ es, en })).toBe(rubro));
});

describe('leer una descripción', () => {
  const casos: Record<string, [LoQueDice | null, string[]]> = {
    'música': [
      'musica',
      [
        'cantante puertorriqueño',
        'cantante, música y actriz argentina',
        'música mexicana',
        'saxofonista cubano',
        'cantautora y presidenta de una fundación',
        'productora musical y DJ',
        'bajista de la banda Metallica',
        'cantante de ópera italiana',
        'cantante y exfutbolista español',
        'Puerto Rican singer (born 1993)',
        'Puerto Rican rapper, singer, and record producer (born 1994)',
        'American guitar player',
        'opera singer',
        'Disco singer',
        'English club DJ',
        'Banda singer from Mexico',
        'South Korean idol',
        'disk jockey neerlandés',
        'Argentine bandoneon player',
        'cantante, actriz y conductora argentina',
        'bailarina y cantante argentina',
      ],
    ],
    'modelaje': ['modelo', ['modelo argentina', 'modelo e influencer argentina, esposa de Lionel Messi', 'exmodelo y empresaria', 'modelo y conductora de televisión argentina', 'American fashion model', 'British supermodel and actress']],
    'actuación': [
      'actor',
      [
        'actor de cine español-canadiense',
        'actriz de cine, teatro y series',
        'actor de cine musical',
        'actor y luchador profesional estadounidense',
        'actor y exluchador profesional',
        'político y actor austriaco',
        'escritora y actriz británica',
        'actor, director y guionista estadounidense',
        'actriz y presentadora de televisión argentina',
        'American actor and film director (born 1930)',
        'American comedian and actor',
        'American film actress',
        'American film, stage and television actor (born 1970)',
        'American actor and former professional wrestler',
        'Mexican actress (born 1994)',
        'Anime voice actor',
        'Musical theatre actress',
      ],
    ],
    'deporte': [
      'deporte',
      [
        'futbolista argentino',
        'Futbolista alemán-dominicano',
        'futbolista y actor británico',
        'exfutbolista y actor',
        'exentrenador de fútbol',
        'baloncestista y rapero estadounidense',
        'jugadora de vóley',
        'Argentine association football player (born 1987)',
        'American soccer player (born 1995)',
        'American professional wrestler and actor',
        'Mexican gridiron football player (born 1961)',
      ],
    ],
    'otro oficio': [
      'otro',
      [
        'político argentino',
        'presidenta del Ecuador en 1997',
        'expresidente de Brasil',
        'militar argentino (1909-1973)',
        'poetisa y novelista española',
        'filóloga y bibliotecaria española',
        'mafioso italiano',
        'historiador argentino',
        'presentadora de televisión argentina',
        'conductor argentino',
        'youtuber española',
        'director de cine estadounidense',
        'director de cine, guionista, productor y actor estadounidense',
        'directora de cine y actriz',
        'conductor, actor y productor argentino',
        'presentadora de televisión, modelo y actriz',
        'influencer, modelo y empresaria argentina',
        'youtuber y cantante chileno',
        'American film director, screenwriter, producer and actor',
        'American television host and actor',
        'American conductor and pianist',
        'comediante mexicano',
        'diseñador de moda italiano',
        'rey de España',
        'Mexican politician (born 1960)',
        'President of the United States from 2009 to 2017',
        'King of Spain (2014–present)',
        'American YouTuber and streamer',
        'American film director',
        'actriz pornográfica estadounidense',
        'American pornographic film actress and singer',
      ],
    ],
    'una cosa': [
      'cosa',
      [
        'sencillo de Bizarrap y Rauw Alejandro de 2023',
        'segundo álbum de estudio de la cantante Rosalía',
        '3.er álbum de Rosalía',
        'gira de Rauw Alejandro',
        'comuna italiana',
        'serie de televisión estadounidense de 2020',
        'película de 1975 dirigida por Jim Sharman',
        'episodio de Glee',
        'página de desambiguación de Wikimedia',
        'Página de desambiguación de Wikimedia',
        'grupo musical de Corea del Sur',
        'club de fútbol de Buenos Aires',
        'modelo de automóvil',
        'cantante ficticia',
        'personaje de una serie, interpretado por el actor Pedro Pascal',
        '2023 single by Bizarrap and Rauw Alejandro',
        '2021 concert tour by Rauw Alejandro',
        '2013 studio album by Zendaya',
        '2018 film by Karey Kirkpatrick',
        '1994 film directed by Quentin Tarantino',
        '2015 musical by Lin-Manuel Miranda',
        'City in Kingman County, Kansas',
        'Italian comune',
        'British rock band',
        'Japanese idol group',
        'American television series',
        'Cataloging of published recordings by Rauw Alejandro',
        'Topics referred to by the same term',
        'Fictional singer in Hannah Montana',
      ],
    ],
    'no alcanza para saberlo': [
      null,
      [
        '',
        '  ',
        'empresaria española',
        'mujer de negocios',
        'celebridad estadounidense',
        'personalidad de internet',
        'personalidad de televisión',
        'artista argentino',
        'activista de Santa Cruz',
        'hermano de Lana del Rey',
        'hija del actor Will Smith',
        'esposa del presidente Sarmiento',
        'momia italiana',
        'artista modelador',
        'Puerto Rican socialite',
        'American media personality (born 1980)',
        'Daughter of the singer Beyoncé',
        'American beauty queen',
        'American model maker',
      ],
    ],
  };

  for (const [que, [dice, descripciones]] of Object.entries(casos)) {
    it.each(descripciones)(`${que}: "%s"`, (descripcion) => expect(leerDescripcion(descripcion)).toBe(dice));
  }

  it('vale la primera que alcanza para decidir, y de una persona no se cree que sea una cosa', () => {
    expect(loQueLaDescribe('cantante española', 'Spanish footballer')).toBe('musica');
    expect(loQueLaDescribe('empresaria española', 'Spanish actress')).toBe('actor');
    expect(loQueLaDescribe('voz de una banda', '')).toBeNull();
    expect(loQueLaDescribe('grupo unipersonal', 'Chilean singer')).toBe('musica');
  });
});

describe('rubro para buscar', () => {
  const CANTANTE = OCUPACIONES_CONOCIDAS.Q177220;
  const ACTOR = OCUPACIONES_CONOCIDAS.Q33999;
  const MODELO = OCUPACIONES_CONOCIDAS.Q4610556;
  const FUTBOLISTA: NombresDeOcupacion = { es: 'futbolista', en: 'association football player' };
  const POLITICO: NombresDeOcupacion = { es: 'político', en: 'politician' };
  const YOUTUBER: NombresDeOcupacion = { es: 'youtuber', en: 'YouTuber' };

  it('decide su descripción principal, no el orden de sus ocupaciones', () => {
    expect(rubroParaBuscar([FUTBOLISTA, ACTOR], 'actor británico', '')).toBe('actor');
    expect(rubroParaBuscar([ACTOR, FUTBOLISTA], 'futbolista británico', 'British actor')).toBeNull();
    expect(rubroParaBuscar([MODELO, FUTBOLISTA], '', 'English footballer')).toBeNull();
    expect(rubroParaBuscar([MODELO, CANTANTE], 'cantante colombiana', '')).toBe('musica');
    expect(rubroParaBuscar([CANTANTE, POLITICO], 'presidente de Haití', '')).toBeNull();
    expect(rubroParaBuscar([YOUTUBER, ACTOR], 'youtuber argentino', '')).toBeNull();
  });

  it('si las descripciones no alcanzan, decide la primera ocupación que alcance para saberlo', () => {
    expect(rubroParaBuscar([POLITICO, MODELO, ACTOR, YOUTUBER], 'celebridad', '')).toBe('modelo');
    expect(rubroParaBuscar([POLITICO, YOUTUBER, MODELO], 'celebridad', '')).toBeNull();
    expect(rubroParaBuscar([FUTBOLISTA, ACTOR], '', '')).toBeNull();
    expect(rubroParaBuscar([ACTOR, FUTBOLISTA], '', '')).toBe('actor');
  });

  it('sin ninguna ocupación de los tres rubros no aparece, diga lo que diga la descripción', () => {
    expect(rubroParaBuscar([FUTBOLISTA], 'cantante', '')).toBeNull();
    expect(rubroParaBuscar([], 'cantante', '')).toBeNull();
  });
});
