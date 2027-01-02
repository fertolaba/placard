import { GARMENT_CUTS, type Garment, type GarmentCategory } from '../entities/Garment';
import type { StyleId } from '../entities/StyleReference';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import { GetStyleMatches } from '../usecases/GetStyleMatches';
import { rateOutfit } from '../usecases/SuggestOutfits';
import { garmentFitsStyle } from './garmentFitsSlot';
import { principalScore, sortByPrincipal } from './styleAffinity';
import { STYLE_REFERENCES } from './styleCatalog';

const style = (id: StyleId) => STYLE_REFERENCES.find((reference) => reference.id === id)!;
const y2k = style('y2k');
const entersY2K = (item: Garment) => garmentFitsStyle(y2k, item);

function garment(name: string, category: GarmentCategory, corte?: string, extra: Partial<Garment> = {}): Garment {
  return {
    id: name,
    name,
    category,
    corte,
    colorHex: '#C8102E',
    colorName: 'Rojo',
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}

const AZUL = { colorHex: '#5B7AA0', colorName: 'Azul denim' };
const remeraCropped = garment('Remera cropped', 'arriba', 'cropped');
const topCorto = garment('Top corto', 'top', 'cropped');
const jeanAncho = garment('Jean wide leg', 'abajo', 'wide leg', AZUL);

describe('Y2K es solo ropa holgada', () => {
  it('una remera cropped no entra; la misma oversize, sí', () => {
    expect(entersY2K(remeraCropped)).toBe(false);
    expect(entersY2K({ ...remeraCropped, corte: 'oversize' })).toBe(true);
  });

  it.each(['cropped', 'ajustado', 'slim', 'skinny'])('un buzo o una campera %s no entran', (corte) => {
    expect(entersY2K(garment('Buzo', 'arriba', corte))).toBe(false);
    expect(entersY2K(garment('Campera', 'arriba', corte))).toBe(false);
  });

  it('un jean skinny o slim no entra; uno baggy, wide leg o flared, sí', () => {
    const entran = GARMENT_CUTS.abajo.filter((corte) => entersY2K(garment('Jean', 'abajo', corte, AZUL)));
    expect(entran).toEqual(['straight', 'baggy', 'wide leg', 'flared']);
  });

  it('un top entra con cualquier corte, y el corto sigue sumando', () => {
    for (const corte of [undefined, ...GARMENT_CUTS.top]) expect(entersY2K(garment('Top', 'top', corte))).toBe(true);
    // Los mismos puntajes que antes de la regla.
    expect(principalScore(topCorto, y2k, STYLE_REFERENCES)).toBe(6);
    expect(principalScore({ ...topCorto, corte: undefined }, y2k, STYLE_REFERENCES)).toBe(4);
  });

  it('sin corte cargado entra, después de todas las holgadas aunque sea más nueva y tenga foto', () => {
    const nueva = { createdAt: new Date(9000), imageUri: 'file://foto.jpg' };
    const ordenar = (sinCorte: Garment, cortes: string[]) =>
      sortByPrincipal([sinCorte, ...cortes.map((corte) => garment(corte, sinCorte.category, corte))], y2k, STYLE_REFERENCES).map((item) => item.id);
    const remera = garment('Remera', 'arriba', undefined, nueva);
    const jean = garment('Jean', 'abajo', undefined, nueva);
    expect([entersY2K(remera), entersY2K(jean)]).toEqual([true, true]);
    expect(ordenar(remera, ['oversize', 'boxy'])).toEqual(['boxy', 'oversize', 'Remera']);
    expect(ordenar(jean, ['baggy', 'wide leg', 'flared'])).toEqual(['baggy', 'flared', 'wide leg', 'Jean']);
  });

  it('GetStyleMatches arma el Y2K con el top corto y el jean ancho, no con la remera cropped ni el jean skinny', async () => {
    const armar = async (wardrobe: Garment[]) => {
      const repository = { getAll: async () => wardrobe } as unknown as GarmentRepository;
      return (await new GetStyleMatches(repository).execute()).find((match) => match.reference.id === 'y2k')!.matched.map((item) => item.garment.id);
    };
    const jeanSkinny = garment('Jean skinny', 'abajo', 'skinny', AZUL);
    expect(await armar([remeraCropped, jeanSkinny])).toEqual([]);
    expect(await armar([remeraCropped, jeanSkinny, topCorto, jeanAncho])).toEqual(['Top corto', 'Jean wide leg']);
  });
});

// Valores copiados del código anterior a los cortes excluidos: no se recalculan con las funciones de ahora.
describe('lo demás queda como antes de la regla de Y2K', () => {
  // Por corte, en el orden: sin corte y después los de GARMENT_CUTS, de "arriba", "top" y "abajo".
  it.each<[StyleId, (number | null)[]]>([
    ['streetwear', [-1, -1, -1, 1, 4, -1, -2, 1, 1, 0, -2, 2, -1, -1, -1, 4, 4, -1]],
    ['old-money', [6, 6, 8, 6, 6, 6, null, null, null, null, null, 6, 6, 8, 8, 6, 6, 6]],
    ['techwear', [-1, 5, 5, null, null, null, -2, 4, 4, null, null, 2, 5, 5, 5, null, null, null]],
    ['blokecore', [4, 4, 6, 6, 4, 4, null, null, null, null, null, 2, -1, -1, 1, 4, -1, -1]],
  ])('%s acepta y ordena igual', (id, antes) => {
    const ahora = (['arriba', 'top', 'abajo'] as const).flatMap((category) =>
      [undefined, ...GARMENT_CUTS[category]].map((corte) =>
        principalScore(
          garment('Prenda', category, corte, {
            classic: id === 'old-money',
            sporty: id === 'blokecore' && category === 'arriba',
            ...(id === 'old-money' ? { colorHex: '#EDEAE4', colorName: 'Blanco' } : {}),
          }),
          style(id),
          STYLE_REFERENCES,
        ),
      ),
    );
    expect(ahora).toEqual(antes);
  });

  it('"Por color" da el mismo match y el mismo estilo', () => {
    const calificar = (top: Garment, bottom: Garment) => {
      const { matchPercent, sharedStyle } = rateOutfit(top, bottom, null);
      return `${matchPercent} ${sharedStyle}`;
    };
    const sastrero = garment('Pantalón sastrero', 'abajo', 'straight', { ...AZUL, classic: true });
    const jeanSkinny = garment('Jean skinny', 'abajo', 'skinny', AZUL);
    const remeraBoxy = garment('Remera boxy', 'arriba', 'boxy');
    const jeanFlared = garment('Jean flared', 'abajo', 'flared', AZUL);
    expect([
      calificar(remeraCropped, jeanAncho),
      calificar(remeraCropped, jeanSkinny),
      calificar(remeraCropped, sastrero),
      calificar(remeraBoxy, jeanFlared),
    ]).toEqual(['90 Streetwear', '85 Y2K', '62 undefined', '90 Streetwear']);
  });
});
