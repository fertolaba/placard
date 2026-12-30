import { MAX_LARGO_URL_LOOK } from '../../domain/entities/Referente';
import type { FotoEncontrada } from './buscadorDeFotos';
import type { OrigenDeFotos } from './busquedasDeLooks';
import { MAX_CANDIDATAS_GUARDADAS, prepararCandidatas, primeroLosLooks, textosDePin, unirCandidatas } from './candidatasLooks';
import { ALTO_MINIMO_LOOK, MAX_CANDIDATAS_LOOKS, MAX_LOOKS } from './contract';
import { MAX_LARGO_TITULO_PROMPT } from './promptLooks';

const PERSONA = { nombre: 'Bad Bunny', alias: ['Benito Antonio Martínez Ocasio'], instagram: 'badbunnypr' };

/** Una foto de Google que pasa todos los filtros, con los cambios de cada prueba. */
const foto = (id: string, cambios: Partial<FotoEncontrada> = {}): FotoEncontrada => ({
  titulo: 'Bad Bunny street style',
  descripcion: '',
  alternativo: '',
  tablero: '',
  paginaUrl: `https://www.revista.com/nota-${id}`,
  sitio: 'Revista',
  url: `https://cdn.revista.com/${id}.jpg`,
  miniatura: `https://serpapi.com/images/${id}.jpeg`,
  ancho: 800,
  alto: 1200,
  esProducto: false,
  esVideo: false,
  ...cambios,
});
/** Un pin como llega de Pinterest. */
const pin = (id: string, cambios: Partial<FotoEncontrada> = {}): FotoEncontrada =>
  foto(id, {
    paginaUrl: `https://www.pinterest.com/pin/${id}/`,
    sitio: 'Pinterest',
    url: `https://i.pinimg.com/originals/ab/cd/ef/${id}.jpg`,
    miniatura: `https://i.pinimg.com/236x/ab/cd/ef/${id}.jpg`,
    ...cambios,
  });
const SIN_TEXTOS = { titulo: '' };
const varios = (hacer: typeof foto, prefijo: string, cantidad: number, cambios: Partial<FotoEncontrada> = {}) =>
  Array.from({ length: cantidad }, (_, index) => hacer(`${prefijo}${index}`, cambios));
const fotos = (prefijo: string, cantidad: number) => varios(foto, prefijo, cantidad);
const preparar = (...encontradas: FotoEncontrada[]) => prepararCandidatas(PERSONA, [{ origen: 'google', fotos: encontradas }]);
const prepararPines = (...encontradas: FotoEncontrada[]) => prepararCandidatas(PERSONA, [{ origen: 'pinterest', fotos: encontradas }]);
const archivos = (candidatas: { url: string }[]) => candidatas.map(({ url }) => /([^/]+)\.jpg$/.exec(url)![1]);

