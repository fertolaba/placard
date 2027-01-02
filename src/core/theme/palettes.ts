/**
 * Única fuente de colores de la app: la paleta cálida que nació en Outfits, en modo noche y día.
 * Las pantallas los toman con useTheme() / makeStyles; no se escriben colores sueltos en src/presentation.
 */
export interface ThemeTokens {
  body: string; // fondo de las pantallas
  text: string;
  sub: string; // texto secundario
  sub2: string; // texto terciario
  accent: string; // acento cálido: links, pestaña activa, anillos
  card: string;
  cardBorder: string;
  line: string;
  soft: string; // superficie suave: pistas de controles, chips sin elegir
  tabBar: string;
  primary: string; // relleno de botones y elementos elegidos
  onPrimary: string;
  tabActive: string;
  chipFg: string;
  xButton: string;
  info: string;
  avatarBorder: string;
  danger: string;
  switchOff: string;
  // Fondos lisos detrás de la ropa: reemplazan a los degradés por look o por estilo.
  photoSurface: string; // zona de fotos de las tarjetas de estilo: cálida, apenas distinta de card
  photoCell: string; // cada celda del collage de Guardados: el fondo claro de las tarjetas de Pilchapp (card de día)
  photoCellDash: string; // punteado de la silueta de una prenda sin foto sobre photoCell
  // El mazo de Outfits. De noche los bordes son más oscuros que la carta, y de día más tostados.
  mazoBorde1: string; // el de la carta siguiente
  mazoBorde2: string; // el de más atrás
  cartaSombra: string; // boxShadow de la carta
  // "Armá tu outfit": el lienzo es claro en los dos modos, así que lo que va encima tampoco cambia.
  lienzo: string; // casi blanco: en Android 9 o menos las fotos no se funden, y el rectángulo blanco apenas se nota
  lienzoTexto: string;
  lienzoSub: string; // "Sin calzado", el candado abierto y los punteados
  lienzoLinea: string; // bordes suaves: no llega a 3:1, no alcanza para algo que haya que ver
}

const LIENZO = { lienzo: '#FFFBF6', lienzoTexto: '#2B1810', lienzoSub: '#6E5446', lienzoLinea: '#DDC4AA' } as const;

export const NIGHT_TOKENS: ThemeTokens = {
  body: '#1A1210',
  text: '#FFF4EA',
  sub: '#C9B3A4',
  sub2: '#A68F80',
  accent: '#F0CFA3',
  card: '#2A1D18',
  cardBorder: '#3D2B24',
  line: '#5A4236',
  soft: '#3A2A22',
  tabBar: '#140D0B',
  primary: '#C8432B',
  onPrimary: '#FFFFFF',
  tabActive: '#F0CFA3',
  chipFg: '#E9D4C4',
  xButton: '#E8B7A5',
  info: '#F0CFA3',
  avatarBorder: '#F0CFA3',
  danger: '#F2705F',
  switchOff: '#4A352B',
  photoSurface: '#382820', // apenas más clara que card
  photoCell: '#FFFFFF', // claro también de noche: la foto se ve como en Pilchapp de día
  photoCellDash: '#7A6455',
  mazoBorde1: '#5A4236',
  mazoBorde2: '#3D2B24',
  cartaSombra: '0px 12px 28px rgba(0,0,0,0.45)',
  ...LIENZO,
};

export const DAY_TOKENS: ThemeTokens = {
  body: '#FBF3E8',
  text: '#2B1810',
  sub: '#6E5446',
  sub2: '#7A6455',
  accent: '#A8432A',
  card: '#FFFFFF',
  cardBorder: '#EBD9C4',
  line: '#DDC4AA',
  soft: '#F3E4D2',
  tabBar: '#FFF9F1',
  primary: '#C8432B',
  onPrimary: '#FFFFFF',
  tabActive: '#C8432B',
  chipFg: '#5A3A2A',
  xButton: '#8A3B20',
  info: '#8A5A20',
  avatarBorder: '#C8432B',
  danger: '#B3261E',
  switchOff: '#D9C6B2',
  photoSurface: '#F7EDE1', // card ya es blanco: un crema apenas más cálido, para que la zona de fotos se distinga
  photoCell: '#FFFFFF', // = card
  photoCellDash: '#7A6455', // = sub2
  mazoBorde1: '#EBD9C4',
  mazoBorde2: '#DDC4AA',
  cartaSombra: '0px 10px 24px rgba(43,24,16,0.12)',
  ...LIENZO,
};

/** Los tokens más los nombres que ya usaban las pantallas, todos derivados de los tokens. */
export interface Palette extends ThemeTokens {
  background: string; // = body
  surface: string; // = card
  textMuted: string; // = sub
  link: string; // = accent, para texto e íconos
  primaryFill: string; // fondo de botones tintados y chips elegidos (= soft)
  fillMuted: string; // pista de controles segmentados y chips (= soft)
  successText: string;
  successFill: string;
  successSoft: string; // fondo liso para successText: sobre body, con successFill (translúcido) no llega a 4.5:1
  swatchBorder: string; // borde fino de prendas y puntos de color
}

function paletteFrom(tokens: ThemeTokens, extra: Pick<Palette, 'successText' | 'successFill' | 'successSoft' | 'swatchBorder'>): Palette {
  return {
    ...tokens,
    background: tokens.body,
    surface: tokens.card,
    textMuted: tokens.sub,
    link: tokens.accent,
    primaryFill: tokens.soft,
    fillMuted: tokens.soft,
    ...extra,
  };
}

export const lightPalette: Palette = paletteFrom(DAY_TOKENS, {
  successText: '#1E7A35',
  successFill: 'rgba(52,199,89,0.15)',
  successSoft: '#E4F2E2',
  swatchBorder: 'rgba(0,0,0,0.12)',
});

export const darkPalette: Palette = paletteFrom(NIGHT_TOKENS, {
  successText: '#32D74B',
  successFill: 'rgba(50,215,75,0.20)',
  successSoft: '#1E3A24',
  swatchBorder: 'rgba(255,255,255,0.18)',
});

/** El visor de fotos a pantalla completa es oscuro en los dos modos. */
export const PHOTO_VIEWER_BACKGROUND = NIGHT_TOKENS.tabBar;

/**
 * Texto e íconos arriba de una foto: atrás puede haber cualquier color, así que van claros sobre un fondo oscuro
 * translúcido, en los dos modos.
 */
export const ON_PHOTO = NIGHT_TOKENS.text;
export const PHOTO_SCRIM = `${NIGHT_TOKENS.body}B8`; // 72 % de opacidad
