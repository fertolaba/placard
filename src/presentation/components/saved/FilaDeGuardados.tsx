import { memo, useEffect, useRef } from 'react';
import { FlatList, Pressable, StyleSheet } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import type { SavedOutfitView } from '../../outfits/savedOutfitView';
import { MiniaturaDeOutfit } from '../armar/MiniaturaDeOutfit';

const ANCHO = 66;
export const ALTO_DE_LA_FILA = 96;
const PASO = ANCHO + 8;

interface UnaProps {
  view: SavedOutfitView;
  lugar: number;
  total: number;
  elegida: boolean;
  onTocar: (lugar: number) => void;
}

/** Con memo: al pasar de outfit se dibujan de nuevo solo la que se deja y la que se elige. */
const Una = memo(function Una({ view: { title, variant }, lugar, total, elegida, onTocar }: UnaProps) {
  return (
    <Pressable
      onPress={() => onTocar(lugar)}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${lugar + 1} de ${total}`}
      accessibilityState={{ selected: elegida }}
      style={({ pressed }) => [styles.una, pressed && styles.apretada]}
    >
      <MiniaturaDeOutfit
        prendas={[variant.top, variant.bottom, variant.shoe].filter((garment) => garment !== null)}
        elegida={elegida}
        ancho={ANCHO}
        alto={ALTO_DE_LA_FILA}
      />
    </Pressable>
  );
});

interface Props {
  views: readonly SavedOutfitView[];
  lugar: number; // el del que se ve en grande
  onTocar: (lugar: number) => void;
}

const medidaDe = (_: unknown, index: number) => ({ length: PASO, offset: PASO * index, index });
const claveDe = (view: SavedOutfitView) => view.saved.id;

/** Los guardados del mismo filtro, en chico. El que se está viendo queda siempre a la vista. */
export function FilaDeGuardados({ views, lugar, onTocar }: Props) {
  const reducedMotion = useReducedMotion();
  const lista = useRef<FlatList<SavedOutfitView>>(null);
  const medida = useRef(false); // antes de tener su ancho no se puede correr

  const mostrar = (animated: boolean) => lista.current?.scrollToIndex({ index: lugar, viewPosition: 0.5, animated });
  useEffect(() => {
    if (medida.current) lista.current?.scrollToIndex({ index: lugar, viewPosition: 0.5, animated: !reducedMotion });
  }, [lugar, reducedMotion]);

  return (
    <FlatList
      ref={lista}
      horizontal
      data={views}
      extraData={lugar}
      keyExtractor={claveDe}
      getItemLayout={medidaDe}
      initialScrollIndex={lugar}
      windowSize={5}
      showsHorizontalScrollIndicator={false}
      style={styles.fila}
      onLayout={() => {
        if (medida.current) return;
        medida.current = true;
        mostrar(false);
      }}
      renderItem={({ item, index }) => <Una view={item} lugar={index} total={views.length} elegida={index === lugar} onTocar={onTocar} />}
    />
  );
}

const styles = StyleSheet.create({
  fila: { height: ALTO_DE_LA_FILA, flexGrow: 0 },
  una: { width: ANCHO, marginRight: PASO - ANCHO },
  apretada: { opacity: 0.7 },
});
