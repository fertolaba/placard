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
  onPressIn?: () => void;
  onPress: (resultado: ResultadoReferente) => void;
  onQuitar?: (id: string) => void; // solo los recientes: una "x" en lugar de la flecha
}

/** Una persona del buscador, con el mismo aspecto que las filas de Referentes (ReferenteRow). */
export const ResultadoReferenteRow = memo(function ResultadoReferenteRow({ resultado, first, last, onPressIn, onPress, onQuitar }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { id, nombre, fotoUrl } = resultado;
  const ocupacion = resultado.ocupacion.charAt(0).toUpperCase() + resultado.ocupacion.slice(1);
  return (
    // La "x" va al lado y no adentro del botón que abre la ficha: VoiceOver llega a los dos por separado.
    <View style={[styles.row, first && styles.first, last && styles.last, !first && styles.separator]}>
      <Pressable
        onPressIn={onPressIn}
        onPress={() => onPress(resultado)}
        accessibilityRole="button"
        accessibilityLabel={ocupacion ? `${nombre}. ${ocupacion}` : nombre}
        accessibilityHint="Abre la ficha de su estilo"
        style={({ pressed }) => [styles.main, onQuitar && styles.mainConQuitar, pressed && styles.pressed]}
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
        {onQuitar ? null : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
      </Pressable>
      {onQuitar ? (
        <Pressable
          onPress={() => onQuitar(id)}
          accessibilityRole="button"
          accessibilityLabel={`Quitar a ${nombre} de recientes`}
          style={({ pressed }) => [styles.quitar, pressed && styles.pressed]}
        >
          <Ionicons name="close" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
});

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', marginHorizontal: 20, backgroundColor: colors.surface },
  first: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  last: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  separator: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.swatchBorder },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  mainConQuitar: { paddingRight: 0 }, // el margen ya lo da el área de la "x"
  quitar: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, // y todo el alto de la fila
  pressed: { opacity: 0.7 },
  info: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  occupation: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
}));
