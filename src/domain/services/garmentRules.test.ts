import type { NewGarment } from '../entities/Garment';
import { normalizeGarmentData } from './garmentRules';

const base: NewGarment = {
  name: 'Zapatillas',
  category: 'calzado',
  colorHex: '#EDEAE4',
  colorName: 'Blanco',
  secondaryColors: [],
  seasons: ['verano'],
  sporty: false,
  classic: false,
  photoRef: null,
};

describe('normalizeGarmentData: tipo de calzado', () => {
  it('se guarda en calzado', () => {
    expect(normalizeGarmentData({ ...base, calzadoTipo: 'botita' }).calzadoTipo).toBe('botita');
  });

  it('se descarta si la prenda no es calzado', () => {
    expect(normalizeGarmentData({ ...base, category: 'arriba', calzadoTipo: 'baja' }).calzadoTipo).toBeUndefined();
  });
});

describe('normalizeGarmentData: subtipo y material', () => {
  it('se guardan los de las listas', () => {
    expect(normalizeGarmentData({ ...base, subtipo: 'mocasin', material: 'gamuza' })).toMatchObject({ subtipo: 'mocasin', material: 'gamuza' });
  });

  it('un subtipo de otra categoría o un material fuera de la lista no se guardan, y el otro dato queda', () => {
    const conOtroSubtipo = normalizeGarmentData({ ...base, subtipo: 'jogger', material: 'lona' });
    expect([conOtroSubtipo.subtipo, conOtroSubtipo.material]).toEqual([undefined, 'lona']);
    const conOtroMaterial = normalizeGarmentData({ ...base, subtipo: 'bota', material: 'papel' as never });
    expect([conOtroMaterial.subtipo, conOtroMaterial.material]).toEqual(['bota', undefined]);
  });

  it('sin los dos datos la prenda se guarda igual', () => {
    const limpia = normalizeGarmentData(base);
    expect(limpia).toMatchObject({ name: 'Zapatillas' });
    expect([limpia.subtipo, limpia.material]).toEqual([undefined, undefined]);
  });
});
