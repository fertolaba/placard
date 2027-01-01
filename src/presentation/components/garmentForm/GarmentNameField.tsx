import { Ionicons } from '@expo/vector-icons';
import { useState, type Ref } from 'react';
import { Pressable, Text, TextInput, type ViewInstance } from 'react-native';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';

const MAX_LENGTH = 40;
const MAX_LINES = 3; // el nombre de un modelo puede usar las 40 letras
const MAX_FONT_SCALE = 1.5; // ya es grande: con más, no entraría ni una palabra

interface Props {
  name: string;
  disabled: boolean;
  ref?: Ref<ViewInstance>; // el nombre, mientras no se escribe
  onChange: (name: string) => void;
}

/** El nombre en grande; tocarlo, o tocar el lápiz, lo deja escribir ahí mismo. */
export function GarmentNameField({ name, disabled, ref, onChange }: Props) {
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
        editable={!disabled}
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
      ref={ref}
      onPress={() => setEditing(true)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={empty ? 'Poner un nombre' : `Nombre: ${name}`}
      accessibilityHint="Permite editarlo"
      style={styles.row}
    >
      <Text style={[styles.name, styles.shown, empty && styles.placeholder]} numberOfLines={MAX_LINES} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
