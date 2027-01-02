import { memo, useEffect, useRef } from 'react';
import { FlatList, Pressable, StyleSheet } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import type { LookDeEstilo } from '../../outfits/porEstilo';
import { MiniaturaDeOutfit } from '../armar/MiniaturaDeOutfit';
import { AL_BORDE } from './medidasDelMazo';
import { TOPE } from './medidasDePorEstilo';

const ENTRE = 8;

interface UnaProps {
  look: LookDeEstilo;
  lugar: number;
  total: number;
  elegida: boolean;
  papel: string;
  ancho: number;
  alto: number;
  onTocar: (lugar: number) => void;
}

/** Con memo: al pasar de look se dibujan de nuevo solo la que se deja y la que se elige. */
const Una = memo(function Una({ look: { titulo, garments, matchPercent }, lugar, total, elegida, papel, ancho, alto, onTocar }: UnaProps) {
  const { tokens, transition } = useOutfitsTheme();
  return (
    <Pressable
      onPress={() => onTocar(lugar)}
      accessibilityRole="button"
      accessibilityLabel={`${titulo}, ${matchPercent}% match, ${lugar + 1} de ${total}`}
      accessibilityState={{ selected: elegida }}
      style={({ pressed }) => [{ width: ancho, marginRight: ENTRE }, pressed && styles.apretada]}
    >
      <MiniaturaDeOutfit prendas={garments} elegida={elegida} ancho={ancho} alto={alto} papel={papel} />
      <Animated.Text
        style={[styles.porcentaje, { color: elegida ? tokens.text : tokens.sub }, elegida && styles.elegido, transition]}
        numberOfLines={1}
        maxFontSizeMultiplier={TOPE}
      >
        {matchPercent}%
      </Animated.Text>
    </Pressable>
  );
});

interface Props {
  looks: readonly LookDeEstilo[];
  lugar: number; // el que se ve en la carta
  papel: string;
  ancho: number;
  alto: number;
  onTocar: (lugar: number) => void;
}

const claveDe = ({ id }: LookDeEstilo) => id;

/** Los looks del estilo en chico. El que se está viendo queda siempre a la vista. */
export function FilaDeLooks({ looks, lugar, papel, ancho, alto, onTocar }: Props) {
  const reducedMotion = useReducedMotion();
  const lista = useRef<FlatList<LookDeEstilo>>(null);
  const medida = useRef(false); // antes de tener su ancho no se puede correr
  const paso = ancho + ENTRE;

  useEffect(() => {
    if (medida.current) lista.current?.scrollToIndex({ index: lugar, viewPosition: 0.5, animated: !reducedMotion });
  }, [lugar, reducedMotion]);

  return (
    <FlatList
      ref={lista}
      horizontal
      data={looks}
      extraData={lugar}
      keyExtractor={claveDe}
      getItemLayout={(_, index) => ({ length: paso, offset: AL_BORDE + paso * index, index })}
      initialNumToRender={6}
      windowSize={5}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.contenido}
      onLayout={() => {
        if (medida.current) return;
        medida.current = true;
        if (lugar > 0) lista.current?.scrollToIndex({ index: lugar, viewPosition: 0.5, animated: false });
      }}
      renderItem={({ item, index }) => (
        <Una look={item} lugar={index} total={looks.length} elegida={index === lugar} papel={papel} ancho={ancho} alto={alto} onTocar={onTocar} />
      )}
    />
  );
}

const styles = StyleSheet.create({
  contenido: { paddingLeft: AL_BORDE, paddingRight: AL_BORDE - ENTRE },
  porcentaje: { marginTop: 3, fontSize: 13, lineHeight: 17, textAlign: 'center', fontVariant: ['tabular-nums'] },
  elegido: { fontWeight: '800' },
  apretada: { opacity: 0.7 },
});
