import { StyleSheet, View } from 'react-native';
import { CATEGORY_ZONE, type Garment, type ZonaDeLook } from '../../../domain/entities/Garment';
import { FotoFundida } from '../armar/FotoFundida';
import type { Cuadro } from '../saved/cuadrosDelCollage';
import { composicionDeLaCarta, ubicarAccesorios } from './composicionDeLaCarta';

interface PiezaProps {
  garment: Garment | null;
  cuadro: Cuadro | undefined;
  papel?: string; // por defecto, el del lienzo
}

/** Una prenda en su lugar de la carta, lo más grande que entra. */
export function PiezaDelLook({ garment, cuadro, papel }: PiezaProps) {
  if (!garment || !cuadro) return null;
  return (
    <View style={[styles.pieza, { left: cuadro.x, top: cuadro.y, width: cuadro.ancho, height: cuadro.alto }]}>
      <FotoFundida
        foto={garment}
        zona={CATEGORY_ZONE[garment.category]}
        colorHex={garment.colorHex}
        ancho={cuadro.ancho}
        alto={cuadro.alto}
        recortarAire
        papel={papel}
      />
    </View>
  );
}

interface Props {
  garments: readonly Garment[];
  accesorios: readonly Garment[];
  ancho: number;
  alto: number;
  papel?: string;
}

/** Las fotos de un look como en una página de revista (ver composicionDeLaCarta): las del mazo y las de "Por estilo". */
export function FotosDelLook({ garments, accesorios, ancho, alto, papel }: Props) {
  const en = (zona: ZonaDeLook) => garments.find(({ category }) => CATEGORY_ZONE[category] === zona) ?? null;
  const calzado = en('pies');
  const { accesorioArriba, accesorioAbajo } = ubicarAccesorios(accesorios);
  const cuadros = composicionDeLaCarta(ancho, alto, {
    calzado: calzado !== null,
    accesorioArriba: accesorioArriba !== null,
    accesorioAbajo: accesorioAbajo !== null,
  });
  return (
    <View style={{ height: alto }}>
      <PiezaDelLook garment={en('torso')} cuadro={cuadros.arriba} papel={papel} />
      <PiezaDelLook garment={en('piernas')} cuadro={cuadros.abajo} papel={papel} />
      <PiezaDelLook garment={calzado} cuadro={cuadros.calzado} papel={papel} />
      <PiezaDelLook garment={accesorioArriba} cuadro={cuadros.accesorioArriba} papel={papel} />
      <PiezaDelLook garment={accesorioAbajo} cuadro={cuadros.accesorioAbajo} papel={papel} />
    </View>
  );
}

const styles = StyleSheet.create({
  pieza: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
});
