import { ActivityIndicator, Text, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useAnnouncement } from '../../hooks/useAnnouncement';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { PreguntaSiNo } from '../garmentForm/PreguntaSiNo';
import { BUSCANDO_EL_MODELO, preguntaPorElModelo } from './textosDeModelo';

const APARECER = FadeIn.duration(220);
const EN_VOZ = { si: 'Sí, ponerle ese nombre', no: 'No, dejarle el que tiene' };

interface PreguntaProps {
  nombre: string;
  disabled: boolean;
  onAnswer: (si: boolean) => void;
}

/** "¿Son las Nike SB Dunk Low Rodeo?" */
export function PreguntaDelModelo({ nombre, disabled, onAnswer }: PreguntaProps) {
  const styles = useStyles();
  const reducedMotion = useReducedMotion();
  const pregunta = preguntaPorElModelo(nombre);
  useAnnouncement(`${pregunta} Podés contestar debajo del nombre.`);
  return (
    <Animated.View entering={reducedMotion ? undefined : APARECER} style={styles.pregunta}>
      <PreguntaSiNo larga pregunta={pregunta} enVoz={EN_VOZ} disabled={disabled} onAnswer={onAnswer} />
    </Animated.View>
  );
}

export function BuscandoElModelo() {
  const styles = useStyles();
  const { colors } = useTheme();
  useAnnouncement(BUSCANDO_EL_MODELO);
  return (
    <View style={styles.buscando}>
      <Text style={styles.texto} accessibilityLiveRegion="polite">
        {BUSCANDO_EL_MODELO}
      </Text>
      <ActivityIndicator size="small" color={colors.link} style={styles.rueda} accessible={false} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  // Va en lugar de "Tocá un dato para cambiarlo" y aprovecha el espacio que tiene abajo: las filas bajan 20.
  pregunta: { marginBottom: -6 },
  // Como esa línea: aparece y se va sin mover nada.
  buscando: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  texto: { flexShrink: 1, fontSize: 13, lineHeight: 18, color: colors.link },
  rueda: { height: 18, transform: [{ scale: 0.7 }] },
}));
