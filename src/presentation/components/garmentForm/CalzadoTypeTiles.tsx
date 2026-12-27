import { StyleSheet, View } from 'react-native';
import { CALZADO_TIPO_LABELS, CALZADO_TIPOS, type CalzadoTipo } from '../../../domain/entities/Garment';
import { CALZADO_SHAPES } from '../../outfits/silhouetteShapes';
import { useTheme } from '../../theme/ThemeProvider';
import { ShapeOutline } from '../outfits/GarmentSilhouettes';
import { ChoiceCard } from './ChoiceCard';

const EXAMPLES: Record<CalzadoTipo, string> = {
  baja: 'Dunk, Samba, AF1',
  gruesa: 'Chunky, plataforma',
  alta: 'Jordan 1, Dunk High',
  botita: 'Timberland, borcego',
};

const ROWS = [CALZADO_TIPOS.slice(0, 2), CALZADO_TIPOS.slice(2)];
const OUTLINE_SCALE = 1.2; // sobre el tamaño base de cada silueta: la más ancha queda en 77
const OUTLINE_AREA = Math.ceil(Math.max(...CALZADO_TIPOS.map((tipo) => CALZADO_SHAPES[tipo].h)) * OUTLINE_SCALE);

interface Props {
  value: CalzadoTipo | undefined;
  onChange: (value: CalzadoTipo | undefined) => void;
}

/** Tipo de calzado, con una silueta por opción. Es opcional: tocar la elegida la quita. */
export function CalzadoTypeTiles({ value, onChange }: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.grid} role="group" accessibilityLabel="Tipo de calzado">
      {ROWS.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map((tipo) => {
            const selected = tipo === value;
            const shape = CALZADO_SHAPES[tipo];
            return (
              <ChoiceCard
                key={tipo}
                label={CALZADO_TIPO_LABELS[tipo]}
                detail={EXAMPLES[tipo]}
                selected={selected}
                onPress={() => onChange(selected ? undefined : tipo)}
                style={styles.tile}
              >
                <View style={styles.outline}>
                  <ShapeOutline
                    shape={shape}
                    color={selected ? colors.link : colors.textMuted}
                    width={shape.w * OUTLINE_SCALE}
                    height={shape.h * OUTLINE_SCALE}
                  />
                </View>
              </ChoiceCard>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1 },
  outline: { height: OUTLINE_AREA, justifyContent: 'flex-end' }, // apoyadas en la misma línea, por la suela
});
