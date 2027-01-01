import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { BarraDeAvance } from '../profile/BarraDeAvance';
import { BotonDeTarea, type BotonDeTareaProps } from '../profile/BotonDeTarea';

interface Props {
  icono: ComponentProps<typeof Ionicons>['name'];
  titulo: string;
  detalle: string;
  avance: { van: number; total: number } | null;
  boton: BotonDeTareaProps | null;
}

/** Lo que se ve en el medio de la pantalla cuando no hay nada para elegir: por cuál va, cómo terminó o qué falló. */
export function MensajeDeCalzado({ icono, titulo, detalle, avance, boton }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    // Con letra grande no entra todo en un iPhone chico: se desliza.
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.contenido, { paddingBottom: insets.bottom + ALTO_DE_LA_BARRA }]}
      alwaysBounceVertical={false}
    >
      <View style={styles.redondel}>
        <Ionicons name={icono} size={34} color={colors.link} />
      </View>
      <Text style={styles.titulo} accessibilityRole="header" accessibilityLiveRegion="polite">
        {titulo}
      </Text>
      {avance ? <BarraDeAvance {...avance} /> : null}
      {detalle ? <Text style={styles.detalle}>{detalle}</Text> : null}
      {boton ? (
        <View style={styles.boton}>
          <BotonDeTarea {...boton} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const ALTO_DE_LA_BARRA = 48; // la de "Atrás": con el mismo aire abajo, queda en el medio de la pantalla
const REDONDEL = 76;

const useStyles = makeStyles((colors) => ({
  scroll: { flex: 1 },
  contenido: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingTop: 16,
    paddingHorizontal: 28,
  },
  redondel: {
    width: REDONDEL,
    height: REDONDEL,
    borderRadius: REDONDEL / 2,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryFill,
  },
  titulo: { fontSize: 24, lineHeight: 30, fontWeight: '700', color: colors.text, textAlign: 'center' },
  detalle: { fontSize: 15, lineHeight: 21, color: colors.textMuted, textAlign: 'center' },
  boton: { marginTop: 8 },
}));
