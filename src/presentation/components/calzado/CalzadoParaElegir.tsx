import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CATEGORY_ZONE, type Garment } from '../../../domain/entities/Garment';
import { DADA_VUELTA, type Orientacion } from '../../../domain/services/orientacion';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { FotoFundida } from '../armar/FotoFundida';
import { calzadoEnVoz } from './textosDeCalzado';

const BORDE = 2;
const MARGEN = 12;
const FLECHA = 28;
/** Entre el borde del cuadro claro y la foto. */
const AIRE = 7;
/** Un calzado de costado es más ancho que alto. */
const ALTO_SOBRE_ANCHO = 0.72;

interface Props {
  garment: Garment;
  marcada: boolean;
  ancho: number;
  onTocar: (id: string) => void;
}

/** Un calzado, antes y después de darlo vuelta. Toda la tarjeta lo marca o lo desmarca. Memo: al tocar una, las demás no se dibujan. */
export const CalzadoParaElegir = memo(function CalzadoParaElegir({ garment, marcada, ancho, onTocar }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const lado = Math.floor((ancho - (BORDE + MARGEN) * 2 - FLECHA) / 2);
  return (
    <Pressable
      onPress={() => onTocar(garment.id)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: marcada }}
      accessibilityLabel={calzadoEnVoz(garment.name, marcada)}
      style={({ pressed }) => [styles.tarjeta, marcada && styles.marcada, pressed && styles.apretada]}
    >
      <View style={styles.arriba}>
        <Text style={styles.nombre}>{garment.name}</Text>
        <Ionicons name={marcada ? 'checkmark-circle' : 'ellipse-outline'} size={28} color={marcada ? colors.primary : colors.sub2} />
      </View>
      <View style={styles.fotos}>
        <Cuadro garment={garment} texto="Antes" lado={lado} />
        <View style={[styles.flecha, { height: Math.round(lado * ALTO_SOBRE_ANCHO) }]}>
          <Ionicons name="arrow-forward" size={20} color={colors.textMuted} />
        </View>
        <Cuadro garment={garment} texto="Después" lado={lado} orientacion={DADA_VUELTA} apagado={!marcada} />
      </View>
    </Pressable>
  );
});

interface CuadroProps {
  garment: Garment;
  texto: string;
  lado: number;
  orientacion?: Orientacion;
  apagado?: boolean; // la desmarcaron: así no va a quedar
}

function Cuadro({ garment, texto, lado, orientacion, apagado = false }: CuadroProps) {
  const styles = useStyles();
  const alto = Math.round(lado * ALTO_SOBRE_ANCHO);
  return (
    <View style={{ width: lado }}>
      <View style={[styles.cuadro, { height: alto }, apagado && styles.apagado]}>
        <FotoFundida
          foto={garment}
          zona={CATEGORY_ZONE[garment.category]}
          colorHex={garment.colorHex}
          ancho={lado - AIRE * 2}
          alto={alto - AIRE * 2}
          orientacion={orientacion}
        />
      </View>
      <Text style={styles.texto} maxFontSizeMultiplier={2}>
        {texto}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  tarjeta: { padding: MARGEN, borderRadius: 20, borderWidth: BORDE, borderColor: colors.cardBorder, backgroundColor: colors.card },
  marcada: { borderColor: colors.primary },
  apretada: { opacity: 0.7 },
  arriba: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  nombre: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.text },
  fotos: { flexDirection: 'row' },
  flecha: { width: FLECHA, alignItems: 'center', justifyContent: 'center' },
  // Claro también de noche, como el lienzo de "Armá tu outfit": la foto se funde con él.
  cuadro: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.lienzoLinea,
    backgroundColor: colors.lienzo,
    overflow: 'hidden',
  },
  apagado: { opacity: 0.35 },
  texto: { fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: 5 },
}));
