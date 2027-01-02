import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { CATEGORY_ZONE, type BodyZone, type Garment, type LugarDeAccesorio } from '../../../domain/entities/Garment';
import { lugarDeAccesorio } from '../../../domain/services/accesoriosDelLook';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { FotoFundida } from '../armar/FotoFundida';
import { cuadrosDelCollage, type Cuadro } from './cuadrosDelCollage';

export const COLLAGE_HEIGHT = 190;
const AIRE_ENTRE_CAPAS = 4;

interface PiezaProps {
  cuadro: Cuadro | undefined; // sin valor = no lleva nada ahí
  prendas: readonly (Garment | null)[]; // null = la prenda se borró: queda su silueta punteada
  zona: BodyZone;
  papel: string | undefined;
}

/** Una prenda en su cuadro. El look de una foto puede tener más de una capa en la misma zona: se reparten el ancho. */
function Pieza({ cuadro, prendas, zona, papel }: PiezaProps) {
  if (!cuadro) return null;
  const ancho = (cuadro.ancho - AIRE_ENTRE_CAPAS * (prendas.length - 1)) / prendas.length;
  return (
    <View style={[styles.pieza, { left: cuadro.x, top: cuadro.y, width: cuadro.ancho, height: cuadro.alto }]}>
      {prendas.map((garment, i) => (
        <View key={garment?.id ?? i} style={[styles.capa, { width: ancho, height: cuadro.alto }]}>
          <FotoFundida foto={garment} zona={zona} colorHex={garment?.colorHex ?? null} ancho={ancho} alto={cuadro.alto} papel={papel} />
        </View>
      ))}
    </View>
  );
}

interface Props {
  top: Garment | null;
  bottom: Garment | null;
  shoe: Garment | null;
  extras: readonly Garment[]; // las demás capas del look de una foto
  accesorios: readonly Garment[]; // uno por lugar
  ancho: number;
  papel?: string; // por defecto, el del lienzo
}

const enZona = (extras: readonly Garment[], zone: BodyZone) => extras.filter((garment) => CATEGORY_ZONE[garment.category] === zone);

/** El look entero sobre un solo lienzo claro, sin divisiones: la ropa arriba, el calzado abajo y los accesorios alrededor. */
export const SavedOutfitCollage = memo(function SavedOutfitCollage({ top, bottom, shoe, extras, accesorios, ancho, papel }: Props) {
  const { tokens } = useOutfitsTheme();
  const en = (lugar: LugarDeAccesorio) => accesorios.find((garment) => lugarDeAccesorio(garment) === lugar) ?? null;
  const [cabeza, lentes, medias, bolso] = [en('cabeza'), en('lentes'), en('medias'), en('bolso')];
  const cuadros = cuadrosDelCollage(ancho, COLLAGE_HEIGHT, {
    cabeza: cabeza !== null,
    lentes: lentes !== null,
    medias: medias !== null,
    bolso: bolso !== null,
    calzado: shoe !== null,
  });
  return (
    <View style={[styles.lienzo, { width: ancho, backgroundColor: papel ?? tokens.lienzo }]} pointerEvents="none">
      <Pieza cuadro={cuadros.arriba} prendas={[top, ...enZona(extras, 'torso')]} zona="torso" papel={papel} />
      <Pieza cuadro={cuadros.abajo} prendas={[bottom, ...enZona(extras, 'piernas')]} zona="piernas" papel={papel} />
      <Pieza cuadro={cuadros.calzado} prendas={[shoe]} zona="pies" papel={papel} />
      <Pieza cuadro={cuadros.cabeza} prendas={[cabeza]} zona="accesorio" papel={papel} />
      <Pieza cuadro={cuadros.lentes} prendas={[lentes]} zona="accesorio" papel={papel} />
      <Pieza cuadro={cuadros.medias} prendas={[medias]} zona="accesorio" papel={papel} />
      <Pieza cuadro={cuadros.bolso} prendas={[bolso]} zona="accesorio" papel={papel} />
    </View>
  );
});

const styles = StyleSheet.create({
  lienzo: { height: COLLAGE_HEIGHT, overflow: 'hidden' },
  pieza: { position: 'absolute', flexDirection: 'row', gap: AIRE_ENTRE_CAPAS },
  capa: { alignItems: 'center', justifyContent: 'center' },
});
