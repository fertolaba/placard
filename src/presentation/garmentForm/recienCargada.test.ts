import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { OpcionesParaPrenda } from '../../domain/services/combinarPrenda';
import { rateOutfit, toOutfit } from '../../domain/usecases/SuggestOutfits';
import { NADA_LE_VA } from '../combinar/frases';
import { recienCargadaALaVista } from './recienCargada';

const prenda = (name: string, category: GarmentCategory, colorName: string, colorHex: string): Garment => ({
  id: name,
  name,
  category,
  colorHex,
  colorName,
  secondaryColors: [],
  seasons: ['verano'],
  sporty: false,
  classic: false,
  formalidad: 'casual',
  photoRef: null,
  imageUri: null,
  createdAt: new Date(0),
});

const remera = prenda('Remera verde', 'arriba', 'Verde', '#2E7D32');
const bermuda = prenda('Bermuda de jean', 'abajo', 'Celeste', '#8FB8DE');
const zapatillas = ['Verde', 'Blanco', 'Negro', 'Gris'].map((color) => prenda(`Zapatillas ${color}`, 'calzado', color, '#777777'));

const outfit = (calzado: Garment | null): Outfit => {
  const rating = rateOutfit(remera, bermuda, calzado);
  return toOutfit({ garments: rating.garments, rating });
};
const opcionesDe = (elegida: Garment, cambios: Partial<OpcionesParaPrenda>): OpcionesParaPrenda => ({
  prenda: elegida,
  opciones: [],
  combinaCon: { torso: [], piernas: [], pies: [] },
  falta: [],
  ...cambios,
});

it('mientras calcula, o si falla, no hay frase ni miniaturas y se puede ir igual a ver con qué va', () => {
  expect(recienCargadaALaVista(null)).toEqual({ frase: null, miniaturas: [], boton: 'combinar' });
});

it('muestra las tres primeras con las prendas que ya estaban, y VoiceOver lee cada una completa', () => {
  const vista = recienCargadaALaVista(
    opcionesDe(remera, { opciones: zapatillas.map(outfit), combinaCon: { torso: [], piernas: [bermuda], pies: zapatillas } }),
  );
  expect(vista.boton).toBe('combinar');
  expect(vista.frase).toMatch(/^Combina con .+ que ya tenés$/);
  expect(vista.miniaturas.map(({ opcion }) => opcion.acompanan.map(({ id }) => id))).toEqual(
    zapatillas.slice(0, 3).map(({ id }) => ['Bermuda de jean', id]),
  );
  expect(vista.miniaturas[0].enVoz).toMatch(/^Opción 1 de 3, la mejor\./);
  for (const { enVoz, opcion } of vista.miniaturas) {
    for (const { name } of opcion.acompanan) expect(enVoz.toLowerCase()).toContain(name.toLowerCase());
  }
});

it('partiendo de un calzado, las miniaturas llevan la de arriba y la de abajo', () => {
  const vista = recienCargadaALaVista(opcionesDe(zapatillas[0], { opciones: [outfit(zapatillas[0])] }));
  expect(vista.miniaturas[0].opcion.acompanan).toEqual([remera, bermuda]);
});

it('si falta ropa dice qué cargar, y no ofrece nada que no lleve a ningún lado', () => {
  const vista = recienCargadaALaVista(opcionesDe(remera, { falta: ['piernas'] }));
  expect(vista).toMatchObject({ miniaturas: [], boton: null });
  expect(vista.frase).toMatch(/^Cargá un pantalón/);
});

it('si nada le va, ofrece armarlo a mano', () => {
  expect(recienCargadaALaVista(opcionesDe(remera, {}))).toEqual({ frase: NADA_LE_VA, miniaturas: [], boton: 'armar' });
});
