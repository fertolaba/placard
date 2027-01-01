import { env } from '../../../core/config/env';
import { useAnnouncement } from '../../hooks/useAnnouncement';
import { useCompletarDatos } from '../../state/completarDatos';
import { TarjetaDeTarea } from './TarjetaDeTarea';
import { textosDeCompletar } from './textosDeCompletar';

/** Completa con la IA el tipo, la tela y qué colores son solo un detalle en las prendas que ya estaban cargadas. Sin IA configurada, o sin nada que completar, no está. */
export function CompletarDatosCard() {
  return env.geminiApiKey === '' ? null : <Tarjeta />;
}

function Tarjeta() {
  const { estado, empezar, cortar } = useCompletarDatos();
  const { enCurso, resultado } = estado;
  const textos = textosDeCompletar(estado);

  // El avance no se anuncia: VoiceOver lo lee al pararse en la barra. Se dice cuando se corta y cómo terminó.
  useAnnouncement(textos && (resultado || enCurso?.cortando) ? `${textos.titulo}. ${textos.detalle}` : null);

  if (!textos) return null;
  const { titulo, detalle, accion } = textos;
  return (
    <TarjetaDeTarea
      titulo={titulo}
      detalle={detalle}
      avance={enCurso}
      boton={accion ? { texto: accion, onPress: enCurso ? cortar : empezar, secundario: enCurso !== null, ocupado: enCurso?.cortando } : null}
    />
  );
}
