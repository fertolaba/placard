import { Pressable, Text, View } from 'react-native';
import { textoDeMatch } from '../../combinar/match';
import { opcionEnVoz, type OpcionALaVista } from '../../combinar/opciones';
import { makeStyles } from '../../theme/makeStyles';
import { MiniaturaDeOutfit } from '../armar/MiniaturaDeOutfit';
import { ALTO_DE_TARJETA, ALTO_DEL_PORCENTAJE, anchoDeMiniatura, ENTRE_MINIATURAS, MAX_ESCALA_DEL_PORCENTAJE } from './medidasDeCombinar';

interface Props {
  opciones: readonly OpcionALaVista[];
  lugar: number; // el de la opción a la vista
  ancho: number;
  onTocar: (lugar: number) => void;
}

/** Las opciones en chico, con las prendas que acompañan a la elegida y su porcentaje debajo. */
export function FilaDeMiniaturas({ opciones, lugar, ancho, onTocar }: Props) {
  const styles = useStyles();
  const anchoDeUna = anchoDeMiniatura(ancho);
  return (
    <View style={styles.fila}>
      {opciones.map((opcion, i) => (
        <Pressable
          key={opcion.id}
          onPress={() => onTocar(i)}
          accessibilityRole="button"
          accessibilityLabel={`${opcionEnVoz(opcion, i, opciones.length)} ${textoDeMatch(opcion.match)}.`}
          accessibilityState={{ selected: i === lugar }}
          style={({ pressed }) => pressed && styles.apretada}
        >
          <MiniaturaDeOutfit prendas={opcion.acompanan} elegida={i === lugar} ancho={anchoDeUna} alto={ALTO_DE_TARJETA} />
          <Text
            style={[styles.porcentaje, { width: anchoDeUna }, i === lugar && styles.elegido]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            maxFontSizeMultiplier={MAX_ESCALA_DEL_PORCENTAJE}
          >
            {opcion.match === null ? textoDeMatch(null) : `${opcion.match}%`}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  fila: { flexDirection: 'row', justifyContent: 'center', gap: ENTRE_MINIATURAS },
  apretada: { opacity: 0.7 },
  porcentaje: { fontSize: 13, lineHeight: ALTO_DEL_PORCENTAJE, color: colors.textMuted, textAlign: 'center' },
  elegido: { fontWeight: '700', color: colors.link },
}));
