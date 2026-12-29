import { LOOKS_A_LA_VISTA, MAX_LARGO_URL_LOOK } from '../../domain/entities/Referente';
import type { FotoEncontrada } from './buscadorDeFotos';
import { busquedasDeLooks, prepararCandidatas, type OrigenDeFotos } from './candidatasLooks';
import { ALTO_MINIMO_LOOK, MAX_CANDIDATAS_LOOKS, MAX_LOOKS } from './contract';

const PERSONA = { nombre: 'Bad Bunny', alias: ['Benito Antonio Martínez Ocasio'], instagram: 'badbunnypr' };

/** Una foto que pasa todos los filtros, con los cambios de cada prueba. */
const foto = (id: string, cambios: Partial<FotoEncontrada> = {}): FotoEncontrada => ({
  titulo: 'Bad Bunny street style',
  paginaUrl: `https://www.revista.com/nota-${id}`,
  sitio: 'Revista',
  url: `https://cdn.revista.com/${id}.jpg`,
  miniatura: `https://serpapi.com/images/${id}.jpeg`,
  ancho: 800,
  alto: 1200,
  esProducto: false,
  ...cambios,
});
const fotos = (prefijo: string, cantidad: number) => Array.from({ length: cantidad }, (_, index) => foto(`${prefijo}${index}`));
const preparar = (...encontradas: FotoEncontrada[]) => prepararCandidatas(PERSONA, [{ origen: 'web', fotos: encontradas }]);
const deInstagram = (...encontradas: FotoEncontrada[]) => prepararCandidatas(PERSONA, [{ origen: 'instagram', fotos: encontradas }]);
const archivos = (candidatas: { url: string }[]) => candidatas.map(({ url }) => /([^/]+)\.jpg$/.exec(url)![1]);

describe('busquedasDeLooks', () => {
  it('son tres, por prioridad, y la de Instagram va sin pedir verticales', () => {
    expect(busquedasDeLooks(PERSONA)).toEqual([
      { origen: 'web', consulta: { texto: '"Bad Bunny" outfit full body street style', soloVerticales: true } },
      { origen: 'pinterest', consulta: { texto: '"Bad Bunny" outfit site:pinterest.com', soloVerticales: true } },
      { origen: 'instagram', consulta: { texto: 'badbunnypr outfit site:instagram.com', soloVerticales: false } },
    ]);
  });

  it('artista sin Instagram en Wikidata: son dos búsquedas', () => {
    expect(busquedasDeLooks({ ...PERSONA, instagram: null }).map(({ origen }) => origen)).toEqual(['web', 'pinterest']);
    expect(busquedasDeLooks({ ...PERSONA, instagram: 'no es un usuario' })).toHaveLength(2);
  });

  it('las comillas del nombre no rompen la búsqueda', () => {
    const [web] = busquedasDeLooks({ ...PERSONA, nombre: 'Dwayne "The Rock"  Johnson' });
    expect(web.consulta.texto).toBe('"Dwayne The Rock Johnson" outfit full body street style');
  });
});

describe('prepararCandidatas: qué queda afuera', () => {
  it('devuelve los datos de la foto, con el sitio y el título limpios', () => {
    const titulo = `Bad Bunny <b>street style</b>\n${'muy '.repeat(80)}`;
    const [candidata] = preparar(foto('a', { sitio: ' ', titulo }));
    expect(candidata).toMatchObject({ url: 'https://cdn.revista.com/a.jpg', miniatura: 'https://serpapi.com/images/a.jpeg', paginaUrl: 'https://www.revista.com/nota-a', sitio: 'revista.com' });
    expect(candidata.titulo).toMatch(/^Bad Bunny street style muy/);
    expect(candidata.titulo.length).toBeLessThanOrEqual(160);
  });

  it.each<[string, Partial<FotoEncontrada>]>([
    ['no nombra al artista', { titulo: 'Street style outfit' }],
    ['nombra a otra persona', { titulo: 'Bad Bunny and Kendall Jenner' }],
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
    const candidatas = deInstagram(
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
      { origen: 'web' as const, fotos: [foto('a', { url: una })] },
      { origen: 'pinterest' as const, fotos: [foto('b', { url: otra })] },
    ];
    expect(prepararCandidatas(PERSONA, resultados).map(({ url }) => url)).toEqual([una]);
  });

  it('la misma miniatura es la misma foto', () => {
    expect(preparar(foto('a'), foto('b', { miniatura: foto('a').miniatura }))).toHaveLength(1);
  });

  it('dos fotos de Instagram no se confunden: su id va en los parámetros', () => {
    const direccion = (id: string) => ({ url: `https://lookaside.instagram.com/seo/google_widget/crawler/?media_id=${id}` });
    expect(deInstagram(foto('a', direccion('1')), foto('b', direccion('2')), foto('c', direccion('1')))).toHaveLength(2);
  });
});

describe('prepararCandidatas: la mezcla', () => {
  const resultado = (origen: OrigenDeFotos, cantidad: number) => ({ origen, fotos: fotos(origen, cantidad) });
  const porOrigen = (candidatas: { url: string }[]) =>
    (['web', 'pinterest', 'instagram'] as const).map((origen) => candidatas.filter(({ url }) => url.includes(`/${origen}`)).length);

  it('las tres fuentes se mezclan y ninguna tapa a las otras', () => {
    // Llegan en cualquier orden: la prioridad es siempre la misma.
    const candidatas = prepararCandidatas(PERSONA, [resultado('instagram', 40), resultado('web', 40), resultado('pinterest', 40)]);
    expect(candidatas).toHaveLength(MAX_CANDIDATAS_LOOKS);
    expect(porOrigen(candidatas)).toEqual([10, 10, 10]);
    expect(archivos(candidatas).slice(0, LOOKS_A_LA_VISTA)).toEqual(['web0', 'pinterest0', 'instagram0', 'web1', 'pinterest1', 'instagram1']);
  });

  it('si una viene vacía o corta, salen de las demás', () => {
    expect(porOrigen(prepararCandidatas(PERSONA, [resultado('web', 40), resultado('instagram', 40)]))).toEqual([15, 0, 15]);
    expect(porOrigen(prepararCandidatas(PERSONA, [resultado('web', 0), resultado('pinterest', 3), resultado('instagram', 40)]))).toEqual([0, 3, 27]);
    expect(prepararCandidatas(PERSONA, [])).toEqual([]);
  });

  it('las de título dudoso van al final, y solo si faltan seguras', () => {
    const dudosas = fotos('idea', 40).map((una) => ({ ...una, titulo: 'Bad Bunny outfit ideas' }));
    const con = (seguras: number) =>
      archivos(prepararCandidatas(PERSONA, [{ origen: 'web', fotos: [...dudosas, ...fotos('web', seguras)] }]));
    expect(con(2).slice(0, 3)).toEqual(['web0', 'web1', 'idea0']);
    expect(con(2)).toHaveLength(MAX_LOOKS);
    expect(con(MAX_LOOKS + 3).filter((archivo) => archivo.startsWith('idea'))).toEqual([]);
  });

  it('una repetida no le hace perder el turno a su fuente', () => {
    const candidatas = prepararCandidatas(PERSONA, [
      { origen: 'web', fotos: fotos('web', 2) },
      { origen: 'pinterest', fotos: [foto('web0'), foto('pin0')] },
    ]);
    expect(archivos(candidatas)).toEqual(['web0', 'pin0', 'web1']);
  });
});
