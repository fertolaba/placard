import type { FotoCandidata } from '../../domain/entities/VersionReferente';
import {
  cargaronLasElegidas,
  cargo,
  cayo,
  direccionesElegidas,
  empezar,
  estaLlena,
  nuevas,
  porCargar,
  puestas,
  SIN_FOTOS,
  sumar,
  tardo,
  tocar,
  type SeleccionDeFotos,
} from './seleccionDeFotos';

const foto = (id: string): FotoCandidata => ({ id, url: `url-${id}`, miniatura: `mini-${id}`, paginaUrl: `pagina-${id}`, sitio: 'GQ' });
const fotos = (ids: string) => [...ids].map(foto);
const IMAGEN = { ancho: 900, alto: 1200 };
const cargadas = (seleccion: SeleccionDeFotos, ids: string) => [...ids].reduce((actual, id) => cargo(actual, id, 'original', IMAGEN), seleccion);
const lentas = (seleccion: SeleccionDeFotos, ids: string) => [...ids].reduce(tardo, seleccion);
const tocadas = (seleccion: SeleccionDeFotos, ids: string) => [...ids].reduce(tocar, seleccion);
/** No sirve ni la original ni la miniatura. */
const caer = (seleccion: SeleccionDeFotos, id: string) => cayo(cayo(seleccion, id, 'original'), id, 'miniatura');
const ids = (fotos: readonly { foto: FotoCandidata }[]) => fotos.map((una) => una.foto.id).join('');
const orden = (seleccion: SeleccionDeFotos) => ids(seleccion.fotos);
/** Las que ya tienen su lugar en la pantalla. */
const grilla = (seleccion: SeleccionDeFotos) => ids(puestas(seleccion));
const elegidas = (seleccion: SeleccionDeFotos) => seleccion.elegidas.join('');
const lista = (ids: string) => cargadas(empezar(fotos(ids), []), ids);

describe('elegir', () => {
  it('se numeran en el orden en que se tocan; al sacar una, las que siguen bajan un número', () => {
    const tres = tocadas(lista('abcd'), 'cab');
    expect(elegidas(tres)).toBe('cab');
    expect(elegidas(tocar(tres, 'a'))).toBe('cb');
    expect(elegidas(tocadas(tres, 'aa'))).toBe('cba'); // vuelve al final
  });

  it('con 6 no entra otra, pero se puede sacar una', () => {
    const seis = tocadas(lista('abcdefg'), 'abcdef');
    expect(estaLlena(seis)).toBe(true);
    expect(tocar(seis, 'g')).toBe(seis);
    expect(elegidas(tocadas(seis, 'bg'))).toBe('acdefg');
  });

  it('una que todavía no cargó, o que no existe, no se puede tocar', () => {
    const inicial = empezar(fotos('ab'), []);
    expect(tocar(inicial, 'a')).toBe(inicial);
    expect(tocar(inicial, 'z')).toBe(inicial);
    expect(elegidas(tocar(cargadas(inicial, 'a'), 'a'))).toBe('a');
  });

  it('las de la versión que ya tenía vienen marcadas en su orden, si siguen siendo candidatas', () => {
    const inicial = empezar(fotos('abcd'), ['url-d', 'url-x', 'url-b']);
    expect(elegidas(inicial)).toBe('db');
    expect(orden(inicial)).toBe('abcd'); // la lista no cambia de orden
    expect(direccionesElegidas(inicial)).toEqual(['url-d', 'url-b']);
  });
});