describe('prepararCandidatas: los pines', () => {
  it('un pin sin título entra, marcado; uno que nombra al artista en cualquiera de sus textos no lleva la marca', () => {
    const [porTablero, porAlternativo, sinTextos] = prepararPines(
      pin('a', SIN_TEXTOS),
      pin('b', { titulo: '', tablero: 'Bad Bunny' }),
      pin('c', { titulo: '', alternativo: 'bad bunny wearing a hat and boots' }),
    );
    expect(sinTextos).toEqual({
      url: 'https://i.pinimg.com/originals/ab/cd/ef/a.jpg',
      miniatura: 'https://i.pinimg.com/236x/ab/cd/ef/a.jpg',
      paginaUrl: 'https://www.pinterest.com/pin/a/',
      sitio: 'Pinterest',
      titulo: '',
      sinNombre: true,
    });
    for (const [candidata, archivo] of [[porTablero, 'b'], [porAlternativo, 'c']] as const) {
      expect(archivos([candidata])).toEqual([archivo]);
      expect(candidata).not.toHaveProperty('sinNombre');
    }
  });

  it.each<[string, Partial<FotoEncontrada>]>([
    ['nombra a otra persona', { titulo: 'Hailey Bieber street style' }],
    ['lo que usó la gente para ir a verlo', { titulo: 'What people wore to the Bad Bunny concert' }],
    ['es un collage', { alternativo: 'a collage of a man in different outfits' }],
    ['tiene precio', { esProducto: true }],
    ['tiene un precio escrito', { descripcion: 'Remera $25, jean $60' }],
    ['es un video', { esVideo: true }],
    ['es baja', { alto: ALTO_MINIMO_LOOK - 1 }],
    ['es un gif', { url: 'https://i.pinimg.com/originals/ab/cd/ef/a.gif' }],
    ['no tiene página', { paginaUrl: '' }],
    ['no tiene miniatura', { miniatura: '' }],
    ['la imagen no es https', { url: 'http://i.pinimg.com/originals/ab/cd/ef/a.jpg' }],
  ])('%s: afuera', (_, cambios) => {
    expect(archivos(prepararPines(pin('mala', cambios), pin('buena')))).toEqual(['buena']);
  });

  it('entra aunque no se sepa el alto, o aunque su página sea la de una tienda', () => {
    expect(prepararPines(pin('a', { alto: 0, ancho: 0 }), pin('b', { paginaUrl: 'https://www.etsy.com/listing/1' }))).toHaveLength(2);
  });

  it('usa el género de la persona, si se sabe', () => {
    const paraMujer = pin('a', { titulo: 'Bad Bunny outfits mujer' });
    expect(prepararPines(paraMujer)).toHaveLength(1);
    expect(prepararCandidatas({ ...PERSONA, genero: 'male' }, [{ origen: 'pinterest', fotos: [paraMujer] }])).toEqual([]);
  });

  it('si Pinterest corrigió la consulta, de esa búsqueda solo sirven los que lo nombran', () => {
    const encontrados = (prefijo: string) => [pin(`${prefijo}-sin`, SIN_TEXTOS), pin(`${prefijo}-con`)];
    const candidatas = prepararCandidatas(PERSONA, [
      { origen: 'pinterest', fotos: encontrados('corregida'), corregida: true },
      { origen: 'pinterest_2', fotos: encontrados('bien'), corregida: false },
    ]);
    expect(archivos(candidatas)).toEqual(['corregida-con', 'bien-con', 'bien-sin']);
  });
});

describe('textosDePin', () => {
  const textos = (cambios: Partial<FotoEncontrada>) => textosDePin(pin('a', { titulo: '', ...cambios }));

  it('van todos en un renglón, limpios, y se sabe cuál es el tablero', () => {
    expect(textos({ titulo: 'Bad Bunny <b>en París</b>', descripcion: 'Look negro\ncon botas', alternativo: 'a man in a black jacket', tablero: 'Street style' })).toBe(
      'Bad Bunny en París · Look negro con botas · a man in a black jacket · Tablero: Street style',
    );
    expect(textos({ tablero: 'fits' })).toBe('Tablero: fits');
    expect(textos({})).toBe('');
  });

  it('no repite un texto que ya está en otro', () => {
    expect(textos({ titulo: 'Bad Bunny', descripcion: 'BAD BUNNY en París', alternativo: 'Bad Bunny en París', tablero: 'Bad Bunny' })).toBe('BAD BUNNY en París');
  });

  it('un título larguísimo no se come a los demás, y todo junto entra en el pedido a la IA', () => {
    const juntos = textos({ titulo: 'muy '.repeat(100), descripcion: 'largo '.repeat(100), alternativo: 'a man in a black jacket and boots', tablero: 'Bad Bunny' });
    expect(juntos.length).toBeLessThanOrEqual(MAX_LARGO_TITULO_PROMPT);
    expect(juntos.length).toBeGreaterThan(MAX_LARGO_TITULO_PROMPT - 20); // y no desperdicia lugar
    expect(juntos).toMatch(/^muy .*… · largo .*… · a man in a black jacket and boots · Tablero: Bad Bunny$/);
  });

  it('un texto larguísimo no la hace lenta', () => {
    const largo = `via${' '.repeat(200_000)}x`;
    const inicio = Date.now();
    expect(textos({ titulo: largo, descripcion: 'Pin by '.repeat(50_000), alternativo: largo }).length).toBeLessThanOrEqual(MAX_LARGO_TITULO_PROMPT);
    expect(prepararPines(pin('a', { descripcion: largo }))).toHaveLength(1);
    expect(Date.now() - inicio).toBeLessThan(500);
  });

  it('no guarda el nombre de quien lo subió', () => {
    expect(textos({ titulo: 'Pin by Ana López on Bad Bunny', descripcion: 'This Pin was discovered by Ana López. Discover (and save!) your own Pins on Pinterest' })).toBe('Bad Bunny');
  });
});

