import { Keyboard, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FichaAGuardar } from '../../garmentForm/guardarConFoto';
import { nombreDePrenda } from '../../garmentForm/nombreDePrenda';
import { useDiscardQuestion, useFormAnnouncements } from '../../garmentForm/useFormGuards';
import { useGarmentForm } from '../../garmentForm/useGarmentForm';
import { makeStyles } from '../../theme/makeStyles';
import { AvisoDeVuelta } from './AvisoDeVuelta';
import { BackgroundRemovalBar } from './BackgroundRemovalBar';
import { FormFooter } from './FormFooter';
import { GarmentDetails } from './GarmentDetails';
import { GarmentPhotoCard } from './GarmentPhotoCard';
import { OpenSheet } from './OpenSheet';

const MAX_CONTENT_WIDTH = 480;

interface Props {
  submitting: boolean;
  error: string | null;
  onSubmit: (ficha: FichaAGuardar) => void;
  onCancel: () => void;
}

/** "Nueva prenda", o "Nueva remera" cuando se sabe qué es: la foto, un resumen de una pantalla y una hoja por dato. */
export function GarmentForm({ submitting, error, onSubmit, onCancel }: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const form = useGarmentForm();
  const { nombre, conLa, conNueva } = nombreDePrenda(form.conDetalle ? form.state.draft.subtipo : undefined);
  const shownError = form.problemToShow ?? error;
  useFormAnnouncements(form, shownError);
  // Mientras se guarda no se pregunta: el guardado sigue y, si falla, se avisa donde esté.
  useDiscardQuestion(form.isDirty && !submitting, `¿Descartar ${conLa}?`);

  const submit = () => {
    Keyboard.dismiss();
    const ficha = form.fichaAGuardar();
    if (ficha) onSubmit(ficha);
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
          {conNueva[0].toUpperCase() + conNueva.slice(1)}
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
          foto={form.foto}
          transparent={form.showingCutout}
          analyzing={form.analyzing}
          disabled={submitting}
          onPick={(source) => void form.choosePhoto(source)}
          onEspejar={() => form.dispatch({ type: 'espejar' })}
          onGirar={() => form.dispatch({ type: 'girar' })}
        />
        <AvisoDeVuelta form={form} disabled={submitting} />
        <BackgroundRemovalBar removal={form.removal} />
        <GarmentDetails form={form} disabled={submitting} />
      </ScrollView>

      <FormFooter
        error={shownError}
        label={submitting ? 'Guardando…' : `Guardar ${nombre}`}
        disabled={form.analyzing || submitting}
        onPress={submit}
      />
      <OpenSheet form={form} />
    </View>
  );
}

// Los espacios están contados: en 390 × 844 (787 de hoja en iOS) la ficha entra sin scroll, también con "¿Es cropped?". Con el aviso de un
// calzado que se dio vuelta solo, se desliza.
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
  // Los dos lados iguales, para que el título quede centrado; con 80, "Nueva prenda" entra entera en 320; uno más largo se achica.
  side: { width: 80, minHeight: 44, justifyContent: 'center' },
  cancel: { fontSize: 17, color: colors.link },
  title: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.text, textAlign: 'center' },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 4 },
}));
