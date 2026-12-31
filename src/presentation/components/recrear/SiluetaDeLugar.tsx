import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { CalzadoTipo } from '../../../domain/entities/Garment';
import { ZONA_DE_LUGAR, type LugarDeLook, type PrendaDeFoto } from '../../../domain/entities/PrendaDeFoto';
import { CALZADO_SHAPES, GENERIC_SHAPES } from '../../outfits/silhouetteShapes';
import type { Medidas } from '../../referentes/zonasDelLook';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';

const OCUPA = 0.88; // qué parte de su cuadro ocupa el dibujo
const TRAZO = 1.6; // en puntos de pantalla, igual que las siluetas de los estilos
const PUNTEADO = [5, 4];

interface SiluetaEnCuadroProps extends Medidas {
  lugar: LugarDeLook;
  calzadoTipo?: CalzadoTipo; // sin valor, el calzado de siempre
  relleno?: string; // el color de una prenda sin foto; sin él va punteada, porque la prenda falta
}

/**
 * La silueta de un lugar del look, entera y centrada en ancho×alto. Usa las mismas formas que el resto de la app, pero se dibuja
 * acá: Silhouette elige por estilo, y acá manda el tipo de calzado y el cuadro cambia con cada look. Va siempre sobre photoCell.
 */
export function SiluetaEnCuadro({ lugar, calzadoTipo, relleno, ancho, alto }: SiluetaEnCuadroProps) {
  const { colors } = useTheme();
  const forma = lugar === 'calzado' && calzadoTipo ? CALZADO_SHAPES[calzadoTipo] : GENERIC_SHAPES[ZONA_DE_LUGAR[lugar]];
  const [, , anchoForma, altoForma] = forma.vb.split(' ').map(Number);
  const escala = OCUPA * Math.min(ancho / anchoForma, alto / altoForma);
  // El viewBox abarca todo el cuadro: hay contornos que llegan al borde de su forma, y así el trazo no se corta.
  const [anchoVista, altoVista] = [ancho / escala, alto / escala];
  const vista = [(anchoForma - anchoVista) / 2, (altoForma - altoVista) / 2, anchoVista, altoVista].join(' ');
  return (
    <Svg width={ancho} height={alto} viewBox={vista}>
      <Path
        d={forma.main}
        fill={relleno ?? 'none'}
        stroke={colors.photoCellDash}
        strokeWidth={TRAZO / escala}
        strokeDasharray={relleno ? undefined : PUNTEADO.map((largo) => largo / escala)}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

interface Props {
  prenda: PrendaDeFoto;
  size: number; // el lado del cuadrado, en puntos
}

/** Miniatura de una prenda que falta: su silueta punteada, con el mismo fondo y borde que la foto de una prenda (GarmentSwatch). */
export function SiluetaDeLugar({ prenda, size }: Props) {
  const styles = useStyles();
  return (
    // Es un dibujo: el nombre de la prenda va en un texto al lado.
    <View
      style={[styles.cuadro, { width: size, height: size }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SiluetaEnCuadro lugar={prenda.lugar} calzadoTipo={prenda.calzadoTipo} ancho={size} alto={size} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  cuadro: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.swatchBorder,
    backgroundColor: colors.photoCell,
  },
}));
