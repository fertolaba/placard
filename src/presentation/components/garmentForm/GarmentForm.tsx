import { usePreventRemove } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { missingFields, valuesOf, type GarmentFormInitial, type GarmentFormValues } from '../../garmentForm/garmentDraft';
import { joinList, stylesLine } from '../../garmentForm/garmentSummary';
import { useGarmentForm } from '../../garmentForm/useGarmentForm';
import { useAnnouncement } from '../../hooks/useAnnouncement';
import { makeStyles } from '../../theme/makeStyles';
import { confirmDestructive } from '../../utils/confirm';
import { ANALYZING_TITLE, analyzingLabel } from '../garmentAnalysisStatus';
import { BackgroundRemovalBar } from './BackgroundRemovalBar';
import { GarmentNameField } from './GarmentNameField';
import { GarmentPhotoCard } from './GarmentPhotoCard';
import { GarmentSheet } from './GarmentSheet';
import { SummaryCard } from './SummaryCard';

const MAX_CONTENT_WIDTH = 480;

interface Props {
  title: string;
  submitLabel: string;
  busyLabel?: string;
  initial?: GarmentFormInitial; // sin esto, es una prenda nueva
  submitting: boolean;
  error: string | null;
  onSubmit: (values: GarmentFormValues) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

/** La ficha de "Nueva prenda" y "Editar prenda": la foto, un resumen de una pantalla y una hoja por dato. */
export function GarmentForm({ title, submitLabel, busyLabel = 'Guardando…', initial, submitting, error, onSubmit, onCancel, onDelete }: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const form = useGarmentForm(initial);
  const [triedToSave, setTriedToSave] = useState(false);
  const { state, dispatch, removal } = form;
  const { draft, sheet, phase, problem } = state;

  const analyzing = phase === 'running';
  const missing = missingFields(draft);
  const saveDisabled = analyzing || submitting;
  const saveBlocker =
    missing.length > 0
      ? `Para guardar falta: ${joinList(missing)}.`
      : removal.removing
        ? 'Esperá a que termine de quitarse el fondo o tocá "Usar la original".'
        : null;
  const styleNames = analyzing ? null : stylesLine(draft);
  const shownError = error ?? form.pickerError ?? (triedToSave ? saveBlocker : null);

  useAnnouncement(phase === 'idle' ? null : analyzing ? ANALYZING_TITLE : (problem?.message ?? form.hint));
  useAnnouncement(form.asksCropped ? '¿Es cropped? Podés contestar debajo de Tipo.' : null); // en fila, después del aviso del análisis
  useAnnouncement(shownError);

  // Una sola pregunta para cualquier forma de salir con cambios: "Cancelar" o bajar el modal con el gesto.
  // Mientras se guarda o se borra (submitting) no se bloquea: al terminar bien, la pantalla se cierra sola.
  usePreventRemove(form.isDirty && !submitting, ({ repeat }) => {
    void confirmDestructive(
      initial ? '¿Descartar los cambios?' : '¿Descartar la prenda?',
      'Se pierde lo que cargaste.',
      'Descartar',
    ).then((confirmed) => {
      if (confirmed) repeat();
    });
  });

  const submit = () => {
    const values = valuesOf(draft, form.photoToSave);
    if (values && saveBlocker === null) onSubmit(values);
    else setTriedToSave(true);
  };

  // En iOS la pantalla es una hoja que ya arranca debajo de la barra de estado: el margen de arriba no se suma.
  const paddingTop = Platform.OS === 'ios' ? 8 : Math.max(insets.top, 8);

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop }]}>
        <Pressable onPress={onCancel} accessibilityRole="button" style={styles.side}>
          <Text style={styles.cancel} numberOfLines={1} maxFontSizeMultiplier={1.1}>
            Cancelar
          </Text>
        </Pressable>
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
          {title}
        </Text>
        <View style={styles.side} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        alwaysBounceVertical={false}
      >
        <GarmentPhotoCard
          uri={form.photoUri}
          transparent={form.showingCutout}
          analyzing={analyzing}
          disabled={submitting}
          onPick={(source) => void form.choosePhoto(source)}
          onRemoveBackground={form.canRemoveBackground ? form.removeBackground : null}
        />
        <BackgroundRemovalBar removal={removal} />

        <View style={styles.heading}>
          {analyzing ? (
            <>
              <Text
                style={styles.analyzingTitle}
                accessibilityLiveRegion="polite"
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.5}
              >
                {ANALYZING_TITLE}
              </Text>
              <Text style={styles.analyzingText}>{analyzingLabel(form.retrying)}</Text>
            </>
          ) : (
            <>
              <GarmentNameField name={draft.name} onChange={(name) => dispatch({ type: 'rename', name })} />
              {problem ? (
                <View accessibilityLiveRegion="polite">
                  <Text style={styles.problem}>{problem.message}</Text>
                  <TextAction label={problem.actionLabel} onPress={form.analyzeAgain} />
                </View>
              ) : (
                <Text style={styles.hint} accessibilityLiveRegion="polite">
                  {form.hint}
                </Text>
              )}
            </>
          )}
        </View>

        <SummaryCard
          draft={draft}
          loading={analyzing}
          analyzed={phase === 'completed'}
          disabled={submitting}
          onOpen={(id) => {
            Keyboard.dismiss(); // si estaba escribiendo el nombre, el teclado no queda tapando la hoja
            dispatch({ type: 'openSheet', id });
          }}
          onAnswerCropped={form.asksCropped ? (cropped) => dispatch({ type: 'answerCropped', cropped }) : null}
        />
        {styleNames ? <Text style={styles.styles}>{styleNames}</Text> : null}
        {analyzing ? <TextAction label="Completar a mano" onPress={form.skipAnalysis} /> : null}
        {onDelete && !analyzing ? (
          <View style={styles.editActions}>
            {initial?.imageUri && form.aiAvailable && !problem ? (
              <TextAction label="Volver a analizar con IA" onPress={form.analyzeAgain} disabled={submitting} />
            ) : null}
            <TextAction label="Borrar prenda" onPress={onDelete} disabled={submitting} danger />
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {shownError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {shownError}
          </Text>
        ) : null}
        <Pressable
          onPress={submit}
          disabled={saveDisabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: saveDisabled }}
          style={[styles.save, saveDisabled && styles.saveDisabled]}
        >
          <Text style={styles.saveLabel} maxFontSizeMultiplier={1.6}>
            {submitting ? busyLabel : submitLabel}
          </Text>
        </Pressable>
      </View>

      {sheet ? (
        <GarmentSheet
          key={sheet.id}
          id={sheet.id}
          draft={sheet.draft}
          saved={state.baseline}
          sex={form.sex}
          suggestion={form.suggestion}
          detected={form.detected}
          conDetalle={form.conDetalle}
          onChange={(next) => dispatch({ type: 'editSheet', draft: next })}
          onDone={() => dispatch({ type: 'commitSheet' })}
          onClosed={() => dispatch({ type: 'closeSheet' })}
        />
      ) : null}
    </View>
  );
}