describe('prepararCandidatas: qué queda afuera de Google', () => {
  it('devuelve los datos de la foto, con el sitio y el título limpios', () => {
    const titulo = `Bad Bunny <b>street style</b>\n${'muy '.repeat(90)}`;
    const [candidata] = preparar(foto('a', { sitio: ' ', titulo }));
    expect(candidata).toMatchObject({ url: 'https://cdn.revista.com/a.jpg', miniatura: 'https://serpapi.com/images/a.jpeg', paginaUrl: 'https://www.revista.com/nota-a', sitio: 'revista.com' });
    expect(candidata.titulo).toMatch(/^Bad Bunny street style muy/);
    expect(candidata.titulo.length).toBeLessThanOrEqual(MAX_LARGO_TITULO_PROMPT);
  });

  it.each<[string, Partial<FotoEncontrada>]>([
    ['no nombra al artista', { titulo: 'Street style outfit' }],
    ['nombra a otra persona', { titulo: 'Bad Bunny and Kendall Jenner' }],
    ['lo nombra solo en otro texto', { titulo: 'Street style', descripcion: 'Bad Bunny' }],
    ['la imagen no es https', { url: 'http://cdn.revista.com/a.jpg' }],
    ['la miniatura no es https', { miniatura: 'data:image/jpeg;base64,AAAA' }],
    ['la página no es https', { paginaUrl: 'http://revista.com/nota' }],
    ['la dirección no se entiende', { url: 'a.jpg' }],
    ['la dirección es larguísima', { url: `https://cdn.revista.com/${'a'.repeat(MAX_LARGO_URL_LOOK)}.jpg` }],
    ['es baja', { alto: ALTO_MINIMO_LOOK - 1 }],
    ['no se sabe el alto', { alto: 0 }],
    ['es un gif', { url: 'https://cdn.revista.com/a.gif?x=1' }],
    ['es un svg', { url: 'https://cdn.revista.com/a.svg' }],
    ['es un producto', { esProducto: true }],
    ['es de una tienda', { paginaUrl: 'https://www.etsy.com/listing/1' }],
    ['es de otra tienda', { paginaUrl: 'https://thecelebrityjackets.com/bad-bunny' }],
    ['es la página de un producto', { paginaUrl: 'https://marca.com/products/bad-bunny' }],
  ])('%s', (_, cambios) => {
    expect(preparar(foto('a', cambios), foto('b'))).toHaveLength(1);
  });

  it('una foto justo del alto mínimo pasa', () => {
    expect(preparar(foto('a', { alto: ALTO_MINIMO_LOOK }))).toHaveLength(1);
  });

  it('cuentas de fans afuera; el usuario oficial y una revista, adentro', () => {
    const publicada = (id: string, cuenta: string, titulo: string) => foto(id, { paginaUrl: `https://www.instagram.com/${cuenta}/p/${id}/`, titulo });
    const candidatas = preparar(
      publicada('fans1', 'badbunnyfits', 'Bad Bunny in Paris'),
      publicada('oficial', 'badbunnypr', 'Benito (@badbunnypr) • Instagram photo'),
      foto('fans2', { paginaUrl: 'https://www.instagram.com/p/fans2/', titulo: 'Bad Bunny updates (@bbupdates)' }),
      publicada('revista', 'voguemagazine', 'Bad Bunny in Paris'),
      foto('sincuenta', { paginaUrl: 'https://www.instagram.com/p/sincuenta/', titulo: 'badbunnypr | Paris' }),
    );
    expect(archivos(candidatas)).toEqual(['oficial', 'revista', 'sincuenta']);
  });
});

