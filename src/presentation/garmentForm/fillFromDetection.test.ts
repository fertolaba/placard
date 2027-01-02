import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import { shoeType } from '../../domain/services/bottomHem';
import type { GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import { parseGarmentAnalysis } from '../../domain/services/garmentAnalysis';
import { evaluateOutfitCoherence, garmentFormality, stylesOf } from '../../domain/services/outfitCoherence';
import { affinity, homeStyle } from '../../domain/services/styleAffinity';
import { STYLE_REFERENCES } from '../../domain/services/styleCatalog';
import { tipoDeGarment } from '../../domain/services/tipoDePrenda';
import { fillFromDetection } from './fillFromDetection';
import { EMPTY_DRAFT, fieldsToSave, valuesOf, type DraftField, type GarmentDraft } from './garmentDraft';

/** Una respuesta completa de la IA para un calzado. */
const RESPUESTA = {
  esPrenda: true,
  tipo: 'Zapatillas',
  categoria: 'calzado',
  temporadas: ['verano', 'entretiempo', 'invierno'],
  calzado_tipo: 'baja',
  color_dominante: 'Negro',
  colores_secundarios: [{ color: 'Blanco', zona: 'detalle' }],
  estampado: 'logo',
  formalidad: 'casual',
  material: 'cuero',
  subtipo: 'zapatilla',
  marca: 'Nike',
  linea: 'SB Dunk Low',
  modelo_seguro: true,
};
const detectar = (cambios: object = {}): GarmentTypeDetection => parseGarmentAnalysis({ ...RESPUESTA, ...cambios })!;

const completar = (detection: GarmentTypeDetection, draft: GarmentDraft = EMPTY_DRAFT, cargados: readonly DraftField[] = []) =>
  fillFromDetection(draft, { detection, pixelColor: null }, null, (field) => !cargados.includes(field));

describe('nombre sugerido', () => {
  const nombreCon = (cambios: object) => completar(detectar(cambios)).draft.name;

  it('es el modelo, si la IA está segura', () => {
    expect(completar(detectar())).toMatchObject({ draft: { name: 'Nike SB Dunk Low' }, filled: expect.arrayContaining(['name']) });
  });

  it('si no está segura o no vino, es qué prenda es, como siempre', () => {
    expect(nombreCon({ modelo_seguro: false })).toBe('Zapatillas');
    expect(nombreCon({ linea: '' })).toBe('Zapatillas');
    expect(nombreCon({ marca: undefined, linea: undefined, modelo_seguro: undefined })).toBe('Zapatillas');
  });

  it('en otra prenda nunca es un modelo', () => {
    expect(nombreCon({ tipo: 'Campera', categoria: 'arriba' })).toBe('Campera');
  });

  it('no pisa el que escribió la persona', () => {
    const { draft, filled } = completar(detectar(), { ...EMPTY_DRAFT, name: 'Las de siempre' }, ['name']);
    expect(draft).toMatchObject({ name: 'Las de siempre', category: 'calzado', subtipo: 'zapatilla' });
    expect(filled).not.toContain('name');
  });

  it('si la persona cargó que no es calzado, el modelo no va', () => {
    expect(completar(detectar(), { ...EMPTY_DRAFT, category: 'arriba' }, ['category']).draft).toMatchObject({ name: 'Zapatillas', category: 'arriba' });
  });
});

describe('llamarse por el modelo no cambia cómo se combina', () => {
  const guardada = (draft: GarmentDraft): Garment => ({
    ...fieldsToSave(valuesOf(draft, null)!),
    id: draft.name,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
  });
  const ropa = (categoria: GarmentCategory, tipo: string, formalidad: string) =>
    guardada(completar(detectar({ tipo, categoria, manga: 'corta', formalidad, es_clasica: formalidad === 'clasico', subtipo: 'no_se_ve' })).draft);
  const ARRIBA = [ropa('arriba', 'Remera', 'casual'), ropa('arriba', 'Camisa', 'clasico'), ropa('arriba', 'Campera deportiva', 'deportivo')];
  const ABAJO = [ropa('abajo', 'Jean', 'casual'), ropa('abajo', 'Pantalón de vestir', 'clasico'), ropa('abajo', 'Jogger', 'deportivo')];
  const LOOKS = ARRIBA.flatMap((top) => ABAJO.map((bottom) => [top, bottom] as const));

  /** Todo lo que las reglas de outfits sacan de un calzado. */
  const loQueSeLee = (calzado: Garment) => ({
    tipo: tipoDeGarment(calzado),
    formalidad: garmentFormality(calzado),
    calzadoTipo: shoeType(calzado),
    estilos: stylesOf(calzado).map(({ id }) => id),
    estiloPrincipal: homeStyle(calzado, STYLE_REFERENCES)?.id,
    afinidad: STYLE_REFERENCES.map((reference) => affinity(calzado, reference)),
    looks: LOOKS.map(([top, bottom]) => {
      const { score, hardConflict, sharedStyles } = evaluateOutfitCoherence(top, bottom, calzado);
      return { score, hardConflict, sharedStyles };
    }),
  });

  const ZAPATILLA = { tipo: 'Zapatillas', subtipo: 'zapatilla' };
  const BORCEGO = { tipo: 'Borcegos', subtipo: 'borcego', calzado_tipo: 'botita' };
  const DE_VESTIR = { calzado_tipo: 'baja', formalidad: 'clasico', es_clasica: true };

  it.each([
    ['Nike', 'SB Dunk Low', ZAPATILLA],
    ['Asics', 'Gel-1130', { ...ZAPATILLA, calzado_tipo: 'gruesa' }],
    ['Converse', 'Chuck 70', { ...ZAPATILLA, calzado_tipo: 'alta', material: 'lona' }],
    ['New Balance', '990v6', ZAPATILLA],
    ['Salomon', 'XT-6', { ...ZAPATILLA, formalidad: 'deportivo', material: 'tecnico' }],
    ['Balenciaga', 'Track', { ...ZAPATILLA, calzado_tipo: 'gruesa' }],
    ['Adidas', 'Track Training', ZAPATILLA],
    ['Nike', 'Mercurial Vapor', { tipo: 'Botines de fútbol', subtipo: 'botin', formalidad: 'deportivo', es_deportiva: true }],
    ['Timberland', '6-Inch Boot', BORCEGO],
    ['Dr. Martens', '1460', BORCEGO],
    ['UGG', 'Classic Mini', { tipo: 'Botas', subtipo: 'bota', calzado_tipo: 'botita', material: 'gamuza' }],
    ['Dr. Martens', '1461 Oxford', { tipo: 'Zapatos', subtipo: 'zapato', ...DE_VESTIR }],
    ['Polo Ralph Lauren', 'Penny Loafer', { tipo: 'Mocasines', subtipo: 'mocasin', ...DE_VESTIR }],
    ['Birkenstock', 'Arizona', { tipo: 'Sandalias', subtipo: 'sandalia', temporadas: ['verano'] }],
  ])('%s %s', (marca, linea, datos) => {
    const conModelo = guardada(completar(detectar({ ...datos, marca, linea })).draft);
    const sinModelo = guardada(completar(detectar({ ...datos, marca, linea, modelo_seguro: false })).draft);
    expect(conModelo.name).toBe(`${marca} ${linea}`);
    expect(sinModelo.name).toBe(datos.tipo);
    expect(loQueSeLee(conModelo)).toEqual(loQueSeLee(sinModelo));
  });
});
