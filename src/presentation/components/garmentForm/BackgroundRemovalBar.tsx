import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import type { PhotoChoice, useBackgroundRemoval } from '../../hooks/useBackgroundRemoval';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { SegmentedControl } from '../SegmentedControl';

const CHOICES: readonly { value: PhotoChoice; label: string }[] = [
  { value: 'original', label: 'Original' },
  { value: 'cutout', label: 'Sin fondo' },
];

/** Estado del recorte del fondo, debajo de la foto. Sin servidor de recorte no ocupa lugar. */
export function BackgroundRemovalBar({ removal }: { removal: ReturnType<typeof useBackgroundRemoval> }) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (removal.removing) {
    return (
      <View style={styles.row}>
        <ActivityIndicator size="small" color={colors.link} />
        <Text style={styles.text} accessibilityLiveRegion="polite">
          {removal.slow ? 'Quitando el fondo… puede tardar unos segundos' : 'Quitando el fondo…'}
        </Text>
        <Pressable onPress={removal.dismiss} accessibilityRole="button" style={styles.action}>
          <Text style={styles.actionLabel}>Usar la original</Text>
        </Pressable>
      </View>
    );
  }
  if (removal.review) {
    return (
      <View style={styles.choices}>
        <SegmentedControl options={CHOICES} value={removal.review.selected} onChange={removal.select} />
      </View>
    );
  }
  if (!removal.notice) return null;
  return (
    <Text style={[styles.text, styles.notice]} accessibilityLiveRegion="polite">
      {removal.notice}
    </Text>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  choices: { marginTop: 8 },
  text: { flex: 1, fontSize: 13, color: colors.textMuted },
  notice: { marginTop: 8 },
  action: { minHeight: 44, justifyContent: 'center' },
  actionLabel: { fontSize: 14, fontWeight: '600', color: colors.link },
}));
