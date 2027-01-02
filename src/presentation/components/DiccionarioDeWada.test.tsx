import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type TestInstance } from 'test-renderer';
import { darkPalette, lightPalette } from '../../core/theme/palettes';
import { contrastRatio } from '../../core/utils/color';
import type { Garment } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { explainOutfit, type WadaMatch } from '../../domain/services/outfitExplanation';
import { WADA_COLORES } from '../../domain/services/wadaColores';
import { garment } from '../../domain/testing/catorcePrendas';
import { savedOutfitDetail, savedOutfitView } from '../outfits/savedOutfitView';
import { DiccionarioDeWada } from './DiccionarioDeWada';
import { OutfitExplanationModal } from './OutfitExplanationModal';
import { HojaPorQue } from './saved/HojaPorQue';

// Las dos ventanas de "por qué" de verdad: la de Outfits y la de Guardados.
let mockNoche = false;
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => {
    const paletas = jest.requireActual('../../core/theme/palettes');
    return mockNoche ? { scheme: 'dark', colors: paletas.darkPalette } : { scheme: 'light', colors: paletas.lightPalette };
  },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));

const TITULO = 'Diccionario de Wada';
const remera = garment('remera', 'Remera', 'arriba', ['Negro'], { corte: 'regular' });
const pantalon = garment('pantalon', 'Pantalón', 'abajo', ['Gris claro'], { corte: 'straight' });
const rojas = garment('rojas', 'Zapatillas', 'calzado', ['Rojo'], { calzadoTipo: 'baja' });
const COINCIDE = [remera, pantalon, rojas];
const NO_COINCIDE = [remera, { ...pantalon, colorHex: remera.colorHex, colorName: remera.colorName }, rojas];
/** Coinciden los colores, pero campera técnica y pantalón de vestir son dos estilos. */
const CHOCAN = [
  { ...remera, name: 'Campera técnica', sporty: true, formalidad: 'deportivo' as const },
  { ...pantalon, name: 'Pantalón sastrero', classic: true, formalidad: 'clasico' as const },
  rojas,
];

let cerrar: () => Promise<void> = async () => undefined;
beforeEach(() => {
  mockNoche = false;
});
afterEach(() => cerrar());

async function dibujar(elemento: React.ReactElement) {
  const raiz = createRoot();
  cerrar = () => act(async () => raiz.unmount());
  await act(async () => raiz.render(elemento));
  const texto = (una: TestInstance): string => una.children.map((hijo) => (typeof hijo === 'string' ? hijo : texto(hijo))).join('');
  const [tira] = raiz.container.queryAll(({ props }) => props.accessibilityRole === 'image' && /^Combinación/.test(props.accessibilityLabel ?? ''));
  return {
    todo: texto(raiz.container),
    tira,
    titulos: raiz.container.queryAll(({ props }) => props.accessibilityRole === 'header').map(texto),
    cuadros: (tira?.children ?? []).map((cuadro) => StyleSheet.flatten((cuadro as TestInstance).props.style)),
  };
}

const deOutfits = (garments: Garment[], extra: Partial<Outfit> = {}) => {
  const outfit: Outfit = { id: 'x', garments, matchPercent: 90, title: 'Look', summary: '', description: '', explanation: explainOutfit(garments), ...extra };
  return dibujar(<OutfitExplanationModal outfit={outfit} onClose={() => undefined} />);
};
const vistaDe = (garments: Garment[], extra: Partial<SavedOutfit> = {}) =>
  savedOutfitView({ id: 'x', garmentIds: garments.map(({ id }) => id), styleId: null, ...extra }, new Map(garments.map((una) => [una.id, una])))!;
const deGuardados = (garments: Garment[], extra?: Partial<SavedOutfit>) =>
  dibujar(<HojaPorQue view={vistaDe(garments, extra)} visible onCerrar={() => undefined} />);
const PROPIO = { title: 'Para salir', propioDesde: '2026-01-01T00:00:00.000Z' };

