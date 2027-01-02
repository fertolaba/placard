import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Outfit } from '../../domain/entities/Outfit';
import { hexToRgb, rgbToLab } from '../../domain/services/colorDetection';
import type { WadaMatch } from '../../domain/services/outfitExplanation';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

/** Luz de CIELAB, de 0 a 100: desde acá un color se pierde en el fondo de día. */
export const LUZ_MUY_CLARA = 85;
/** Y por debajo de esto, en el de noche. */
export const LUZ_MUY_OSCURA = 22;

const EN_PALABRAS: Record<number, string> = { 2: 'dos', 3: 'tres', 4: 'cuatro' };

/**
 * La coincidencia que se muestra en los dos "por qué"; null si no hay, si el look dice "Ya no combina" o si muestra cualquier otro
 * aviso de color (`avisaDeColor`): las dos cosas juntas se contradicen.
 */
export const wadaDelLook = ({ conflict, explanation }: Pick<Outfit, 'conflict' | 'explanation'>, avisaDeColor = false): WadaMatch | null =>
  conflict || avisaDeColor ? null : explanation.wada;

/** "Diccionario de Wada": los colores de la combinación a la que se parece el look, y la frase que lo cuenta. */
export function DiccionarioDeWada({ wada, style }: { wada: WadaMatch; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  const { scheme } = useTheme();
  const { numero, colores, texto } = wada;

  const conBorde = (hex: string) => {
    const [luz] = rgbToLab(...hexToRgb(hex));
    return luz >= LUZ_MUY_CLARA || (scheme === 'dark' && luz <= LUZ_MUY_OSCURA);
  };

  return (
    <View style={style}>
      <Text style={styles.titulo} accessibilityRole="header">
        Diccionario de Wada
      </Text>
      <View style={styles.tira} accessible accessibilityRole="image" accessibilityLabel={`Combinación ${numero}, ${EN_PALABRAS[colores.length]} colores`}>
        {colores.map((hex) => (
          <View key={hex} style={[styles.cuadro, { backgroundColor: hex }, conBorde(hex) && styles.borde]} />
        ))}
      </View>
      <Text style={styles.texto}>{texto}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  titulo: { fontSize: 13, color: colors.textMuted, textTransform: 'uppercase' },
  tira: { flexDirection: 'row', gap: 8, marginTop: 10 },
  cuadro: { width: 56, height: 56, borderRadius: 12 }, // cuatro ocupan 248: entran en un iPhone SE
  borde: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.sub2 }, // swatchBorder casi no se ve contra el fondo
  texto: { fontSize: 15, lineHeight: 21, color: colors.text, marginTop: 10 },
}));
