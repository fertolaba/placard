import type { FotoCandidata } from '../../domain/entities/VersionReferente';
import {
  cargo,
  cayo,
  direccionesElegidas,
  empezar,
  estaLlena,
  nuevas,
  porComprobar,
  SIN_FOTOS,
  sumar,
  tocar,
  type SeleccionDeFotos,
} from './seleccionDeFotos';

const foto = (id: string): FotoCandidata => ({ id, url: `url-${id}`, miniatura: `mini-${id}`, paginaUrl: `pagina-${id}`, sitio: 'GQ' });
const fotos = (ids: string) => [...ids].map(foto);
const cargadas = (seleccion: SeleccionDeFotos, ids: string) => [...ids].reduce((actual, id) => cargo(actual, id, 'original'), seleccion);
const tocadas = (seleccion: SeleccionDeFotos, ids: string) => [...ids].reduce(tocar, seleccion);
/** No sirve ni la original ni la miniatura. */
const caer = (seleccion: SeleccionDeFotos, id: string) => cayo(cayo(seleccion, id, 'original'), id, 'miniatura');
const grilla = (seleccion: SeleccionDeFotos) => seleccion.fotos.map((una) => una.foto.id).join('');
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
    expect(elegidas(tocar(cargo(inicial, 'a', 'original'), 'a'))).toBe('a');
  });

  it('una que ya venía marcada se puede sacar aunque no haya cargado', () => {
    const inicial = empezar(fotos('abc'), ['url-a', 'url-b']);
    const sinA = tocar(inicial, 'a');
    expect(elegidas(sinA)).toBe('b');
    expect(tocar(sinA, 'a')).toBe(sinA);
  });

  it('las de la versión que ya tenía vienen marcadas en su orden, si siguen siendo candidatas', () => {
    const inicial = empezar(fotos('abcd'), ['url-d', 'url-x', 'url-b']);
    expect(elegidas(inicial)).toBe('db');
    expect(grilla(inicial)).toBe('abcd'); // la grilla no cambia de orden
    expect(direccionesElegidas(inicial)).toEqual(['url-d', 'url-b']);
  });
});

describe('las que no cargan', () => {
  it('después de la original se prueba la miniatura, y recién ahí sale, también de la selección', () => {
    const inicial = empezar(fotos('abc'), ['url-b', 'url-a']);
    const sinOriginal = cayo(inicial, 'b', 'original');
    expect(sinOriginal.fotos[1]).toMatchObject({ version: 'miniatura', cargada: false });
    expect(cayo(sinOriginal, 'b', 'original')).toBe(sinOriginal); // un aviso repetido, o viejo, no la saca

    const sinB = cayo(sinOriginal, 'b', 'miniatura');
    expect(grilla(sinB)).toBe('ac');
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
    expect(grilla(cayo(conMiniatura, 'a', 'miniatura'))).toBe('b');
  });

  it('la que se ve con su miniatura se puede elegir', () => {
    const conMiniatura = cargo(cayo(empezar(fotos('ab'), []), 'a', 'original'), 'a', 'miniatura');
    expect(elegidas(tocar(conMiniatura, 'a'))).toBe('a');
  });

  it('la que ya cargó no sale aunque después falle: la lista la vuelve a pedir al pasar', () => {
    const inicial = lista('ab');
    expect(cayo(inicial, 'a', 'original')).toBe(inicial);
    expect(cargo(inicial, 'a', 'original')).toBe(inicial);
  });

  it('no queda el hueco, y las que ya se ven no cambian de lugar', () => {
    const inicial = cargadas(empezar(fotos('abcdef'), []), 'ac');
    expect(grilla(caer(inicial, 'b'))).toBe('adcef');
  });

  it('si no queda ninguna sin cargar para el hueco, se corren las que siguen', () => {
    expect(grilla(caer(cargadas(empezar(fotos('abcd'), []), 'acd'), 'b'))).toBe('acd');
  });

  it('las demás tarjetas no cambian: no hace falta volver a dibujarlas', () => {
    const inicial = lista('abc');
    expect(tocar(inicial, 'a').fotos).toBe(inicial.fotos);
    const conOtra = cargo(empezar(fotos('ab'), []), 'a', 'original');
    expect(cargo(conOtra, 'b', 'original').fotos[0]).toBe(conOtra.fotos[0]);
  });

  it('de las que venían marcadas se comprueban las que faltan, de a una', () => {
    const inicial = empezar(fotos('abcd'), ['url-d', 'url-b']);
    expect(porComprobar(inicial)?.foto.id).toBe('b');
    expect(porComprobar(caer(inicial, 'b'))?.foto.id).toBe('d');
    expect(porComprobar(cargadas(inicial, 'bd'))).toBeUndefined();
    expect(porComprobar(empezar(fotos('ab'), []))).toBeUndefined();
  });
});

describe('buscar más fotos', () => {
  it('las nuevas van al final, sin mover las demás ni perder la selección', () => {
    const antes = tocadas(caer(cargadas(empezar(fotos('abcd'), []), 'acd'), 'b'), 'da');
    const despues = sumar(antes, fotos('abcdef'));
    expect(grilla(despues)).toBe('acdef'); // la caída no vuelve
    expect(despues.fotos.slice(0, 3)).toEqual(antes.fotos);
    expect(elegidas(despues)).toBe('da');
    expect(nuevas(antes, fotos('abcdef')).map(({ id }) => id)).toEqual(['e', 'f']);
    expect(nuevas(antes, fotos('abcd'))).toEqual([]);
  });

  it('las que ya no son candidatas salen también de la selección: no se podrían mandar', () => {
    const despues = sumar(tocadas(lista('abc'), 'cab'), fotos('bcd'));
    expect(grilla(despues)).toBe('bcd');
    expect(elegidas(despues)).toBe('cb');
  });

  it('también sirve si no había ninguna', () => {
    expect(grilla(sumar(SIN_FOTOS, fotos('ab')))).toBe('ab');
  });
});