describe('la sección', () => {
  const [CLARO, MEDIO, OSCURO, OTRO] = ['#FFEFAE', '#DA525D', '#051230', '#F48067'];
  const wada = (...colores: string[]): WadaMatch => ({ numero: 263, colores, texto: 'Tus colores se parecen a la combinación 263.' });
  const conBorde = (cuadros: { borderWidth?: unknown }[]) => cuadros.map(({ borderWidth }) => borderWidth !== undefined);

  it.each([
    [[CLARO, MEDIO], 'Combinación 263, dos colores'],
    [[CLARO, MEDIO, OSCURO], 'Combinación 263, tres colores'],
    [[CLARO, MEDIO, OSCURO, OTRO], 'Combinación 263, cuatro colores'],
  ])('%j: un cuadro igual por color, que se leen juntos', async (colores, etiqueta) => {
    const { tira, cuadros, todo, titulos } = await dibujar(<DiccionarioDeWada wada={wada(...colores)} />);
    expect(titulos).toEqual([TITULO]);
    expect(todo).toContain('Tus colores se parecen a la combinación 263.');
    expect(tira.props).toMatchObject({ accessible: true, accessibilityLabel: etiqueta });
    expect(cuadros.map(({ backgroundColor }) => backgroundColor)).toEqual(colores);
    expect(new Set(cuadros.map(({ width, height }) => `${width}×${height}`)).size).toBe(1);
    const { gap } = StyleSheet.flatten(tira.props.style);
    expect(4 * cuadros[0].width + 3 * gap).toBeLessThanOrEqual(375 - 2 * 20); // iPhone SE
  });

  it('de día llevan borde solo los muy claros; de noche, también los muy oscuros', async () => {
    const seccion = <DiccionarioDeWada wada={wada(CLARO, MEDIO, OSCURO)} />;
    expect(conBorde((await dibujar(seccion)).cuadros)).toEqual([true, false, false]);
    await cerrar();
    mockNoche = true;
    expect(conBorde((await dibujar(seccion)).cuadros)).toEqual([true, false, true]);
  });

  it.each([
    ['día', false, lightPalette],
    ['noche', true, darkPalette],
  ])('de %s ningún color del diccionario se pierde en el fondo', async (_, noche, { background }) => {
    mockNoche = noche;
    const { cuadros } = await dibujar(<DiccionarioDeWada wada={wada(...WADA_COLORES.map(([hex]) => hex))} />);
    expect(cuadros).toHaveLength(159);
    for (const { backgroundColor, borderColor } of cuadros) {
      expect(contrastRatio(borderColor ?? backgroundColor, background)).toBeGreaterThanOrEqual(borderColor ? 3 : 1.3);
    }
  });
});

describe.each([
  ['día', false],
  ['noche', true],
])('en las dos ventanas, de %s', (_, noche) => {
  beforeEach(() => {
    mockNoche = noche;
  });

  it('"Ver por qué": va justo después de la regla de color', async () => {
    const { ruleText, wada } = explainOutfit(COINCIDE);
    const { todo, tira, cuadros } = await deOutfits(COINCIDE, { lookFormality: 'Look casual' });
    expect(todo).toContain(`${ruleText}${TITULO}${wada!.texto}Estilo`);
    expect(tira.props.accessibilityLabel).toMatch(new RegExp(`^Combinación ${wada!.numero}, `));
    expect(cuadros.map(({ backgroundColor }) => backgroundColor)).toEqual(wada!.colores);
  });

  it.each([
    ['del mazo', {}],
    ['propio', PROPIO],
  ])('Guardados, uno %s: después del renglón de colores', async (__, extra) => {
    const { explanation } = savedOutfitDetail(vistaDe(COINCIDE, extra));
    const { todo, tira } = await deGuardados(COINCIDE, extra);
    expect(todo).toContain(`Colores${explanation.ruleName}${TITULO}${explanation.wada!.texto}`);
    expect(tira).toBeDefined();
  });
});

describe('no aparece nada', () => {
  it('si no coincide', async () => {
    expect(explainOutfit(NO_COINCIDE).wada).toBeNull();
    for (const ventana of [deOutfits, deGuardados]) {
      const { todo, tira } = await ventana(NO_COINCIDE);
      expect(todo).toMatch(/Por qué combina/);
      expect(todo).not.toMatch(/Wada/);
      expect(tira).toBeUndefined();
      await cerrar();
    }
  });

  it('si el look avisa "Ya no combina", aunque los colores coincidan', async () => {
    const detalle = savedOutfitDetail(vistaDe(CHOCAN));
    expect(detalle.conflict).toBeDefined();
    expect(detalle.explanation.wada).not.toBeNull();
    for (const ventana of [() => deGuardados(CHOCAN), () => deOutfits(CHOCAN, { conflict: detalle.conflict })]) {
      const { todo, tira } = await ventana();
      expect(todo).toContain('Ya no combina');
      expect(todo).not.toMatch(/Wada/);
      expect(tira).toBeUndefined();
      await cerrar();
    }
  });

  it('en uno propio con un aviso de color, aunque los colores coincidan', async () => {
    const fuertes = [
      garment('verde', 'Remera', 'arriba', ['Verde agua'], { corte: 'regular' }),
      garment('camel', 'Pantalón', 'abajo', ['Camel'], { corte: 'straight' }),
      rojas,
    ];
    expect(savedOutfitDetail(vistaDe(fuertes, PROPIO)).explanation.wada).not.toBeNull();
    const { todo, tira } = await deGuardados(fuertes, PROPIO);
    expect(todo).toContain('Dos colores fuertes. Si te gusta, va igual.');
    expect(todo).not.toMatch(/Wada/);
    expect(tira).toBeUndefined();
  });
});

it('en uno propio con un aviso que no es de color, la sección sigue', async () => {
  const { todo, tira } = await deGuardados(CHOCAN, PROPIO);
  expect(todo).toContain('Son dos estilos distintos. Si te gusta, va igual.');
  expect(todo).toContain(TITULO);
  expect(tira).toBeDefined();
});