describe('prepararCandidatas: sin repetidas', () => {
  it.each([
    ['otro tamaño de Pinterest', 'https://i.pinimg.com/736x/ab/cd/ef/abcdef123.jpg', 'https://i.pinimg.com/originals/ab/cd/ef/abcdef123.png'],
    ['otros parámetros', 'https://cdn.sitio.com/foto.jpg?w=600&q=80', 'https://cdn.sitio.com/foto.jpg'],
    ['otro tamaño en el camino', 'https://assets.vogue.com/photos/1/master/w_1600%2Cc_limit/look.jpg', 'https://assets.vogue.com/photos/1/3:4/w_748,c_limit/look.jpg'],
    ['otro tamaño en el nombre', 'https://blog.com/uploads/look-683x1024.jpg', 'https://blog.com/uploads/look-scaled.jpg'],
  ])('%s es la misma foto, aunque venga de otra búsqueda', (_, una, otra) => {
    const resultados = [
      { origen: 'pinterest' as const, fotos: [pin('a', { url: una })] },
      { origen: 'google' as const, fotos: [foto('b', { url: otra })] },
    ];
    expect(prepararCandidatas(PERSONA, resultados).map(({ url }) => url)).toEqual([una]);
  });

  it('la misma miniatura es la misma foto', () => {
    expect(preparar(foto('a'), foto('b', { miniatura: foto('a').miniatura }))).toHaveLength(1);
  });

  it('las que ya estaban no vuelven, tampoco en otro tamaño o con la misma miniatura; pasan los mismos filtros', () => {
    const yaEstan = preparar(foto('a'), foto('b', { url: 'https://i.pinimg.com/736x/ab/cd/ef/abcdef123.jpg' }));
    const encontradas = [
      foto('a'),
      foto('c', { url: 'https://i.pinimg.com/originals/ab/cd/ef/abcdef123.jpg' }),
      foto('d', { miniatura: foto('b').miniatura }),
      foto('e', { alto: ALTO_MINIMO_LOOK - 1 }),
      ...fotos('nueva', 50),
    ];
    const nuevas = prepararCandidatas(PERSONA, [{ origen: 'google', fotos: encontradas }], yaEstan);
    expect(archivos(nuevas)).toEqual(archivos(fotos('nueva', MAX_CANDIDATAS_LOOKS)));
  });

  it('dos fotos de Instagram no se confunden: su id va en los parámetros', () => {
    const direccion = (id: string) => ({ url: `https://lookaside.instagram.com/seo/google_widget/crawler/?media_id=${id}` });
    expect(preparar(foto('a', direccion('1')), foto('b', direccion('2')), foto('c', direccion('1')))).toHaveLength(2);
  });
});

describe('prepararCandidatas: el orden', () => {
  const resultado = (origen: OrigenDeFotos, encontradas: FotoEncontrada[]) => ({ origen, fotos: encontradas });

  it('primero los pines que lo nombran, después las de Google y al final los que no nombran a nadie', () => {
    // Llegan en cualquier orden: el de los grupos es siempre el mismo, y adentro manda el del buscador.
    const candidatas = prepararCandidatas(PERSONA, [
      resultado('google', [foto('google0'), foto('google1')]),
      resultado('pinterest_2', [pin('segunda-sin', SIN_TEXTOS), pin('segunda')]),
      resultado('pinterest', [pin('primera-sin', { titulo: 'Baggy jeans outfit' }), pin('primera', { titulo: 'Bad Bunny outfit ideas' })]),
    ]);
    expect(archivos(candidatas)).toEqual(['primera', 'segunda', 'google0', 'google1', 'primera-sin', 'segunda-sin']);
  });

  it(`son ${MAX_CANDIDATAS_LOOKS} como mucho, y las que no lo nombran son las primeras que sobran`, () => {
    const candidatas = prepararCandidatas(PERSONA, [resultado('pinterest', [...varios(pin, 'sin', 25, SIN_TEXTOS), ...varios(pin, 'con', 5)]), resultado('pinterest_2', varios(pin, 'otra', 20))]);
    expect(candidatas).toHaveLength(MAX_CANDIDATAS_LOOKS);
    expect(archivos(candidatas).slice(0, 25).filter((archivo) => archivo.startsWith('sin'))).toEqual([]);
    expect(candidatas.filter(({ sinNombre }) => sinNombre)).toHaveLength(MAX_CANDIDATAS_LOOKS - 25);
  });

  it('si la misma foto está dos veces, vale la que lo nombra', () => {
    const [una, ...mas] = prepararCandidatas(PERSONA, [resultado('pinterest', [pin('a', SIN_TEXTOS)]), resultado('pinterest_2', [pin('a')])]);
    expect(una).not.toHaveProperty('sinNombre');
    expect(mas).toEqual([]);
    expect(prepararCandidatas(PERSONA, [])).toEqual([]);
  });

  it('las de Google con título dudoso van detrás de las seguras, y solo si faltan', () => {
    const dudosas = varios(foto, 'idea', 40, { titulo: 'Bad Bunny outfit ideas' });
    const con = (seguras: number) => archivos(preparar(...dudosas, ...fotos('web', seguras)));
    expect(con(2).slice(0, 3)).toEqual(['web0', 'web1', 'idea0']);
    expect(con(2)).toHaveLength(MAX_LOOKS);
    expect(con(MAX_LOOKS + 3).filter((archivo) => archivo.startsWith('idea'))).toEqual([]);
  });
});

