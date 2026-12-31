import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import { colorNamed } from '../../domain/services/garmentColors';
import { paletteLabel } from './deckAppearance';

function garment(name: string, category: GarmentCategory, [main, ...secondary]: string[]): Garment {
  const { hex, name: colorName } = colorNamed(main)!;
  return {
    id: name,
    name,
    category,
    colorHex: hex,
    colorName,
    secondaryColors: secondary.map((color) => colorNamed(color)!),
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
  };
}
const label = (...garments: Garment[]) => paletteLabel({ garments } as Outfit);

describe('paletteLabel', () => {
  it('una bermuda de jean celeste cuenta con los neutros; una celeste de otra tela, no', () => {
    const roja = garment('Remera roja', 'arriba', ['Rojo', 'Blanco']);
    const rojas = garment('Zapatillas rojas', 'calzado', ['Rojo']);
    expect(label(roja, garment('Bermuda de jean', 'abajo', ['Celeste']), rojas)).toBe('Rojo + neutros');
    expect(label(roja, garment('Bermuda', 'abajo', ['Celeste']), rojas)).toBe('Rojo + Celeste');
  });

  it('las letras rojas de una remera blanca no son un acento; el rojo de unas zapatillas blancas, sí', () => {
    const jean = garment('Jean', 'abajo', ['Azul']);
    expect(label(garment('Remera blanca', 'arriba', ['Blanco', 'Rojo']), jean)).toBe('Neutros');
    expect(label(garment('Remera blanca', 'arriba', ['Blanco']), jean, garment('Jordan 1', 'calzado', ['Blanco', 'Rojo']))).toBe('Rojo + neutros');
  });
});
