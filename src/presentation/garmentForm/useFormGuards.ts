import { usePreventRemove } from 'expo-router';
import { ANALYZING_TITLE } from '../components/garmentAnalysisStatus';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { confirmDestructive } from '../utils/confirm';
import { fotoEnVoz } from './orientacionDeLaFoto';
import type { GarmentFormController } from './useGarmentForm';

/** VoiceOver se entera de cómo va el análisis, de cómo quedó la foto, de si hay algo para contestar y de los errores. */
export function useFormAnnouncements({ state, analyzing, hint, asksCropped }: GarmentFormController, error: string | null) {
  const { phase, problem } = state;
  useAnnouncement(phase === 'idle' ? null : analyzing ? ANALYZING_TITLE : (problem?.message ?? hint));
  useAnnouncement(fotoEnVoz(state.foto));
  useAnnouncement(asksCropped ? '¿Es cropped? Podés contestar debajo de Tipo.' : null); // en fila, después del aviso del análisis
  useAnnouncement(error);
}

/** Una sola pregunta para cualquier forma de salir con cambios sin guardar: el botón de arriba o el gesto. */
export function useDiscardQuestion(active: boolean, title: string) {
  usePreventRemove(active, ({ repeat }) => {
    void confirmDestructive(title, 'Se pierde lo que cargaste.', 'Descartar').then((confirmed) => {
      if (confirmed) repeat();
    });
  });
}
