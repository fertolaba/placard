import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { PrendaRecreada } from '../../../domain/entities/LookRecreado';
import { esPlural, nombreConColor } from '../../../domain/services/nombreDePrenda';
import { diferenciaEnFila, ETIQUETA_DE_PARECIDO, queReemplaza } from '../../referentes/textosDeRecrear';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { GarmentSwatch } from '../GarmentSwatch';
import { EtiquetaDeParecido } from './EtiquetaDeParecido';
import { SiluetaDeLugar } from './SiluetaDeLugar';

const MINIATURA = 56;
/** Con letra más grande, el nombre y lo que se parece ya no entran en el mismo renglón de un iPhone chico. */
const LETRA_GRANDE = 1.3;

interface Props {
  recreada: PrendaRecreada;
  comoFaltante?: boolean; // en "Lo que te falta": la prenda de la foto, aunque haya un reemplazo
  onPress: () => void; // abre la ropa de ese lugar
}

/** Una prenda del look: la tuya y a cuál reemplaza, o la que te falta. Se toca para cambiarla. */
export function FilaDePrenda({ recreada: { original, garment, parecido, nota }, comoFaltante = false, onPress }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const letraGrande = useWindowDimensions().fontScale > LETRA_GRANDE;
  const tuya = comoFaltante ? null : garment;
  const nombre = tuya ? tuya.name : nombreConColor(original);
  const teFalta = esPlural(original) ? 'Te faltan' : 'Te falta';
  const etiqueta = tuya && parecido ? <EtiquetaDeParecido parecido={parecido} /> : null;
  const diferencia = tuya && parecido ? diferenciaEnFila(parecido, nota) : null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        tuya && parecido
          ? [nombre, queReemplaza(original), ETIQUETA_DE_PARECIDO[parecido], ...(diferencia ? [diferencia] : [])].join('. ')
          : `${nombre}. ${teFalta}`
      }
      accessibilityHint={tuya ? 'Abre tu ropa para cambiarla' : 'Abre tu ropa para elegir algo parecido'}
      style={({ pressed }) => [styles.fila, pressed && styles.pressed]}
    >
      <View style={styles.miniatura}>
        {tuya ? <GarmentSwatch garment={tuya} height={MINIATURA} iconSize={26} /> : <SiluetaDeLugar prenda={original} size={MINIATURA} />}
      </View>
      <View style={styles.textos}>
        <View style={styles.arriba}>
          <View style={styles.nombres}>
            <Text style={styles.nombre}>{nombre}</Text>
            {tuya ? (
              <Text style={styles.detalle}>{queReemplaza(original)}</Text>
            ) : (
              <View style={styles.color}>
                <View style={[styles.punto, { backgroundColor: original.color.hex }]} />
                {/* En "Lo que te falta" ya lo dice el título: ahí va el color. */}
                <Text style={[styles.detalle, styles.colorTexto]}>{comoFaltante ? original.color.name : teFalta}</Text>
              </View>
            )}
          </View>
          {letraGrande ? null : etiqueta}
        </View>
        {/* Debajo de todo y a lo ancho: al lado de la etiqueta se partiría en dos en un iPhone chico. */}
        {diferencia ? <Text style={styles.diferencia}>{diferencia}</Text> : null}
        {letraGrande && etiqueta ? <View style={styles.debajo}>{etiqueta}</View> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
  },
  pressed: { opacity: 0.7 },
  miniatura: { width: MINIATURA },
  textos: { flex: 1, gap: 2 },
  arriba: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nombres: { flex: 1, gap: 2 },
  nombre: { fontSize: 16, fontWeight: '600', color: colors.text },
  detalle: { fontSize: 13, color: colors.textMuted },
  diferencia: { fontSize: 13, color: colors.text },
  color: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  colorTexto: { flexShrink: 1 },
  punto: { width: 12, height: 12, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.swatchBorder },
  debajo: { marginTop: 6 },
}));
