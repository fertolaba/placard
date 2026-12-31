import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useAnnouncement } from '../../hooks/useAnnouncement';
import { useEsperaLarga } from '../../hooks/useEsperaLarga';
import { usePulso } from '../../hooks/usePulso';
import { ESPERA_LARGA, ETIQUETA_ACCION, MENSAJES_PRENDAS, MIRANDO_PRENDAS } from '../../referentes/mensajes';
import type { EstadoPrendas } from '../../state/prendasDeFoto';
import { makeStyles } from '../../theme/makeStyles';
import { EtiquetaDePrenda } from './EtiquetaDePrenda';

interface Props {
  estado: Exclude<EstadoPrendas, { fase: 'no-disponible' }>;
  oculta: boolean; // recién se empezó a mirar: si llega enseguida, la espera no se llega a ver. El lugar ya queda reservado
  onReintentar: () => void;
}

const SE_DISTINGUE_MAL = `${MENSAJES_PRENDAS['sin-informacion'].titulo}.`;
const ANCHOS_EN_ESPERA = [112, 84, 136]; // parecidos a los de una prenda, para que casi nada se mueva cuando llegan

/** Qué lleva puesto la persona de la foto: una etiqueta por prenda, o en qué está. */
export function LlevaPuesto({ estado, oculta, onReintentar }: Props) {
  const styles = useStyles();
  const mirando = estado.fase === 'mirando';
  const tarda = useEsperaLarga(mirando);
  const pulso = usePulso(mirando && !oculta);
  const [seEspero, setSeEspero] = useState(false);
  if (mirando && !oculta && !seEspero) setSeEspero(true);

  const falla = estado.fase === 'falla' ? MENSAJES_PRENDAS[estado.motivo] : null;
  const mensaje = falla ? `${falla.titulo}. ${falla.detalle}` : estado.fase === 'lista' && estado.prendas.length === 0 ? SE_DISTINGUE_MAL : null;
  const titulo = mirando ? (tarda ? ESPERA_LARGA : MIRANDO_PRENDAS) : 'Lleva puesto';
  const alLlegar = estado.fase === 'lista' && seEspero ? `Lleva puesto: ${estado.prendas.map(({ nombre }) => nombre).join(', ')}` : null;
  useAnnouncement(oculta ? null : mirando ? titulo : (mensaje ?? alLlegar));

  return (
    <View
      style={[styles.seccion, oculta && styles.oculta]}
      accessibilityElementsHidden={oculta}
      importantForAccessibility={oculta ? 'no-hide-descendants' : 'auto'}
    >
      <Text style={styles.titulo} accessibilityRole="header" accessibilityLiveRegion="polite">
        {titulo}
      </Text>
      <View style={styles.contenido}>
        {mirando ? (
          <Animated.View style={[styles.etiquetas, pulso]} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {ANCHOS_EN_ESPERA.map((width) => (
              <View key={width} style={[styles.enEspera, { width }]} />
            ))}
          </Animated.View>
        ) : mensaje ? (
          <Text style={styles.mensaje}>{mensaje}</Text>
        ) : estado.fase === 'lista' ? (
          <View style={styles.etiquetas}>
            {estado.prendas.map((prenda, indice) => (
              <EtiquetaDePrenda key={indice} prenda={prenda} />
            ))}
          </View>
        ) : null}
      </View>
      {falla?.accion === 'reintentar' ? (
        <Pressable onPress={onReintentar} accessibilityRole="button" style={({ pressed }) => [styles.reintentar, pressed && styles.pressed]}>
          <Text style={styles.reintentarTexto}>{ETIQUETA_ACCION.reintentar}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  seccion: { marginTop: 18 },
  oculta: { opacity: 0 },
  titulo: { fontSize: 17, fontWeight: '600', color: colors.text },
  contenido: { minHeight: 54, marginTop: 10 }, // dos renglones de etiquetas: casi siempre alcanza, y la foto no cambia de tamaño
  etiquetas: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 10 },
  enEspera: { height: 20, borderRadius: 10, backgroundColor: colors.line },
  mensaje: { fontSize: 15, lineHeight: 21, color: colors.textMuted },
  reintentar: {
    alignSelf: 'flex-start',
    minHeight: 44,
    marginTop: 10,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 14,
    justifyContent: 'center',
    backgroundColor: colors.primaryFill,
  },
  reintentarTexto: { fontSize: 15, fontWeight: '600', color: colors.link },
  pressed: { opacity: 0.7 },
}));
