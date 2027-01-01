import type { Garment, Subtipo } from '../entities/Garment';
import { bermudaNegra, blancas, garment, remera } from '../testing/catorcePrendas';
import { lugarDeAccesorio } from './accesoriosDelLook';
import { MAX_SUGERIDOS, sugerirAccesorios } from './sugerirAccesorios';

const accesorio = (id: string, subtipo: Subtipo, color: string) => garment(id, id, 'accesorio', [color], { subtipo });
const sugeridos = (look: Garment[], ...placard: Garment[]) => sugerirAccesorios([look], placard)[0].map(({ id }) => id);

const remeraVerde = remera('verde', 'Remera verde', ['Verde']);
const look = [remeraVerde, bermudaNegra, blancas];

it('prefiere el que repite un color del look', () => {
  expect(sugeridos(look, accesorio('negra', 'gorra', 'Negro'), accesorio('roja', 'gorra', 'Rojo'), accesorio('verde', 'gorra', 'Verde'))).toEqual(['verde']);
});

it('como mucho dos, y nunca del mismo lugar', () => {
  const placard = [
    accesorio('gorra 1', 'gorra', 'Negro'),
    accesorio('gorra 2', 'gorra', 'Blanco'),
    accesorio('lentes', 'lentes', 'Negro'),
    accesorio('medias', 'medias', 'Blanco'),
    accesorio('bolso', 'bolso', 'Negro'),
  ];
  const elegidos = sugerirAccesorios([look], placard)[0];
  expect(elegidos).toHaveLength(MAX_SUGERIDOS);
  expect(new Set(elegidos.map(lugarDeAccesorio)).size).toBe(MAX_SUGERIDOS);
  expect(sugeridos(look, placard[0], placard[1])).toEqual(['gorra 1']);
});

it('sin medias con un pantalón largo; con una bermuda, sí', () => {
  const medias = accesorio('medias', 'medias', 'Blanco');
  const jean = garment('jean', 'Jean', 'abajo', ['Negro'], { subtipo: 'jean' });
  expect(sugeridos([remeraVerde, jean, blancas], medias)).toEqual([]);
  expect(sugeridos(look, medias)).toEqual(['medias']);
});

it('sin gorra con ropa de vestir', () => {
  const camisa = garment('camisa', 'Camisa', 'arriba', ['Blanco'], { formalidad: 'clasico' });
  expect(sugeridos([camisa, bermudaNegra, blancas], accesorio('gorra', 'gorra', 'Negro'), accesorio('lentes', 'lentes', 'Negro'))).toEqual(['lentes']);
});

it('reparte los que empatan entre las ideas', () => {
  const placard = [accesorio('negra', 'gorra', 'Negro'), accesorio('blanca', 'gorra', 'Blanco')];
  expect(sugerirAccesorios([look, look, look], placard).map(([gorra]) => gorra.id)).toEqual(['negra', 'blanca', 'negra']);
});
