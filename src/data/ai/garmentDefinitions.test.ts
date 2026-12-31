import { GARMENT_CATEGORIES, GARMENT_SUBTIPOS, MATERIALES } from '../../domain/entities/Garment';
import { GARMENT_MATERIAL_DEFINITIONS, GARMENT_SUBTIPO_DEFINITIONS } from './garmentDefinitions';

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
    expect(lineaDe(GARMENT_MATERIAL_DEFINITIONS, 'tecnico')).toMatch(/nylon o poliéster deportivo.*Liso, parejo y mate.*costuras selladas/);
    expect(lineaDe(GARMENT_MATERIAL_DEFINITIONS, 'frisa')).toMatch(/Gruesa y opaca/);
    expect(GARMENT_MATERIAL_DEFINITIONS).toContain('Una campera negra no es de cuero por ser negra');
  });
});