describe('sumar las de una búsqueda que había fallado', () => {
  const candidatas = (prefijo: string, cantidad: number) => preparar(...fotos(prefijo, cantidad));
  const pines = (prefijo: string, cantidad: number, cambios?: Partial<FotoEncontrada>) => prepararPines(...varios(pin, prefijo, cantidad, cambios));

  it('van de a una con las que ya estaban: la IA ve de las dos', () => {
    expect(archivos(unirCandidatas(candidatas('vieja', 3), candidatas('nueva', 2)))).toEqual(['vieja0', 'nueva0', 'vieja1', 'nueva1', 'vieja2']);
    const [viejas, nuevas] = [candidatas('vieja', 30), candidatas('nueva', 30)];
    const queVe = archivos(unirCandidatas(viejas, nuevas)).slice(0, MAX_CANDIDATAS_LOOKS);
    expect(queVe.filter((archivo) => archivo.startsWith('nueva'))).toHaveLength(20);
    expect(unirCandidatas([], nuevas)).toEqual(nuevas);
    expect(unirCandidatas(viejas, [])).toEqual(viejas);
  });

  it('se respetan los grupos: las que lo nombran, viejas o nuevas, antes que las que no', () => {
    const viejas = [...pines('vieja', 1), ...pines('vieja-sin', 2, SIN_TEXTOS)];
    const nuevas = [...pines('nueva', 2), ...candidatas('google', 1), ...pines('nueva-sin', 1, SIN_TEXTOS)];
    const unidas = unirCandidatas(viejas, nuevas);
    expect(archivos(unidas)).toEqual(['vieja0', 'nueva0', 'nueva1', 'google0', 'vieja-sin0', 'nueva-sin0', 'vieja-sin1']);
    // Los looks que ya se ven van primero aunque nadie los nombre; las demás siguen igual.
    expect(archivos(primeroLosLooks([viejas[2]], unidas))).toEqual(['vieja-sin1', 'vieja0', 'nueva0', 'nueva1', 'google0', 'vieja-sin0', 'nueva-sin0']);
  });

  it('si no entran todas en la tabla, las que ya estaban quedan', () => {
    const viejas = Array.from({ length: 3 }, (_, i) => candidatas(`vieja${i}-`, 30)).flat();
    const unidas = unirCandidatas(viejas, candidatas('nueva', 30));
    expect(unidas).toHaveLength(MAX_CANDIDATAS_GUARDADAS);
    for (const vieja of viejas) expect(unidas).toContain(vieja);
    expect(unirCandidatas(viejas.concat(candidatas('otra', 20)), candidatas('nueva', 5))).toHaveLength(110); // nunca se pierde ninguna
  });

  it('las que ya eligió la IA van primero, en su orden y aunque vengan en otro tamaño', () => {
    const [a, b, c] = candidatas('foto', 3);
    expect(archivos(primeroLosLooks([{ ...c, url: `${c.url}?w=600` }, a], [a, b, c]))).toEqual(['foto2', 'foto0', 'foto1']);
    expect(primeroLosLooks([], [a, b, c])).toEqual([a, b, c]);
  });
});
