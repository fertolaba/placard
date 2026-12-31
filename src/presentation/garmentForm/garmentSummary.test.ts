import { GARMENT_COLORS } from '../../domain/services/garmentColors';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';
import { FREQUENT_COUNT, frequentColors } from './colorOptions';
import { EMPTY_DRAFT, type GarmentDraft } from './garmentDraft';
import { joinList, rowValue, SHEET_IDS, sheetValue, stylesLine } from './garmentSummary';

const color = (name: string) => GARMENT_COLORS.find((item) => item.name === name)!;
const SHOE: GarmentDraft = {
  ...EMPTY_DRAFT,
  name: 'Zapatilla',
  category: 'calzado',
  calzadoTipo: 'baja',
  color: color('Verde oliva'),
  secondaryColors: [color('Blanco'), color('Negro')],
  seasons: ['verano', 'entretiempo', 'invierno'],
  formalidad: 'casual',
  estampado: 'grafico',
};

describe('valor de cada fila', () => {
  it('una prenda completa', () => {
    expect(SHEET_IDS.map((id) => rowValue(id, SHOE))).toEqual(['Verde oliva +2', 'Calzado · Baja', 'Todo el año', 'Casual · Llamativo']);
  });

  it('sin datos no hay valor: la fila muestra "Elegir"', () => {
    expect(SHEET_IDS.map((id) => rowValue(id, EMPTY_DRAFT))).toEqual([null, null, null, null]);
  });

  it('muestra solo lo que hay', () => {
    expect(rowValue('colores', { ...SHOE, secondaryColors: [] })).toBe('Verde oliva');
    expect(rowValue('tipo', { ...EMPTY_DRAFT, category: 'abajo', corte: 'baggy' })).toBe('Abajo · Baggy');
    expect(rowValue('tipo', { ...EMPTY_DRAFT, category: 'abajo' })).toBe('Abajo');
    expect(rowValue('clima', { ...SHOE, seasons: ['entretiempo', 'verano'] })).toBe('Verano, Entretiempo');
    expect(rowValue('estilo', { ...SHOE, estampado: undefined })).toBe('Casual');
  });

  it('qué prenda es y la tela se leen adentro de la hoja, no en la fila', () => {
    const jacket: GarmentDraft = { ...EMPTY_DRAFT, category: 'arriba', corte: 'boxy', subtipo: 'campera_de_cuero', material: 'cuero' };
    expect(rowValue('tipo', jacket)).toBe('Arriba · Boxy');
    expect(sheetValue('tipo', jacket, true)).toBe('Arriba · Boxy · Campera de cuero · Cuero o símil');
    expect(sheetValue('tipo', jacket, false)).toBe('Arriba · Boxy');
    expect(sheetValue('clima', SHOE, true)).toBe('Todo el año');
  });

  it('una prenda vieja clásica y sin formalidad se muestra como Clásico', () => {
    expect(rowValue('estilo', { ...SHOE, formalidad: undefined, classic: true, estampado: undefined })).toBe('Clásico');
  });
});

describe('en qué estilos entra', () => {
  it('nombra los estilos reales y cambia con los datos', () => {
    const line = stylesLine(SHOE)!;
    expect(line).toMatch(/^Entra en /);
    expect(STYLE_REFERENCES.some((reference) => line.includes(reference.name))).toBe(true);
    expect(stylesLine({ ...SHOE, calzadoTipo: 'botita' })).not.toBe(line);
  });

  it('sin tipo o sin color no dice nada', () => {
    expect(stylesLine(EMPTY_DRAFT)).toBeNull();
    expect(stylesLine({ ...SHOE, color: null })).toBeNull();
  });

  it('une los nombres como en una frase', () => {
    expect(['Streetwear', 'Y2K', 'Blokecore'].map((_, index, all) => joinList(all.slice(0, index + 1)))).toEqual([
      'Streetwear',
      'Streetwear y Y2K',
      'Streetwear, Y2K y Blokecore',
    ]);
  });
});

describe('colores frecuentes', () => {
  it('son 12, sin repetir, y siempre están el elegido y el que tenía al abrir', () => {
    const custom = { name: 'Verde agua', hex: '#12AB9F' };
    const options = [null, custom, ...GARMENT_COLORS];
    for (const selected of options) {
      for (const opened of options) {
        const hexes = frequentColors(selected, opened).map((item) => item.hex);
        expect(new Set(hexes).size).toBe(FREQUENT_COUNT);
        expect(hexes).toHaveLength(FREQUENT_COUNT);
        for (const item of [selected, opened]) if (item) expect(hexes).toContain(item.hex);
      }
    }
  });
});
