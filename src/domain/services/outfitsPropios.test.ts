import type { SavedOutfit } from '../entities/SavedOutfit';
import { esPropio, guardadoConEstasPrendas, MAX_NOMBRE_DE_OUTFIT, nombreDeOutfit, propioConEstasPrendas } from './outfitsPropios';

const delMazo: SavedOutfit = { id: 'remera-jean-zapas', garmentIds: ['remera', 'jean', 'zapas'], styleId: null, title: 'Base neutra' };
const variante: SavedOutfit = { id: 'old-money:1', garmentIds: ['camisa', 'jean', 'zapas'], styleId: 'old-money' };
const propio: SavedOutfit = { id: 'propio-1', garmentIds: ['camisa', 'jean'], styleId: null, title: 'Mío', propioDesde: '2026-12-31T12:00:00.000Z' };
const guardados = [delMazo, variante, propio];

it('es propio solo el que armó la persona', () => {
  expect(guardados.map(esPropio)).toEqual([false, false, true]);
});

describe('guardadoConEstasPrendas', () => {
  it('lo encuentra en cualquier orden y venga de donde venga', () => {
    expect(guardadoConEstasPrendas(guardados, ['zapas', 'remera', 'jean'])).toBe(delMazo);
    expect(guardadoConEstasPrendas(guardados, ['jean', 'zapas', 'camisa'])).toBe(variante);
    expect(guardadoConEstasPrendas(guardados, ['jean', 'camisa'])).toBe(propio);
  });

  it('tiene que ser justo esa: con o sin calzado son distintas', () => {
    expect(guardadoConEstasPrendas(guardados, ['remera', 'jean'])).toBeNull();
    expect(guardadoConEstasPrendas(guardados, ['camisa', 'jean', 'zapas', 'campera'])).toBeNull();
    expect(guardadoConEstasPrendas([], ['remera', 'jean'])).toBeNull();
  });

  it('no devuelve el que se está editando, pero sí otro que ya tiene las prendas nuevas', () => {
    expect(guardadoConEstasPrendas(guardados, ['camisa', 'jean'], 'propio-1')).toBeNull();
    expect(guardadoConEstasPrendas(guardados, ['remera', 'jean', 'zapas'], 'propio-1')).toBe(delMazo);
  });

  it('si el que se edita ya tenía esas prendas, una variante igual no molesta', () => {
    const igual: SavedOutfit = { ...variante, garmentIds: ['camisa', 'jean'] };
    expect(guardadoConEstasPrendas([igual, propio], ['camisa', 'jean'], 'propio-1')).toBeNull();
  });
});

describe('propioConEstasPrendas', () => {
  it('encuentra solo los que armó la persona, en cualquier orden', () => {
    expect(propioConEstasPrendas(guardados, ['jean', 'camisa'])).toBe(propio);
    expect(propioConEstasPrendas(guardados, ['remera', 'jean', 'zapas'])).toBeNull(); // esa es del mazo
    expect(propioConEstasPrendas(guardados, ['camisa', 'jean', 'zapas'])).toBeNull();
  });
});

describe('nombreDeOutfit', () => {
  it('saca los espacios de sobra', () => {
    expect(nombreDeOutfit('  Para   el \n sábado ')).toBe('Para el sábado');
    expect(nombreDeOutfit(' \n ')).toBe('');
  });

  it('corta en 40 letras, sin dejar un espacio al final', () => {
    expect(nombreDeOutfit('a'.repeat(40))).toBe('a'.repeat(40));
    expect(nombreDeOutfit('a'.repeat(41))).toBe('a'.repeat(40));
    expect(nombreDeOutfit(`${'a'.repeat(39)} bcd`)).toBe('a'.repeat(39));
  });

  it.each([
    ['un emoji', '\u{1F525}'],
    ['una familia', '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'],
    ['un tono de piel', '\u{1F44D}\u{1F3FD}'],
    ['una bandera', '\u{1F1E6}\u{1F1F7}'],
    ['un corazón', '\u2764\uFE0F'],
    ['una tilde suelta', 'e\u0301'],
  ])('%s cuenta como una letra y no se parte', (_, letra) => {
    const relleno = 'a'.repeat(MAX_NOMBRE_DE_OUTFIT - 1);
    expect(nombreDeOutfit(`${relleno}${letra}b`)).toBe(`${relleno}${letra}`);
    expect(nombreDeOutfit(`${relleno}b${letra}`)).toBe(`${relleno}b`);
    expect(nombreDeOutfit(letra.repeat(41))).toBe(letra.repeat(40));
  });
});