function TextAction({ label, onPress, disabled, danger = false }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={styles.textAction}>
      <Text style={[styles.textActionLabel, danger && styles.danger]}>{label}</Text>
    </Pressable>
  );
}

// Los espacios están contados: en 390 × 844 (787 de hoja en iOS) la ficha entra sin scroll, también una prenda nueva con "¿Es cropped?".
const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  // Los dos lados iguales, para que el título quede centrado; con 80, "Nueva prenda" entra entera en 320.
  side: { width: 80, minHeight: 44, justifyContent: 'center' },
  cancel: { fontSize: 17, color: colors.link },
  title: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.text, textAlign: 'center' },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 4 },
  heading: { marginTop: 4, marginBottom: 10 },
  hint: { fontSize: 13, lineHeight: 18, color: colors.link },
  problem: { fontSize: 14, lineHeight: 19, color: colors.textMuted },
  analyzingTitle: { fontSize: 24, lineHeight: 44, fontWeight: '700', color: colors.text },
  analyzingText: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  styles: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 8, paddingHorizontal: 4 },
  editActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 },
  textAction: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 4 },
  textActionLabel: { fontSize: 15, fontWeight: '600', color: colors.link },
  danger: { color: colors.danger },
  footer: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8 },
  error: { fontSize: 14, lineHeight: 19, color: colors.danger, marginBottom: 6 },
  save: { height: 50, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.4 },
  saveLabel: { fontSize: 17, fontWeight: '600', color: colors.onPrimary },
}));
