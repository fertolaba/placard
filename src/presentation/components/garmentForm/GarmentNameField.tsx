import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Text, TextInput } from 'react-native';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';

const MAX_LENGTH = 40;
const MAX_FONT_SCALE = 1.5; // ya es grande: con más, no entraría ni una palabra

/** El nombre en grande; tocarlo, o tocar el lápiz, lo deja escribir ahí mismo. */
export function GarmentNameField({ name, onChange }: { name: string; onChange: (name: string) => void }) {
  const styles = useStyles();
  const { scheme, colors } = useTheme();
  const [editing, setEditing] = useState(false);
  const empty = name.trim() === '';

  if (editing) {
    return (
      <TextInput
        value={name}
        onChangeText={onChange}
        onBlur={() => setEditing(false)}
        autoFocus
        autoCorrect={false}
        maxLength={MAX_LENGTH}
        returnKeyType="done"
        placeholder="Ej: Remera negra"
        placeholderTextColor={colors.textMuted}
        keyboardAppearance={scheme}
        accessibilityLabel="Nombre"
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={[styles.row, styles.name]}
      />
    );
  }
  return (
    <Pressable
      onPress={() => setEditing(true)}
      accessibilityRole="button"
      accessibilityLabel={empty ? 'Poner un nombre' : `Nombre: ${name}`}
      accessibilityHint="Permite editarlo"
      style={styles.row}
    >
      <Text style={[styles.name, styles.shown, empty && styles.placeholder]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {empty ? 'Ponele un nombre' : name}
      </Text>
      <Ionicons name="pencil" size={18} color={colors.link} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 28, fontWeight: '700', color: colors.text, padding: 0 },
  shown: { flexShrink: 1 },
  placeholder: { color: colors.textMuted },
}));