describe('cargar', () => {
  it('cada una entra a la grilla en el orden de la lista, cuando ya se resolvieron las de antes', () => {
    const inicial = empezar(fotos('abcd'), []);
    expect(grilla(inicial)).toBe('');
    const sinA = cargadas(inicial, 'bd');
    expect(grilla(sinA)).toBe('');
    expect(grilla(cargadas(sinA, 'a'))).toBe('ab');
    expect(grilla(cargadas(sinA, 'ac'))).toBe('abcd');
    expect(grilla(caer(sinA, 'a'))).toBe('b');
  });

  it('se guarda la proporción de la imagen que cargó', () => {
    const inicial = empezar(fotos('ab'), []);
    expect(cargo(inicial, 'a', 'original', { ancho: 600, alto: 900 }).fotos[0].proporcion).toBeCloseTo(2 / 3);
    expect(cargo(inicial, 'a', 'miniatura', IMAGEN)).toBe(inicial); // el aviso de otra imagen
  });

  it('una lenta queda detrás de las que ya cargaron, y no se mueve ninguna de las puestas', () => {
    const esperando = cargadas(empezar(fotos('abcdef'), []), 'acd');
    expect(grilla(esperando)).toBe('a');
    const sinTrabar = tardo(esperando, 'b');
    expect(grilla(sinTrabar)).toBe('acd');
    expect(orden(sinTrabar)).toBe('acdbef'); // sigue siendo la próxima: no se corta lo que ya bajó
    expect(grilla(cargadas(sinTrabar, 'b'))).toBe('acdb');
    expect(grilla(cargadas(sinTrabar, 'eb'))).toBe('acdeb');
    expect(tardo(sinTrabar, 'b')).toBe(sinTrabar);
    expect(tardo(esperando, 'a')).toBe(esperando); // ya había cargado
  });

  it('una lenta espera mientras no haya otra lista; después, cada una que carga le pasa adelante', () => {
    const lenta = lentas(empezar(fotos('abcd'), []), 'ab');
    expect(orden(lenta)).toBe('abcd');
    expect(orden(cargadas(lenta, 'c'))).toBe('cabd');
    expect(orden(cargadas(lenta, 'd'))).toBe('abcd'); // a la "c", que recién empieza, todavía la espera
    expect(orden(caer(cargadas(lenta, 'd'), 'c'))).toBe('dab');
  });

  it('una marcada que cargó lejos no hace pasar para atrás a las primeras', () => {
    const inicial = cargadas(empezar(fotos('abcdefgh'), ['url-h']), 'h');
    expect(orden(lentas(inicial, 'abcd'))).toBe('abcdefgh');
  });

  it('se cargan de a 4, en orden, y solo las que están cerca', () => {
    const inicial = empezar(fotos('abcdefgh'), []);
    expect(ids(porCargar(inicial, 8))).toBe('abcd');
    expect(ids(porCargar(inicial, 2))).toBe('ab');
    expect(ids(porCargar(cargadas(inicial, 'ac'), 8))).toBe('bdef');
    expect(ids(porCargar(cargadas(inicial, 'abcd'), 4))).toBe('');
    expect(porCargar(lista('abcdefgh'), 8)).toEqual([]); // lo que ya cargó no se comprueba de nuevo
  });

  it('las lentas siguen cargando sin frenar a las próximas, y nunca son más de ocho a la vez', () => {
    const inicial = empezar(fotos('abcdefghijkl'), []);
    expect(ids(porCargar(lentas(inicial, 'ab'), 12))).toBe('abcdef');
    expect(ids(porCargar(lentas(inicial, 'abcd'), 12))).toBe('abcdefgh');
    expect(ids(porCargar(lentas(inicial, 'abcdefgh'), 12))).toBe('abcdefgh'); // ninguna pierde lo que ya bajó
    expect(grilla(cargadas(lentas(inicial, 'abcd'), 'ef'))).toBe('ef');
  });

  it('las que venían marcadas se comprueban primero, aunque estén lejos, y hasta entonces no se puede armar', () => {
    const inicial = empezar(fotos('abcdefgh'), ['url-h', 'url-f']);
    expect(ids(porCargar(inicial, 8))).toBe('fhab');
    expect(ids(porCargar(inicial, 0))).toBe('fh');
    expect(cargaronLasElegidas(cargadas(inicial, 'f'))).toBe(false);
    expect(cargaronLasElegidas(cargadas(inicial, 'fh'))).toBe(true);
    expect(cargaronLasElegidas(caer(cargadas(inicial, 'f'), 'h'))).toBe(true);
  });
});

