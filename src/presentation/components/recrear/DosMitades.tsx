import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { lightPalette, type Palette } from '../../../core/theme/palettes';
import type { PrendaRecreada } from '../../../domain/entities/LookRecreado';
import { useTheme } from '../../theme/ThemeProvider';
import { EtiquetaSobreFoto, MAX_ESCALA_SOBRE_FOTO, textoSobreFoto } from '../looks/EtiquetaSobreFoto';
import { describirTuVersion } from './descripcion';
import { TuRopaArmada } from './TuRopaArmada';

const ALTO = 300;
const MARGEN_NOMBRE = 10;

interface Props {
  foto: ReactNode; // llena su mitad (flex: 1 o absoluteFill). No puede ser tocable: para VoiceOver la mitad es un solo elemento
  nombre: string;
  prendas: readonly PrendaRecreada[];
  alto?: number;
  onPreparada?: () => void; // ya se ve toda la ropa; de la foto se ocupa quien la pasa
  paraImagen?: boolean; // para capturarla (ver ImagenParaCompartir): colores de día, letra fija y sin fundidos
}

/** La foto del referente y la misma idea con tu ropa, lado a lado. Los nombres van abajo: arriba está la cara. */
export function DosMitades({ foto, nombre, prendas, alto = ALTO, onPreparada, paraImagen = false }: Props) {
  const { colors } = useTheme();
  const colores = paraImagen ? lightPalette : colors;
  return (
    <View style={[styles.mitades, { height: alto }]}>
      <Mitad etiqueta={`Foto de ${nombre}`} colores={colores}>
        <View style={StyleSheet.absoluteFill}>{foto}</View>
        <View style={styles.nombreSobreLaFoto}>
          <Nombre letraFija={paraImagen}>{nombre}</Nombre>
        </View>
      </Mitad>
      <Mitad etiqueta={describirTuVersion(prendas)} colores={colores}>
        <TuRopaArmada prendas={prendas} style={styles.ropa} onPreparada={onPreparada} sinFundido={paraImagen} />
        {/* Debajo de la ropa y no encima: con letra grande la píldora crece y la ropa le deja más lugar. */}
        <View style={styles.nombreDebajoDeLaRopa}>
          <Nombre letraFija={paraImagen}>Vos</Nombre>
        </View>
      </Mitad>
    </View>
  );
}

function Mitad({ etiqueta, colores, children }: { etiqueta: string; colores: Palette; children: ReactNode }) {
  return (
    <View
      style={[styles.mitad, { backgroundColor: colores.photoCell, borderColor: colores.swatchBorder }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={etiqueta}
    >
      <View style={styles.contenido} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {children}
      </View>
    </View>
  );
}

/** La misma píldora en las dos mitades: es oscura y translúcida, y se lee igual sobre una foto que sobre photoCell. */
function Nombre({ children, letraFija }: { children: string; letraFija: boolean }) {
  return (
    <EtiquetaSobreFoto>
      <Text style={styles.nombre} numberOfLines={1} allowFontScaling={!letraFija} maxFontSizeMultiplier={MAX_ESCALA_SOBRE_FOTO}>
        {children}
      </Text>
    </EtiquetaSobreFoto>
  );
}

const styles = StyleSheet.create({
  mitades: { flexDirection: 'row', gap: 6 },
  // Con base 0, un nombre largo no le saca ancho a la otra mitad.
  mitad: { flex: 1, flexBasis: 0, borderRadius: 24, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  contenido: { flex: 1 },
  ropa: { flex: 1 },
  nombreSobreLaFoto: { position: 'absolute', left: MARGEN_NOMBRE, right: MARGEN_NOMBRE, bottom: MARGEN_NOMBRE },
  nombreDebajoDeLaRopa: { marginHorizontal: MARGEN_NOMBRE, marginBottom: MARGEN_NOMBRE },
  nombre: { ...textoSobreFoto, flexShrink: 1, fontSize: 13, fontWeight: '600' },
});
