import { DAY_TOKENS, NIGHT_TOKENS } from '../../core/theme/palettes';

/**
 * Colores de los toasts: una superficie invertida (oscura de día, clara de noche) que se distingue de la pantalla.
 * Todo sale de los tokens del tema: el fondo es el texto del modo actual, el mensaje es su fondo y la acción usa el
 * acento del modo opuesto, que es el que se lee sobre esa superficie.
 */
export function toastColors(scheme: 'light' | 'dark') {
  const tokens = scheme === 'dark' ? NIGHT_TOKENS : DAY_TOKENS;
  const inverse = scheme === 'dark' ? DAY_TOKENS : NIGHT_TOKENS;
  return { background: tokens.text, text: tokens.body, action: inverse.accent };
}