describe('las que no cargan', () => {
  it('después de la original se prueba la miniatura, y recién ahí sale, también de la selección', () => {
    const inicial = empezar(fotos('abc'), ['url-b', 'url-a']);
    const sinOriginal = cayo(inicial, 'b', 'original');
    expect(sinOriginal.fotos[1]).toMatchObject({ version: 'miniatura', proporcion: null });
    expect(cayo(sinOriginal, 'b', 'original')).toBe(sinOriginal); // un aviso repetido, o viejo, no la saca

    const sinB = cayo(sinOriginal, 'b', 'miniatura');
    expect(orden(sinB)).toBe('ac');
    expect(elegidas(sinB)).toBe('a');
    expect(sinB.caidas.map(({ id }) => id)).toEqual(['b']);
  });

  it('una de Pinterest empieza por la mediana, y tiene dos más para probar', () => {
    const deUnPin = (tamanio: string) => `https://i.pinimg.com/${tamanio}/ab/cd/ef/a.jpg`;
    const inicial = empezar([{ ...foto('a'), url: deUnPin('originals'), miniatura: deUnPin('236x') }, foto('b')], []);
    expect(inicial.fotos.map(({ version }) => version)).toEqual(['mediana', 'original']);
    const sinMediana = cayo(inicial, 'a', 'mediana');
    expect(sinMediana.fotos[0].version).toBe('original');
    const conMiniatura = cayo(sinMediana, 'a', 'original');
    expect(conMiniatura.fotos[0].version).toBe('miniatura');
    expect(orden(cayo(conMiniatura, 'a', 'miniatura'))).toBe('b');
  });

  it('la que se ve con su miniatura se puede elegir', () => {
    const conMiniatura = cargo(cayo(empezar(fotos('ab'), []), 'a', 'original'), 'a', 'miniatura', IMAGEN);
    expect(elegidas(tocar(conMiniatura, 'a'))).toBe('a');
  });

  it('la que ya cargó no sale aunque después llegue un aviso de que falló', () => {
    const inicial = lista('ab');
    expect(cayo(inicial, 'a', 'original')).toBe(inicial);
    expect(cargadas(inicial, 'a')).toBe(inicial);
  });

  it('al salir una no se mueve ninguna de las puestas, y la que sigue ocupa el lugar que quedaba', () => {
    const inicial = cargadas(empezar(fotos('abcdef'), []), 'abd');
    expect(grilla(inicial)).toBe('ab');
    expect(grilla(caer(inicial, 'c'))).toBe('abd');
  });

  it('las demás tarjetas no cambian: no hace falta volver a dibujarlas', () => {
    const inicial = lista('abc');
    expect(tocar(inicial, 'a').fotos).toBe(inicial.fotos);
    const conOtra = cargadas(empezar(fotos('abc'), []), 'a');
    expect(cargadas(conOtra, 'b').fotos[0]).toBe(conOtra.fotos[0]);
    expect(caer(conOtra, 'b').fotos[0]).toBe(conOtra.fotos[0]);
  });
});

describe('buscar más fotos', () => {
  it('las nuevas van al final, sin mover las demás ni perder la selección', () => {
    const antes = tocadas(caer(cargadas(empezar(fotos('abcd'), []), 'acd'), 'b'), 'da');
    const despues = sumar(antes, fotos('abcdef'));
    expect(orden(despues)).toBe('acdef'); // la caída no vuelve
    expect(grilla(despues)).toBe('acd'); // las nuevas, a medida que cargan
    expect(despues.fotos.slice(0, 3)).toEqual(antes.fotos);
    expect(elegidas(despues)).toBe('da');
    expect(nuevas(antes, fotos('abcdef')).map(({ id }) => id)).toEqual(['e', 'f']);
    expect(nuevas(antes, fotos('abcd'))).toEqual([]);
  });

  it('las que ya no son candidatas salen también de la selección: no se podrían mandar', () => {
    const despues = sumar(tocadas(lista('abc'), 'cab'), fotos('bcd'));
    expect(orden(despues)).toBe('bcd');
    expect(elegidas(despues)).toBe('cb');
  });

  it('también sirve si no había ninguna', () => {
    expect(orden(sumar(SIN_FOTOS, fotos('ab')))).toBe('ab');
  });
});
