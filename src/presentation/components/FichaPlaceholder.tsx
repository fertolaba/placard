import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { usePulso } from '../hooks/usePulso';
import { BUSCANDO_LOOKS } from '../referentes/mensajes';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';
import { initials } from '../../core/utils/initials';
import { LooksEnEspera } from './looks/LookEnEspera';
import { ReferenteHero } from './ReferenteHero';

const SIDE_PADDING = 20; // como en ReferenteDetailScreen
const ESPERA_LARGA_MS = 12_000;
const ARMANDO = 'Armando su estilo…';
const ESPERA_LARGA = 'Seguimos en eso. Puede tardar hasta un minuto.';

interface Props {
  referenteId: string;
  nombre: string; // vacío si se entró por un link y todavía no se sabe
  foto: string | null;
  conLooks: boolean; // false si la ficha no va a tener esa sección
}

/** La forma de la ficha mientras se arma. La foto y el nombre, que ya se saben, se ven desde el principio. */
export function FichaPlaceholder({ referenteId, nombre, foto, conLooks }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const pulso = usePulso();

  const [esperaLarga, setEsperaLarga] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setEsperaLarga(true), ESPERA_LARGA_MS);
    return () => clearTimeout(timer);
  }, []);
  const mensaje = esperaLarga ? ESPERA_LARGA : ARMANDO;
  // Los dibujos no se leen: los looks se nombran acá, una sola vez.
  const [alEntrar] = useState(conLooks ? `${ARMANDO} ${BUSCANDO_LOOKS}` : ARMANDO);
  useAnnouncement(esperaLarga ? ESPERA_LARGA : alEntrar);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ReferenteHero
        referenteId={referenteId}
        nombre={nombre}
        iniciales={nombre === '' ? '' : initials(nombre)}
        color={colors.soft}
        foto={foto}
      >
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {mensaje}
        </Text>
      </ReferenteHero>

      {/* Todo con la misma animación: son dibujos, y lo único que se lee ya se anunció. */}
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {conLooks ? (
          <>
            <Animated.View style={[styles.bar, styles.title, styles.looksTitle, pulso]} />
            <LooksEnEspera sidePadding={SIDE_PADDING} pulso={pulso} />
          </>
        ) : null}
        <Animated.View style={pulso}>
          <View style={[styles.bar, styles.title]} />
          <View style={styles.group}>
            {[0, 1, 2].map((row) => (
              <View key={row} style={[styles.row, row > 0 && styles.separator]}>
                <View style={[styles.bar, styles.rowTitle]} />
                <View style={[styles.bar, styles.rowDetail]} />
              </View>
            ))}
          </View>
          <View style={[styles.bar, styles.title]} />
          <View style={styles.grid}>
            <View style={styles.garment} />
            <View style={styles.garment} />
          </View>
        </Animated.View>
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  // Mismos márgenes que ReferenteDetailScreen.
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: SIDE_PADDING, paddingBottom: 24 },
  message: { fontSize: 15, color: colors.textMuted, textAlign: 'center' },
  bar: { height: 14, borderRadius: 7, backgroundColor: colors.line },
  title: { width: '55%', height: 20, borderRadius: 10, marginTop: 24, marginBottom: 12 },
  looksTitle: { width: '20%' },
  group: { backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden' },
  row: { paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  separator: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.swatchBorder },
  rowTitle: { width: '40%' },
  rowDetail: { width: '85%', height: 12 },
  grid: { flexDirection: 'row', gap: 12 },
  garment: { flex: 1, aspectRatio: 1, borderRadius: 12, backgroundColor: colors.line },
}));
