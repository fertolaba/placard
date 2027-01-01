import { useNavigation, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { container } from '../../core/di/container';
import type { Garment } from '../../domain/entities/Garment';
import { useAuth } from '../auth/AuthProvider';
import { AvisosDeTodaLaApp } from '../components/AvisosDeTodaLaApp';
import { RecienCargada } from '../components/ficha/RecienCargada';
import { GarmentForm } from '../components/garmentForm/GarmentForm';
import { fieldsToSave } from '../garmentForm/garmentDraft';
import { guardarConFoto, type FichaAGuardar } from '../garmentForm/guardarConFoto';
import { nombreDePrenda } from '../garmentForm/nombreDePrenda';
import { notifyDataChanged } from '../state/dataVersion';
import { reconocerAlGuardar } from '../state/modeloDeCalzado';
import { avisarEnCualquierPantalla } from '../utils/confirm';

/** "Nueva prenda" y, después de guardarla, con qué combina. */
export function AddGarmentScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const cuenta = useAuth().user?.id ?? null;
  const [submitting, setSubmitting] = useState(false);
  const enCurso = useRef(false); // dos toques seguidos llegan antes de que el botón se dibuje apagado: se cargaría dos veces
  const [error, setError] = useState<string | null>(null);
  const [recien, setRecien] = useState<{ prenda: Garment; fotoLocal: string | null } | null>(null);

  const cerrar = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const onSubmit = async (ficha: FichaAGuardar) => {
    if (enCurso.current) return;
    enCurso.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const { prenda, fotoNueva } = await guardarConFoto(
        ficha,
        (values) => container.addGarmentWithPhoto.execute({ ...fieldsToSave(values), photoUri: values.newPhotoUri }),
        container,
      );
      notifyDataChanged(); // avisa a Pilchapp, Outfits, Inspiración y Perfil que hay una prenda nueva
      setRecien({ prenda, fotoLocal: fotoNueva });
      void reconocerAlGuardar(cuenta, prenda, ficha.origenDelNombre);
    } catch {
      const noSePudo = `No pudimos guardar ${nombreDePrenda(ficha.values.subtipo).conLa}`;
      setError(`${noSePudo}. Probá de nuevo.`);
      if (!navigation.isFocused()) avisarEnCualquierPantalla(noSePudo, `${ficha.values.name} no se cargó. Probá de nuevo.`);
    }
    setSubmitting(false);
    enCurso.current = false;
  };

  return (
    <>
      {recien ? (
        <RecienCargada
          key={recien.prenda.id}
          prenda={recien.prenda}
          fotoLocal={recien.fotoLocal}
          onOtra={() => setRecien(null)}
          onCerrar={cerrar}
        />
      ) : (
        <GarmentForm submitting={submitting} error={error} onSubmit={onSubmit} onCancel={cerrar} />
      )}
      <AvisosDeTodaLaApp enModal />
    </>
  );
}
