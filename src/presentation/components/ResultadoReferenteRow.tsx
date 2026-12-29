import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ResultadoReferente } from '../../domain/entities/Referente';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';
import { initials } from '../../core/utils/initials';
import { ReferenteAvatar } from './ReferenteAvatar';

interface Props {
  resultado: ResultadoReferente;
  first: boolean;
  last: boolean;
  onPress: (resultado: ResultadoReferente) => void;
}

/** Una persona del buscador, con el mismo aspecto que las filas de Referentes (ReferenteRow). */
export const ResultadoReferenteRow = memo(function ResultadoReferenteRow({ resultado, first, last, onPress }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { id, nombre, fotoUrl } = resultado;
  const ocupacion = resultado.ocupacion.charAt(0).toUpperCase() + resultado.ocupacion.slice(1);
  return (
    <Pressable
      onPress={() => onPress(resultado)}
      accessibilityRole="button"
      accessibilityLabel={ocupacion ? `${nombre}. ${ocupacion}` : nombre}
      accessibilityHint="Abre la ficha de su estilo"
      style={({ pressed }) => [styles.row, first && styles.first, last && styles.last, !first && styles.separator, pressed && styles.pressed]}
    >
      <ReferenteAvatar referenteId={id} iniciales={initials(nombre)} color={colors.soft} foto={fotoUrl} size={48} />
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {nombre}
        </Text>
        {ocupacion ? (
          <Text style={styles.occupation} numberOfLines={2}>
            {ocupacion}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
});

const useStyles = makeStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 20,
    padding: 12,
    backgroundColor: colors.surface,
  },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  separator: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.swatchBorder },
  pressed: { opacity: 0.7 },
  info: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  occupation: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
}));
