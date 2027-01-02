import { MATERIALES, type Material } from '../entities/Garment';
import type { Season } from '../entities/Season';
import { climaPorTela, GROSORES } from './climaPorTela';

const V: Season[] = ['verano'];
const VE: Season[] = ['verano', 'entretiempo'];
const E: Season[] = ['entretiempo'];
const EI: Season[] = ['entretiempo', 'invierno'];
const I: Season[] = ['invierno'];

type PorGrosor = [fina: Season[], media: Season[], gruesa: Season[]];
type PorManga = { sin_mangas: PorGrosor; corta: PorGrosor; larga: PorGrosor };

const COMUN: PorManga = { sin_mangas: [V, V, VE], corta: [V, VE, VE], larga: [VE, E, E] };
const ABRIGADA: PorManga = { sin_mangas: [V, V, E], corta: [V, E, E], larga: [EI, EI, EI] };

const TABLA: Record<Material, PorManga> = {
  algodon: COMUN,
  jean: COMUN,
  satinado: COMUN,
  sastrero: COMUN,
  lona: COMUN,
  punto: { sin_mangas: [V, V, E], corta: [VE, VE, E], larga: [E, E, EI] },
  tecnico: { sin_mangas: [V, V, E], corta: [V, V, E], larga: [VE, E, I] },
  frisa: { sin_mangas: [E, E, E], corta: [E, E, E], larga: [EI, EI, EI] },
  lana: { sin_mangas: [E, E, E], corta: [E, E, E], larga: [I, I, I] },
  cuero: ABRIGADA,
  gamuza: ABRIGADA,
  corderoy: ABRIGADA,
};

describe.each(MATERIALES)('%s', (material) => {
  it.each(['sin_mangas', 'corta', 'larga'] as const)('manga: %s', (manga) => {
    expect(GROSORES.map((grosor) => climaPorTela({ material, grosor, manga }))).toEqual(TABLA[material][manga]);
  });

  it('sin el grosor, es como si fuera media', () => {
    for (const manga of ['sin_mangas', 'corta', 'larga'] as const) {
      expect(climaPorTela({ material, grosor: null, manga })).toEqual(climaPorTela({ material, grosor: 'media', manga }));
    }
  });
});

it('sin distinguir la tela es como un algodón, salvo una gruesa de manga larga, que abriga', () => {
  for (const manga of ['sin_mangas', 'corta', 'larga'] as const) {
    const seVe = GROSORES.map((grosor) => climaPorTela({ material: null, grosor, manga }));
    expect(seVe).toEqual(manga === 'larga' ? [VE, E, EI] : COMUN[manga]);
  }
});
