import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { container } from '../../core/di/container';
import { GarmentForm } from '../components/garmentForm/GarmentForm';
import type { GarmentFormValues } from '../garmentForm/garmentDraft';
import { StateMessage } from '../components/StateMessage';
import { useGarment } from '../hooks/useGarment';
import { notifyDataChanged } from '../state/dataVersion';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';
import { confirmDestructive } from '../utils/confirm';

export function EditGarmentScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { garment, status } = useGarment(id);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (values: GarmentFormValues) => {
    if (!garment) return;
    setSubmitting(true);
    setError(null);
    try {
      await container.updateGarment.execute({
        id: garment.id,
        name: values.name,
        category: values.category,
        colorHex: values.color.hex,
        colorName: values.color.name,
        secondaryColors: values.secondaryColors,
        seasons: values.seasons,
        sporty: values.sporty,
        classic: values.classic,
        corte: values.corte,
        calzadoTipo: values.calzadoTipo,
        estampado: values.estampado,
        formalidad: values.formalidad,
        subtipo: values.subtipo,
        material: values.material,
        detalleAlAbrir: { subtipo: garment.subtipo, material: garment.material },
        newPhotoUri: values.newPhotoUri,
      });
      notifyDataChanged();
      router.back();
    } catch {
      setError('No pudimos guardar los cambios. Probá de nuevo.');
      setSubmitting(false);
    }
  };

  const onDelete = async () => {
    if (!garment) return;
    const confirmed = await confirmDestructive(
      '¿Borrar esta prenda?',
      'Se borra también su foto y no se puede deshacer.',
      'Borrar',
    );
    if (!confirmed) return;
    setSubmitting(true);
    setDeleting(true);
    setError(null);
    try {
      await container.deleteGarment.execute(garment.id);
      notifyDataChanged();
      router.back();
    } catch {
      setError('No pudimos borrar la prenda. Probá de nuevo.');
      setSubmitting(false);
      setDeleting(false);
    }
  };

  if (status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    );
  }

  if (status !== 'ready' || !garment) {
    return (
      <View style={styles.center}>
        <StateMessage
          title={status === 'notFound' ? 'Esta prenda ya no existe' : 'No pudimos cargar la prenda'}
          detail={status === 'notFound' ? 'Puede que ya la hayas borrado.' : 'Probá de nuevo en unos segundos.'}
          actionLabel="Volver"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  return (
    <GarmentForm
      key={garment.id}
      title="Editar prenda"
      submitLabel="Guardar cambios"
      busyLabel={deleting ? 'Borrando…' : 'Guardando…'}
      initial={{
        name: garment.name,
        category: garment.category,
        colorHex: garment.colorHex,
        colorName: garment.colorName,
        secondaryColors: garment.secondaryColors,
        seasons: garment.seasons,
        sporty: garment.sporty,
        classic: garment.classic,
        corte: garment.corte,
        calzadoTipo: garment.calzadoTipo,
        estampado: garment.estampado,
        formalidad: garment.formalidad,
        subtipo: garment.subtipo,
        material: garment.material,
        imageUri: garment.imageUri,
      }}
      submitting={submitting}
      error={error}
      onSubmit={onSubmit}
      onCancel={() => router.back()}
      onDelete={() => void onDelete()}
    />
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
}));