import { Image } from 'expo-image';
import { memo, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { CATEGORY_ZONE, type BodyZone, type Garment, type LugarDeAccesorio } from '../../../domain/entities/Garment';
import { lugarDeAccesorio } from '../../../domain/services/accesoriosDelLook';
import type { StyleId } from '../../../domain/entities/StyleReference';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { Silhouette } from '../outfits/GarmentSilhouettes';

/** El alto que ya tenía la parte de arriba de la carta: la carta y la grilla no cambian de tamaño. */
export const COLLAGE_HEIGHT = 132;
/** Separación entre fotos: deja ver el color de la carta, que está detrás. */
export const COLLAGE_GAP = 2;
/** Fila del calzado: ~1/3 de lo que queda sin la separación (43 de 130); la de arriba se lleva el resto (87). */
export const SHOE_ROW_HEIGHT = 43;
/** El mismo cuadro que tenían las siluetas punteadas en Guardados. */
const SILHOUETTE_SIZE = 0.68;
/** Los accesorios tienen su lugar a los costados, así nunca tapan la ropa: una columna angosta arriba y un cuadro junto al calzado. */
const ACCESSORY_SIZE = 32;
const ACCESSORY_SILHOUETTE = 0.45;

interface CellProps {
  zone: BodyZone;
  garment: Garment | null; // null = la prenda se borró: queda su silueta, como antes
  styleId: StyleId | null;
  silhouetteSize?: number;
  style: StyleProp<ViewStyle>; // tamaño de la celda: mitad de la fila de arriba, o la fila del calzado
}

const CollageCell = memo(function CollageCell({ zone, garment, styleId, silhouetteSize = SILHOUETTE_SIZE, style }: CellProps) {
  const { tokens, transition } = useOutfitsTheme();
  // Se guarda la dirección que falló, no un sí o no: si la prenda cambia de foto, se vuelve a intentar sola.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = garment?.imageUri ?? null;
  return (
    <Animated.View style={[styles.cell, style, { backgroundColor: tokens.photoCell }, transition]}>
      {garment && uri !== null && uri !== failedUri ? (
        <Image
          // En la nube la dirección firmada cambia a diario: con la referencia, la caché sigue sirviendo.
          source={{ uri, cacheKey: garment.photoRef ?? garment.id }}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          contentPosition="center"
          transition={150}
          cachePolicy="memory-disk"
          recyclingKey={garment.id}
          accessibilityElementsHidden
          onError={() => setFailedUri(uri)}
        />
      ) : (
        <Silhouette zone={zone} color={null} size={silhouetteSize} styleId={styleId} dashColor={tokens.photoCellDash} />
      )}
    </Animated.View>
  );
});

/** El lugar del calzado en un look que va sin calzado pero con medias o bolso. */
function EmptyCell() {
  const { tokens, transition } = useOutfitsTheme();
  return <Animated.View style={[styles.half, { backgroundColor: tokens.photoCell }, transition]} />;
}

/** Un costado del collage, del mismo color que las fotos, con el accesorio arriba o abajo. */
function AccessoryCell({ garment, style }: { garment: Garment; style: StyleProp<ViewStyle> }) {
  const { tokens, transition } = useOutfitsTheme();
  return (
    <Animated.View style={[styles.accessoryCell, style, { backgroundColor: tokens.photoCell }, transition]}>
      <CollageCell zone="accesorio" garment={garment} styleId={null} silhouetteSize={ACCESSORY_SILHOUETTE} style={styles.accessory} />
    </Animated.View>
  );
}

interface Props {
  top: Garment | null;
  bottom: Garment | null;
  shoe: Garment | null;
  extras: readonly Garment[]; // las demás capas del look de una foto
  accesorios: readonly Garment[]; // uno por lugar
  styleId: StyleId | null; // elige la silueta punteada de las prendas sin foto
  cornerRadius: number; // el radio interno de la carta: las esquinas de arriba siguen las suyas
}

/** Las capas de más van al lado de la prenda de su zona. */
const enZona = (extras: readonly Garment[], zone: BodyZone) => extras.filter((garment) => CATEGORY_ZONE[garment.category] === zone);

/**
 * Parte de arriba de la carta de Guardados: arriba y abajo lado a lado, y el calzado a todo el ancho debajo.
 * Los accesorios van chiquitos alrededor: la gorra a la izquierda, sobre el calzado; los lentes arriba a la derecha, debajo del
 * corazón; las medias y el bolso, a los costados del calzado.
 * Sin calzado, las dos prendas ocupan todo el alto. Con más capas, la fila se reparte entre todas. Las esquinas de arriba siguen el radio interno de la carta.
 */
export const SavedOutfitCollage = memo(function SavedOutfitCollage({ top, bottom, shoe, extras, accesorios, styleId, cornerRadius }: Props) {
  const en = (lugar: LugarDeAccesorio) => accesorios.find((garment) => lugarDeAccesorio(garment) === lugar) ?? null;
  const [cabeza, lentes, medias, bolso] = [en('cabeza'), en('lentes'), en('medias'), en('bolso')];
  return (
    <View
      style={[styles.collage, { borderTopLeftRadius: cornerRadius, borderTopRightRadius: cornerRadius }]}
      pointerEvents="none"
    >
      <View style={styles.mainRow}>
        {cabeza ? <AccessoryCell garment={cabeza} style={styles.headCell} /> : null}
        <CollageCell zone="torso" garment={top} styleId={styleId} style={styles.half} />
        {enZona(extras, 'torso').map((garment) => (
          <CollageCell key={garment.id} zone="torso" garment={garment} styleId={styleId} style={styles.half} />
        ))}
        <CollageCell zone="piernas" garment={bottom} styleId={styleId} style={styles.half} />
        {enZona(extras, 'piernas').map((garment) => (
          <CollageCell key={garment.id} zone="piernas" garment={garment} styleId={styleId} style={styles.half} />
        ))}
        {lentes ? <AccessoryCell garment={lentes} style={styles.glassesCell} /> : null}
      </View>
      {shoe || medias || bolso ? (
        <View style={styles.shoeRow}>
          {medias ? <AccessoryCell garment={medias} style={styles.sideCell} /> : null}
          {shoe ? <CollageCell zone="pies" garment={shoe} styleId={styleId} style={styles.half} /> : <EmptyCell />}
          {bolso ? <AccessoryCell garment={bolso} style={styles.sideCell} /> : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  // Sin fondo propio: en las separaciones se ve el color de la carta.
  collage: { height: COLLAGE_HEIGHT, gap: COLLAGE_GAP, overflow: 'hidden' },
  mainRow: { flex: 1, flexDirection: 'row', gap: COLLAGE_GAP },
  // Sin flex en la celda base: en la web, flex: 0 anularía el alto fijo de la fila del calzado.
  cell: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  half: { flex: 1 },
  shoeRow: { height: SHOE_ROW_HEIGHT, flexDirection: 'row', gap: COLLAGE_GAP },
  accessoryCell: { alignItems: 'center', overflow: 'hidden' },
  accessory: { width: ACCESSORY_SIZE, height: ACCESSORY_SIZE },
  headCell: { width: ACCESSORY_SIZE + 4, justifyContent: 'flex-end', paddingBottom: 2 },
  glassesCell: { width: ACCESSORY_SIZE + 4, justifyContent: 'flex-start', paddingTop: 50 }, // 50: debajo del corazón
  sideCell: { width: ACCESSORY_SIZE + 4, justifyContent: 'center' },
});
