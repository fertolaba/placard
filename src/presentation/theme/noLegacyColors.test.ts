import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { contrastRatio } from '../../core/utils/color';
import { darkPalette, lightPalette, type Palette } from '../../core/theme/palettes';
import { ESTILOS_VISUALES } from '../outfits/estilosVisuales';
import { PAPER } from '../outfits/outfitsTheme';

jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
jest.mock('./ThemeProvider', () => ({ useTheme: () => ({ scheme: 'light' }) }));

const ROOT = join(__dirname, '..', '..', '..');
const SCANNED = [join(ROOT, 'src', 'presentation'), join(ROOT, 'src', 'app')];

/** Colores del diseño viejo (azul de iOS, grises y negro de fondo). Todo sale de useTheme()/makeStyles. */
const LEGACY: readonly { name: string; pattern: RegExp }[] = [
  { name: 'azul iOS #0A84FF', pattern: /#0A84FF\b/i },
  { name: 'azul iOS #007AFF', pattern: /#007AFF\b/i },
  { name: 'azul de la paleta vieja', pattern: /#(0A60D6|005FCC|0A6CE0|5AA9FF)\b/i },
  { name: 'gris iOS #1C1C1E', pattern: /#1C1C1E\b/i },
  { name: 'fondo negro', pattern: /backgroundColor:\s*['"](#000|#000000|black)['"]/i },
  { name: 'paleta fija vieja', pattern: /core\/theme\/colors['"]/ },
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('colores del diseño viejo', () => {
  it('no aparecen en src/presentation ni en src/app', () => {
    const hits = SCANNED.flatMap(sourceFiles).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, index) =>
          LEGACY.filter(({ pattern }) => pattern.test(line)).map(({ name }) => `${relative(ROOT, file)}:${index + 1} (${name})`),
        ),
    );
    expect(hits).toEqual([]);
  });
});

// [texto, fondo] que se ven en las tarjetas y pantallas
const PAIRS: readonly [keyof Palette, keyof Palette][] = [
  ['text', 'background'],
  ['textMuted', 'background'],
  ['text', 'surface'],
  ['textMuted', 'surface'],
  ['sub2', 'surface'],
  ['sub2', 'background'],
  ['link', 'background'],
  ['link', 'surface'],
  ['link', 'primaryFill'],
  ['textMuted', 'fillMuted'],
  ['onPrimary', 'primary'], // también "La mejor", sobre el lienzo
  ['tabActive', 'tabBar'],
  ['sub2', 'tabBar'],
  ['danger', 'background'],
  ['text', 'line'], // "Buscando sus mejores looks…", sobre la tarjeta en espera
  ['text', 'soft'], // el menú de una foto, al tocar una opción
  ['danger', 'surface'], // "Borrar foto", en ese menú
  ['danger', 'soft'],
  ['textMuted', 'tabBar'],
  ['successText', 'successSoft'], // "Casi igual", en Recreá este look
  ['chipFg', 'soft'], // "Parecida"
  ['lienzoTexto', 'lienzo'], // "Armá tu outfit"
  ['lienzo', 'lienzoTexto'], // "Otra idea", al arrastrar la carta del mazo
  ['lienzoSub', 'lienzo'], // "Sin calzado", y también el candado abierto y los punteados
];

// [trazo, fondo] que no son texto: para gráficos alcanza 3:1
const GRAPHIC_PAIRS: readonly [keyof Palette, keyof Palette][] = [
  ['sub2', 'soft'], // punteado de las prendas faltantes, en Perfil
  ['photoCellDash', 'photoCell'], // punteado de las prendas sin foto en el collage de Guardados
  ['primary', 'background'], // el borde de la prenda elegida, en la hoja para cambiarla, y el de la miniatura elegida
  ['primary', 'tabBar'], // el globito de Guardados
  ['primary', 'lienzoPrimarySuave'], // el corazón de un look ya guardado
  ['primary', 'lienzo'], // el candado de una fila fijada, en "Armá tu outfit"; el borde de la miniatura elegida y "La mejor"
];

describe.each([
  ['noche', darkPalette],
  ['día', lightPalette],
])('paleta %s', (_, palette) => {
  it.each(PAIRS)('%s se lee sobre %s', (foreground, background) => {
    expect(contrastRatio(palette[foreground], palette[background])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(GRAPHIC_PAIRS)('%s se ve sobre %s', (foreground, background) => {
    expect(contrastRatio(palette[foreground], palette[background])).toBeGreaterThanOrEqual(3);
  });
});

describe('el lienzo de "Armá tu outfit"', () => {
  it('es el mismo de día y de noche, con todo lo que va encima', () => {
    const lienzo = (Object.keys(lightPalette) as (keyof Palette)[]).filter((token) => token.startsWith('lienzo'));
    expect(lienzo).toContain('lienzo');
    for (const token of lienzo) expect([token, darkPalette[token]]).toEqual([token, lightPalette[token]]);
  });

  it('los textos de la carta del mazo se leen encima', () => {
    for (const color of [PAPER.text, PAPER.sub]) expect(contrastRatio(color, lightPalette.lienzo)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(Object.entries(ESTILOS_VISUALES))('en el papel de %s se leen los textos y se ven el borde de la miniatura elegida y los hilos', (_, { papel }) => {
    for (const color of [PAPER.text, PAPER.sub]) expect(contrastRatio(color, papel)).toBeGreaterThanOrEqual(4.5);
    for (const color of [lightPalette.primary, lightPalette.lienzoSub]) expect(contrastRatio(color, papel)).toBeGreaterThanOrEqual(3);
  });

  it('es casi blanco: donde las fotos no se pueden fundir, su fondo blanco apenas se nota', () => {
    expect(contrastRatio('#FFFFFF', lightPalette.lienzo)).toBeLessThan(1.05);
  });
});
