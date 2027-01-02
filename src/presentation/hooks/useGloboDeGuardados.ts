import { useTheme } from '../theme/ThemeProvider';
import { useGuardadosVivos } from './useGuardadosVivos';

/** Con tres cifras no entra en el lugar del ícono: se ensancha hacia afuera. */
const ANCHO = { minWidth: 36, end: -10 };

/** El globito de la pestaña Guardados, con el mismo número que muestra esa pantalla. Sin guardados, o si todavía no se sabe, no está. */
export function useGloboDeGuardados() {
  const { colors } = useTheme();
  const { total } = useGuardadosVivos();
  return {
    tabBarBadge: total || undefined,
    tabBarBadgeStyle: { backgroundColor: colors.primary, color: colors.onPrimary, ...(total && total > 99 ? ANCHO : null) },
    // VoiceOver no lee el globito.
    tabBarAccessibilityLabel: total ? `Guardados, ${total} ${total === 1 ? 'outfit guardado' : 'outfits guardados'}` : 'Guardados',
  };
}
