import { Ionicons } from '@expo/vector-icons';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { PAPER, useOutfitsTheme } from '../../outfits/outfitsTheme';
import type { LookDeEstilo } from '../../outfits/porEstilo';
import { COLLAGE_HEIGHT, SavedOutfitCollage } from '../saved/SavedOutfitCollage';
import { BotonSuave } from './BotonSuave';
import { lookEnVoz } from './CartaDeEstilo';
import { TOPE } from './medidasDePorEstilo';

const DE_A = 12;
const AL_COSTADO = 20;
const ENTRE = 12;
const BORDE = 1;
const SIN_CAPAS: readonly never[] = [];

interface TarjetaProps {
  look: LookDeEstilo;
  papel: string;
  ancho: number;
  guardado: boolean;
  onGuardar: (look: LookDeEstilo) => void;
  onVer: (id: string) => void;
}

const Tarjeta = memo(function Tarjeta({ look, papel, ancho, guardado, onGuardar, onVer }: TarjetaProps) {
  const { tokens, transition } = useOutfitsTheme();
  return (
    <Animated.View style={[styles.tarjeta, { width: ancho, backgroundColor: tokens.card, borderColor: tokens.cardBorder }, transition]}>
      <Pressable
        onPress={() => onVer(look.id)}
        accessibilityRole="button"
        accessibilityLabel={lookEnVoz(look)}
        accessibilityHint="Lo muestra en grande"
        style={({ pressed }) => pressed && styles.apretada}
      >
        <SavedOutfitCollage
          top={look.top}
          bottom={look.bottom}
          shoe={look.shoe}
          extras={SIN_CAPAS}
          accesorios={look.accesorios}
          ancho={ancho - BORDE * 2}
          papel={papel}
        />
        <View style={styles.abajo}>
          <Animated.Text style={[styles.match, { color: tokens.sub }, transition]} numberOfLines={1} maxFontSizeMultiplier={TOPE}>
            {look.matchPercent}% match
          </Animated.Text>
          <Animated.Text style={[styles.titulo, { color: tokens.text }, transition]} numberOfLines={2}>
            {look.titulo}
          </Animated.Text>
        </View>
      </Pressable>
      <Pressable
        onPress={() => onGuardar(look)}
        accessibilityRole="button"
        accessibilityLabel={`${guardado ? 'Quitar de guardados' : 'Guardar outfit'}: ${look.titulo}`}
        accessibilityState={{ selected: guardado }}
        style={({ pressed }) => [styles.corazon, pressed && styles.apretada]}
      >
        <Ionicons name={guardado ? 'heart' : 'heart-outline'} size={20} color={PAPER.heart} />
      </Pressable>
    </Animated.View>
  );
});

interface Props {
  looks: readonly LookDeEstilo[];
  papel: string;
  anchoDePantalla: number;
  guardados: ReadonlySet<string>;
  onGuardar: (look: LookDeEstilo) => void;
  onVer: (id: string) => void;
}

/** Todos los looks juntos, en dos columnas como en Guardados. De a doce: está adentro de una pantalla que se desliza y no puede ser una lista. */
export function GrillaDeLooks({ looks, papel, anchoDePantalla, guardados, onGuardar, onVer }: Props) {
  const [cuantos, setCuantos] = useState(DE_A);
  const ancho = Math.floor((anchoDePantalla - AL_COSTADO * 2 - ENTRE) / 2);
  return (
    <View>
      <View style={styles.grilla}>
        {looks.slice(0, cuantos).map((look) => (
          <Tarjeta
            key={look.id}
            look={look}
            papel={papel}
            ancho={ancho}
            guardado={guardados.has(look.id)}
            onGuardar={onGuardar}
            onVer={onVer}
          />
        ))}
      </View>
      {looks.length > cuantos ? <BotonSuave texto="Ver más" onTocar={() => setCuantos((antes) => antes + DE_A)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grilla: { flexDirection: 'row', flexWrap: 'wrap', gap: ENTRE, paddingHorizontal: AL_COSTADO },
  tarjeta: { borderRadius: 22, borderWidth: BORDE, overflow: 'hidden' },
  abajo: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 12, gap: 2 },
  match: { fontSize: 13, lineHeight: 18, fontWeight: '700', paddingRight: 32 }, // el corazón va a la derecha
  titulo: { fontSize: 16, lineHeight: 20, fontWeight: '600' },
  corazon: { position: 'absolute', top: COLLAGE_HEIGHT, right: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  apretada: { opacity: 0.7 },
});
