import type { GarmentCategory } from '../../domain/entities/Garment';
import { EMPTY_DRAFT } from './garmentDraft';
import { excludedStylesLine, formalidadExamplesOf } from './styleOptions';

const examples = (category: GarmentCategory | null) => Object.values(formalidadExamplesOf({ ...EMPTY_DRAFT, category }));

describe('hoja Estilo', () => {
  it('los ejemplos de formalidad cambian con la categoría', () => {
    expect(examples('calzado')).toEqual(['Mocasín, zapato', 'Dunk, Samba', 'Running, gym']);
    expect(examples('arriba')).toEqual(['Camisa, chomba', 'Remera, buzo', 'Tech, camiseta']);
    expect(examples('abajo')).toEqual(['Sastrero, chino', 'Jean, cargo', 'Jogger, short']);
  });

  it('un top usa los de arriba, una pollera los de abajo y sin categoría van los de arriba', () => {
    expect(examples('top')).toEqual(examples('arriba'));
    expect(examples('pollera')).toEqual(examples('abajo'));
    expect(examples(null)).toEqual(examples('arriba'));
  });

  it('solo la opción más llamativa avisa en qué estilos no aparece', () => {
    expect(excludedStylesLine('grafico')).toBe('No aparece en Old Money ni Techwear');
    for (const estampado of ['liso', 'logo', undefined] as const) expect(excludedStylesLine(estampado)).toBeNull();
  });
});
