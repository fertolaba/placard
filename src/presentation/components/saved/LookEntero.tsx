import { Ionicons } from '@expo/vector-icons';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CATEGORY_ZONE, type Garment } from '../../../domain/entities/Garment';
import { lugarDeAccesorio } from '../../../domain/services/accesoriosDelLook';
import type { SavedOutfitView } from '../../outfits/savedOutfitView';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { FotoFundida } from '../armar/FotoFundida';
import { MarcoDeLienzo } from '../armar/MarcoDeLienzo';
import { cuadrosDelLook, type PiezaDelLook } from './cuadrosDelLook';

const ALTO_DE_ETIQUETA = 44;
const ENTRE_CAPAS = 4;

/** Qué va en cada lugar. null = la prenda se borró: queda su silueta. El look de una foto puede tener más de una capa. */
function piezasDe({ variant, extras, accesorios }: SavedOutfitView): Map<PiezaDelLook, (Garment | null)[]> {
  const enZona = (zona: string) => extras.filter(({ category }) => CATEGORY_ZONE[category] === zona);
  const piezas = new Map<PiezaDelLook, (Garment | null)[]>([
    ['arriba', [variant.top, ...enZona('torso')]],
    ['abajo', [variant.bottom, ...enZona('piernas')]],
  ]);
  if (variant.shoe) piezas.set('calzado', [variant.shoe]);
  for (const accesorio of accesorios) {
    const lugar = lugarDeAccesorio(accesorio);
    if (lugar) piezas.set(lugar, [accesorio]);
  }
  return piezas;
}

const ZONA = { arriba: 'torso', abajo: 'piernas', calzado: 'pies' } as const;
const zonaDe = (pieza: PiezaDelLook) => (pieza === 'arriba' || pieza === 'abajo' || pieza === 'calzado' ? ZONA[pieza] : 'accesorio');

interface Props {
  view: SavedOutfitView;
  ancho: number;
  alto: number;
  activo: boolean; // es el que está a la vista: al pasar a otro se cierra la etiqueta
  onVerFicha: (id: string) => void;
}

/** El outfit guardado entero, como la ropa puesta. Tocar una prenda muestra su nombre, y tocar el nombre abre su ficha. */
export const LookEntero = memo(function LookEntero({ view, ancho, alto, activo, onVerFicha }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [tocada, setTocada] = useState<string | null>(null);
  if (!activo && tocada !== null) setTocada(null);
  const piezas = piezasDe(view);
  const cuadros = cuadrosDelLook(ancho, alto, new Set(piezas.keys()));
  const todas = [...piezas].flatMap(([pieza, prendas]) => prendas.map((garment) => ({ garment, cuadro: cuadros[pieza]! })));
  const elegida = todas.find(({ garment }) => garment !== null && garment.id === tocada);

  return (
    <MarcoDeLienzo ancho={ancho} alto={alto}>
      {[...piezas].map(([pieza, prendas]) => {
        const cuadro = cuadros[pieza]!;
        const anchoDeUna = (cuadro.ancho - ENTRE_CAPAS * (prendas.length - 1)) / prendas.length;
        return (
          <View key={pieza} style={[styles.pieza, { left: cuadro.x, top: cuadro.y, width: cuadro.ancho, height: cuadro.alto }]}>
            {prendas.map((garment, i) => (
              <Pressable
                key={garment?.id ?? i}
                disabled={garment === null}
                onPress={() => setTocada(garment && garment.id !== tocada ? garment.id : null)}
                accessibilityRole="button"
                accessibilityLabel={garment?.name ?? 'Prenda borrada'}
                style={[styles.prenda, { width: anchoDeUna, height: cuadro.alto }]}
              >
                <FotoFundida foto={garment} zona={zonaDe(pieza)} colorHex={garment?.colorHex ?? null} ancho={anchoDeUna} alto={cuadro.alto} />
              </Pressable>
            ))}
          </View>
        );
      })}
      {elegida?.garment ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.renglon,
            { top: Math.min(alto - ALTO_DE_ETIQUETA - 10, Math.max(10, elegida.cuadro.y + (elegida.cuadro.alto - ALTO_DE_ETIQUETA) / 2)) },
          ]}
        >
          <Pressable
            onPress={() => onVerFicha(elegida.garment!.id)}
            accessibilityRole="button"
            accessibilityLabel={`Ver la ficha de ${elegida.garment.name}`}
            style={({ pressed }) => [styles.etiqueta, pressed && styles.apretada]}
          >
            <View style={[styles.color, { backgroundColor: elegida.garment.colorHex }]} />
            <Text style={styles.nombre} numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {elegida.garment.name}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.link} />
          </Pressable>
        </View>
      ) : null}
    </MarcoDeLienzo>
  );
});

const useStyles = makeStyles((colors) => ({
  pieza: { position: 'absolute', flexDirection: 'row', gap: ENTRE_CAPAS },
  prenda: { alignItems: 'center', justifyContent: 'center' },
  renglon: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  etiqueta: {
    maxWidth: '100%',
    height: ALTO_DE_ETIQUETA,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: ALTO_DE_ETIQUETA / 2,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.swatchBorder,
  },
  apretada: { opacity: 0.8 },
  color: { width: 14, height: 14, borderRadius: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.swatchBorder },
  nombre: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.text },
}));
