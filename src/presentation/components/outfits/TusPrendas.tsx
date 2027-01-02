import { memo, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { CATEGORY_ZONE, type Garment } from '../../../domain/entities/Garment';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { prendasPorZona, textoDePrendas } from '../../outfits/porEstilo';
import type { StyleCoverage } from '../../outfits/styleVariants';
import { FotoFundida } from '../armar/FotoFundida';
import { TOPE } from './medidasDePorEstilo';

const CUADRO = { ancho: 84, alto: 92 } as const;
const AIRE = 6;
const ENTRE = 8;
const ENTRE_GRUPOS = 20;
const AL_COSTADO = 20;

interface Item {
  garment: Garment;
  grupo: string | null; // el nombre del grupo, en la primera de cada uno
}

interface UnaProps extends Item {
  primera: boolean;
  papel: string;
  onVer: (id: string) => void;
}

const Una = memo(function Una({ garment, grupo, primera, papel, onVer }: UnaProps) {
  const { tokens, transition, scheme } = useOutfitsTheme();
  return (
    <View style={{ marginLeft: primera ? 0 : grupo === null ? ENTRE : ENTRE_GRUPOS }}>
      <Animated.Text style={[styles.grupo, { color: tokens.sub }, transition]} numberOfLines={1} maxFontSizeMultiplier={TOPE}>
        {grupo}
      </Animated.Text>
      <Pressable
        onPress={() => onVer(garment.id)}
        accessibilityRole="button"
        accessibilityLabel={garment.name}
        accessibilityHint="Abre su ficha"
        style={({ pressed }) => [
          styles.cuadro,
          { backgroundColor: papel },
          scheme === 'light' && { borderWidth: 1, borderColor: tokens.cardBorder },
          pressed && styles.apretado,
        ]}
      >
        <FotoFundida
          foto={garment}
          zona={CATEGORY_ZONE[garment.category]}
          colorHex={garment.colorHex}
          ancho={CUADRO.ancho - AIRE * 2}
          alto={CUADRO.alto - AIRE * 2}
          recortarAire
          papel={papel}
        />
      </Pressable>
    </View>
  );
});

interface Props {
  coverage: StyleCoverage;
  papel: string;
  onVer: (id: string) => void;
}

const claveDe = ({ garment }: Item) => garment.id;

/** Las prendas del placard que van con el estilo, en una fila. Sin ninguna, nada. Se monta con key={estilo}: así arranca del principio. */
export const TusPrendas = memo(function TusPrendas({ coverage, papel, onVer }: Props) {
  const { tokens, transition } = useOutfitsTheme();
  const items = useMemo(
    () => prendasPorZona(coverage).flatMap(({ titulo, prendas }) => prendas.map((garment, i): Item => ({ garment, grupo: i === 0 ? titulo : null }))),
    [coverage],
  );
  if (items.length === 0) return null;
  return (
    <View style={styles.seccion}>
      <View style={styles.encabezado}>
        <Animated.Text style={[styles.titulo, { color: tokens.text }, transition]} accessibilityRole="header" maxFontSizeMultiplier={TOPE}>
          Tus prendas
        </Animated.Text>
        <Animated.Text style={[styles.cuantas, { color: tokens.sub }, transition]} maxFontSizeMultiplier={TOPE}>
          {textoDePrendas(items.length)}
        </Animated.Text>
      </View>
      <FlatList
        horizontal
        data={items}
        keyExtractor={claveDe}
        initialNumToRender={6}
        windowSize={5}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.fila}
        renderItem={({ item, index }) => <Una garment={item.garment} grupo={item.grupo} primera={index === 0} papel={papel} onVer={onVer} />}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  seccion: { marginTop: 28 },
  encabezado: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, paddingHorizontal: AL_COSTADO, marginBottom: 8 },
  titulo: { flexShrink: 1, fontSize: 20, lineHeight: 26, fontWeight: '800' },
  cuantas: { fontSize: 14 },
  fila: { paddingHorizontal: AL_COSTADO },
  grupo: { marginBottom: 6, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  cuadro: { width: CUADRO.ancho, height: CUADRO.alto, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  apretado: { opacity: 0.7 },
});
