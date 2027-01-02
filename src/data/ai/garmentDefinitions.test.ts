import { GARMENT_CATEGORIES, GARMENT_SUBTIPOS, MATERIALES, ZONAS_DE_COLOR } from '../../domain/entities/Garment';
import { GROSORES } from '../../domain/services/climaPorTela';
import { CROPPED_EN_DUDA_HASTA, CROPPED_HASTA } from '../../domain/services/garmentAnalysis';
import {
  GARMENT_CUT_DEFINITIONS,
  GARMENT_GROSOR_DEFINITIONS,
  GARMENT_MATERIAL_DEFINITIONS,
  GARMENT_SIN_CUERPO_DEFINITIONS,
  GARMENT_SUBTIPO_DEFINITIONS,
  GARMENT_ZONA_DE_COLOR_DEFINITIONS,
} from './garmentDefinitions';

/** Los valores que explica un bloque, en orden. Las líneas con más sangría son aclaraciones. */
const valoresDe = (definiciones: string) => [...definiciones.matchAll(/^ {2}- "([^"]+)": \S/gm)].map(([, valor]) => valor);
const lineaDe = (definiciones: string, valor: string) => definiciones.split('\n').find((linea) => linea.startsWith(`  - "${valor}": `));

describe('definiciones de tela y subtipo', () => {
  it('explican cada valor del dominio una sola vez, y ninguno de más', () => {
    expect(valoresDe(GARMENT_MATERIAL_DEFINITIONS)).toEqual(MATERIALES);
    for (const category of GARMENT_CATEGORIES) expect(valoresDe(GARMENT_SUBTIPO_DEFINITIONS[category])).toEqual(GARMENT_SUBTIPOS[category]);
  });

  it('solo nombran valores que existen', () => {
    const existentes: string[] = [...MATERIALES, ...Object.values(GARMENT_SUBTIPOS).flat(), 'no_se_ve'];
    const nombrados = [GARMENT_MATERIAL_DEFINITIONS, ...Object.values(GARMENT_SUBTIPO_DEFINITIONS)].join('\n').matchAll(/"([^"]+)"/g);
    for (const [, valor] of nombrados) expect(existentes).toContain(valor);
  });

  it('separan el cuero negro del técnico negro, y la frisa', () => {
    expect(lineaDe(GARMENT_MATERIAL_DEFINITIONS, 'cuero')).toMatch(/símil.*brillo.*arrugas marcadas/);
    expect(lineaDe(GARMENT_MATERIAL_DEFINITIONS, 'tecnico')).toMatch(/nylon o poliéster deportivo.*Liso y parejo.*brillo.*costuras selladas/);
    expect(lineaDe(GARMENT_MATERIAL_DEFINITIONS, 'frisa')).toMatch(/Gruesa y opaca/);
    expect(GARMENT_MATERIAL_DEFINITIONS).toContain('Una campera negra no es de cuero por ser negra');
  });

  it('"punto" es solo lo que se ve tejido, y una remera común es de algodón', () => {
    expect(lineaDe(GARMENT_MATERIAL_DEFINITIONS, 'punto')).toMatch(/SOLO si el tejido se ve a simple vista.*chomba tejida/);
    expect(lineaDe(GARMENT_MATERIAL_DEFINITIONS, 'algodon')).toMatch(/Una remera común va acá/);
    expect(lineaDe(GARMENT_MATERIAL_DEFINITIONS, 'frisa')).toMatch(/interior afelpado/);
    expect(GARMENT_MATERIAL_DEFINITIONS).toContain('- "punto" o "algodon":');
  });

  it('explican cada grosor, y en lo técnico "gruesa" es solo lo acolchado', () => {
    expect(valoresDe(GARMENT_GROSOR_DEFINITIONS)).toEqual(GROSORES);
    expect(GARMENT_GROSOR_DEFINITIONS).toMatch(/"tecnico", "gruesa" es SOLO para lo acolchado/);
    expect(GARMENT_GROSOR_DEFINITIONS).toContain('"no_se_ve"');
  });
});

describe('definiciones de la zona de un color y del largo sin cuerpo', () => {
  it('explican cada zona, con los casos que se confundían', () => {
    expect(valoresDe(GARMENT_ZONA_DE_COLOR_DEFINITIONS)).toEqual(ZONAS_DE_COLOR);
    expect(GARMENT_ZONA_DE_COLOR_DEFINITIONS).toMatch(/remera verde con letras rojas y azules, el rojo y el azul son "detalle"/);
    expect(GARMENT_ZONA_DE_COLOR_DEFINITIONS).toMatch(/Jordan 1, el rojo es "grande"/);
    expect(GARMENT_ZONA_DE_COLOR_DEFINITIONS).toMatch(/verde agua con toques naranjas y rojos, el naranja y el rojo son "detalle"/);
  });

  it('los límites de cropped son los del dominio, y no están en la definición que usa la función de los referentes', () => {
    expect(GARMENT_SIN_CUERPO_DEFINITIONS).toContain(`hasta ${CROPPED_HASTA} y con el ruedo recto`);
    expect(GARMENT_SIN_CUERPO_DEFINITIONS).toContain(`Más de ${CROPPED_EN_DUDA_HASTA}, no es "cropped"`);
    expect(GARMENT_CUT_DEFINITIONS).not.toMatch(/sin cuerpo|proporci[oó]n|\d\.\d/);
  });
});
