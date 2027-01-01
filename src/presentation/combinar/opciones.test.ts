import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { OpcionesParaPrenda } from '../../domain/services/combinarPrenda';
import { colorNamed } from '../../domain/services/garmentColors';
import { rateOutfit, toOutfit } from '../../domain/usecases/SuggestOutfits';
import { faseDeCombinar, lugarDe, opcionEnVoz, opcionesALaVista } from './opciones';

function prenda(name: string, category: GarmentCategory, color: string): Garment {
  const { hex, name: colorName } = colorNamed(color)!;
  return {
    id: name,
    name,
    category,
    colorHex: hex,
    colorName,
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    formalidad: 'casual',
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
  };
}

const remera = prenda('Remera verde', 'arriba', 'Verde');
const bermuda = prenda('Bermuda de jean clara', 'abajo', 'Celeste');
const jean = prenda('Jean negro', 'abajo', 'Negro');
const verdes = prenda('Zapatillas verdes', 'calzado', 'Verde');
const dunk = prenda('Nike Dunk', 'calzado', 'Blanco');

const outfit = (arriba: Garment, abajo: Garment, calzado: Garment | null): Outfit => {
  const rating = rateOutfit(arriba, abajo, calzado);
  return toOutfit({ garments: rating.garments, rating });
};
const conOpciones = (elegida: Garment, opciones: Outfit[], falta: OpcionesParaPrenda['falta'] = []): OpcionesParaPrenda => ({
  prenda: elegida,
  opciones,
  combinaCon: { torso: [], piernas: [], pies: [] },
  falta,
});

const mejor = outfit(remera, bermuda, verdes);
const segunda = outfit(remera, jean, dunk);
const sinCalzado = outfit(remera, jean, null);

describe('opcionesALaVista', () => {
  it('en las miniaturas van las otras dos prendas, de arriba hacia abajo, se parta de donde se parta', () => {
    const acompanan = (elegida: Garment) => opcionesALaVista(conOpciones(elegida, [mejor]))[0].acompanan;
    expect(acompanan(remera)).toEqual([bermuda, verdes]);
    expect(acompanan(bermuda)).toEqual([remera, verdes]);
    expect(acompanan(verdes)).toEqual([remera, bermuda]);
  });

  it('sin calzado queda una sola, y el lienzo lo sabe', () => {
    const [opcion] = opcionesALaVista(conOpciones(remera, [sinCalzado]));
    expect(opcion.acompanan).toEqual([jean]);
    expect(opcion.combinacion.calzado).toBeNull();
  });

  it('el título es el mismo con el que se guarda', () => {
    const [opcion] = opcionesALaVista(conOpciones(remera, [mejor]));
    expect(opcion.lectura.titulo).toBe(mejor.title);
  });
});

describe('cuál queda a la vista cuando cambia el placard', () => {
  const antes = opcionesALaVista(conOpciones(remera, [mejor, segunda, sinCalzado]));

  it('la misma, aunque haya cambiado de lugar', () => {
    const despues = opcionesALaVista(conOpciones(remera, [segunda, mejor]));
    expect(lugarDe(antes, segunda.id)).toBe(1);
    expect(lugarDe(despues, segunda.id)).toBe(0);
    expect(lugarDe(despues, mejor.id)).toBe(1);
  });

  it('si ya no está, o si todavía no se miró ninguna, la primera', () => {
    expect(lugarDe(opcionesALaVista(conOpciones(remera, [mejor, segunda])), sinCalzado.id)).toBe(0);
    expect(lugarDe(antes, null)).toBe(0);
    expect(lugarDe([], mejor.id)).toBe(0);
  });
});

describe('faseDeCombinar', () => {
  const hay = conOpciones(remera, [mejor]);

  it('sin nada calculado', () => {
    expect(faseDeCombinar(null, 'loading')).toBe('cargando');
    expect(faseDeCombinar(null, 'error')).toBe('falla');
    expect(faseDeCombinar(null, 'notFound')).toBe('no-esta');
  });

  it('si falla o tarda una relectura, sigue lo que había', () => {
    expect(faseDeCombinar(hay, 'error')).toBe('opciones');
    expect(faseDeCombinar(hay, 'loading')).toBe('opciones');
  });

  it('sin opciones: falta ropa, o hay y nada combina', () => {
    expect(faseDeCombinar(conOpciones(remera, [], ['piernas']), 'ready')).toBe('falta-ropa');
    expect(faseDeCombinar(conOpciones(remera, []), 'ready')).toBe('nada-combina');
  });
});

describe('opcionEnVoz', () => {
  const [primera, otra] = opcionesALaVista(conOpciones(remera, [mejor, segunda]));

  it('dice cuál es, las prendas, el título y la explicación', () => {
    expect(opcionEnVoz(primera, 0, 5)).toBe(
      'Opción 1 de 5, la mejor. Remera verde, bermuda de jean clara, zapatillas verdes. Verde de arriba a abajo. El color de arriba vuelve en los pies.',
    );
    expect(opcionEnVoz(otra, 1, 5)).toMatch(/^Opción 2 de 5\. Remera verde, jean negro, Nike Dunk\. /);
  });

  it('con una sola no cuenta', () => {
    expect(opcionEnVoz(primera, 0, 1)).toMatch(/^La mejor\. Remera verde, /);
  });
});
