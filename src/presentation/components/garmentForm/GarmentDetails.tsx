import type { ReactNode, Ref } from 'react';
import { Keyboard, Text, View, type ViewInstance } from 'react-native';
import { stylesLine } from '../../garmentForm/garmentSummary';
import type { GarmentFormController } from '../../garmentForm/useGarmentForm';
import { makeStyles } from '../../theme/makeStyles';
import { ANALYZING_TITLE, analyzingLabel } from '../garmentAnalysisStatus';
import { GarmentNameField } from './GarmentNameField';
import { SummaryCard } from './SummaryCard';
import { TextAction } from './TextAction';

interface Props {
  form: GarmentFormController;
  disabled: boolean; // se está guardando o borrando
  nameRef?: Ref<ViewInstance>;
  underName?: ReactNode; // va en lugar de la línea de ayuda
}

/** Lo que va debajo de la foto, en una prenda nueva y en la ficha: el nombre, cómo va el análisis, las cuatro filas y los estilos. */
export function GarmentDetails({ form, disabled, nameRef, underName }: Props) {
  const styles = useStyles();
  const { state, dispatch, analyzing } = form;
  const { draft, phase, problem } = state;
  const styleNames = analyzing ? null : stylesLine(draft);

  return (
    <>
      <View style={styles.heading}>
        {analyzing ? (
          <>
            <Text style={styles.analyzingTitle} accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.5}>
              {ANALYZING_TITLE}
            </Text>
            <Text style={styles.analyzingText}>{analyzingLabel(form.retrying)}</Text>
          </>
        ) : (
          <>
            <GarmentNameField ref={nameRef} name={draft.name} disabled={disabled} onChange={(name) => dispatch({ type: 'rename', name })} />
            {problem ? (
              <View accessibilityLiveRegion="polite">
                <Text style={styles.problem}>{problem.message}</Text>
                <TextAction label={problem.actionLabel} onPress={form.analyzeAgain} disabled={disabled} />
              </View>
            ) : null}
            {underName ??
              (problem ? null : (
                <Text style={styles.hint} accessibilityLiveRegion="polite">
                  {form.hint}
                </Text>
              ))}
          </>
        )}
      </View>

      <SummaryCard
        draft={draft}
        loading={analyzing}
        analyzed={phase === 'completed'}
        disabled={disabled}
        onOpen={(id) => {
          Keyboard.dismiss(); // si estaba escribiendo el nombre, el teclado no queda tapando la hoja
          dispatch({ type: 'openSheet', id });
        }}
        onAnswerCropped={form.asksCropped ? (cropped) => dispatch({ type: 'answerCropped', cropped }) : null}
      />
      {styleNames ? <Text style={styles.styles}>{styleNames}</Text> : null}
      {analyzing ? <TextAction label="Completar a mano" onPress={form.skipAnalysis} /> : null}
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  heading: { marginTop: 4, marginBottom: 10 },
  hint: { fontSize: 13, lineHeight: 18, color: colors.link },
  problem: { fontSize: 14, lineHeight: 19, color: colors.textMuted },
  analyzingTitle: { fontSize: 24, lineHeight: 44, fontWeight: '700', color: colors.text },
  analyzingText: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  styles: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 8, paddingHorizontal: 4 },
}));
