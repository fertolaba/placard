import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { SheetSuggestion } from '../../garmentForm/garmentFormState';
import { makeStyles } from '../../theme/makeStyles';

interface SectionProps {
  title: string;
  help?: string;
  detected?: boolean; // el valor lo puso la IA y nadie lo cambió
  children: ReactNode;
}

/** Un grupo de opciones dentro de una hoja, con su título y una aclaración opcional. */
export function SheetSection({ title, help, detected = false, children }: SectionProps) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {detected ? <Text style={styles.detected}>Detectado en la foto</Text> : null}
      </View>
      {children}
      {help ? <Text style={styles.help}>{help}</Text> : null}
    </View>
  );
}

/** Lo que se vio en la foto: si la hoja ya lo tiene, lo dice; si no, ofrece usarlo. */
export function PhotoSuggestion({ suggestion, onUse }: { suggestion: SheetSuggestion | null; onUse: () => void }) {
  const styles = useStyles();
  if (!suggestion) return null;
  if (suggestion.applied) return <Text style={styles.help}>Detectado en la foto</Text>;
  return (
    <View style={styles.suggestion}>
      <Text style={styles.suggestionText}>En la foto: {suggestion.value}</Text>
      <Pressable
        onPress={onUse}
        accessibilityRole="button"
        accessibilityLabel={`Usar lo que se ve en la foto: ${suggestion.value}`}
        style={styles.use}
      >
        <Text style={styles.useLabel}>Usar</Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  section: { gap: 10 },
  heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  detected: { fontSize: 12, color: colors.link },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  help: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  suggestionText: { flex: 1, fontSize: 14, color: colors.textMuted },
  use: { minWidth: 44, minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  useLabel: { fontSize: 15, fontWeight: '600', color: colors.link },
}));
