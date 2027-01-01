import { Text, View } from 'react-native';
import { FORMALIDAD_LABELS, FORMALIDADES } from '../../../domain/entities/Formality';
import { ESTAMPADOS } from '../../../domain/entities/Garment';
import { chooseFormalidad, shownFormalidad } from '../../garmentForm/garmentDraft';
import { estampadoTextsOf } from '../../garmentForm/garmentSummary';
import { excludedStylesLine, formalidadExamplesOf } from '../../garmentForm/styleOptions';
import { makeStyles } from '../../theme/makeStyles';
import { ChoiceCard } from './ChoiceCard';
import type { SheetContentProps } from './GarmentSheet';
import { SheetSection } from './SheetSection';

export function StyleSheetContent({ draft, detected, onChange }: SheetContentProps) {
  const styles = useStyles();
  const formalidad = shownFormalidad(draft);
  const examples = formalidadExamplesOf(draft);
  const texts = estampadoTextsOf(draft);
  return (
    <>
      <SheetSection title="Formalidad" detected={detected.includes('formalidad')}>
        <View style={styles.row} role="group" accessibilityLabel="Formalidad">
          {FORMALIDADES.map((value) => (
            <ChoiceCard
              key={value}
              label={FORMALIDAD_LABELS[value]}
              detail={examples[value]}
              selected={value === formalidad}
              onPress={() => onChange(chooseFormalidad(draft, value))}
              style={styles.card}
            />
          ))}
        </View>
      </SheetSection>
      <SheetSection title={texts.title} detected={detected.includes('estampado')}>
        <View style={styles.row} role="group" accessibilityLabel={texts.title}>
          {ESTAMPADOS.map((value) => (
            <ChoiceCard
              key={value}
              label={texts.labels[value]}
              detail={texts.examples[value]}
              selected={value === draft.estampado}
              onPress={() => onChange({ ...draft, estampado: value === draft.estampado ? undefined : value })}
              style={styles.card}
            />
          ))}
        </View>
        {/* El renglón está siempre reservado: si no, la hoja crecería y las tarjetas se moverían al tocarlas. */}
        <Text style={styles.note} accessibilityLiveRegion="polite">
          {draft.category === 'accesorio' ? null : excludedStylesLine(draft.estampado)}
        </Text>
      </SheetSection>
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', gap: 8 },
  // El alto de tres renglones: "Logo discreto" y "Marca en el pecho" ocupan dos, y así las seis tarjetas miden lo mismo.
  card: { flex: 1, minHeight: 76 },
  note: { minHeight: 18, fontSize: 13, lineHeight: 18, color: colors.textMuted },
}));
