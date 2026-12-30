import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import type { LookReferente } from '../../../domain/entities/Referente';
import type { VersionDeLook } from '../../referentes/lugaresDeLooks';
import { makeStyles } from '../../theme/makeStyles';
import { FotoEntera } from './FotoEntera';
import { LOOK_HEIGHT, LOOK_WIDTH, SITIO } from './medidas';

const MEDIDAS = { width: LOOK_WIDTH, height: LOOK_HEIGHT };

interface Props {
  look: LookReferente;
  version: VersionDeLook;
  etiqueta: string; // para VoiceOver
  onPress: () => void;
  onCaida: (version: VersionDeLook) => void; // esa imagen no cargó, o cargó algo que no sirve
}

/** Un look de la web: la persona entera y, debajo, el sitio de donde salió. */
export function LookWebCard({ look, version, etiqueta, onPress, onCaida }: Props) {
  const styles = useStyles();
  const [cargada, setCargada] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      disabled={!cargada}
      accessibilityRole="imagebutton"
      accessibilityLabel={etiqueta}
      accessibilityState={{ busy: !cargada, disabled: !cargada }}
      style={({ pressed }) => [styles.tarjeta, pressed && styles.pressed]}
    >
      <FotoEntera look={look} version={version} onCargada={() => setCargada(true)} onCaida={onCaida} style={MEDIDAS} />
      <Text style={styles.sitio} numberOfLines={1} maxFontSizeMultiplier={SITIO.maxEscala}>
        {look.sitio}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  tarjeta: { width: LOOK_WIDTH },
  sitio: { marginTop: SITIO.margen, fontSize: SITIO.letra, lineHeight: SITIO.renglon, color: colors.textMuted },
  pressed: { opacity: 0.7 },
}));
