import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { LUGARES_DE_ACCESORIO, type Garment, type LugarDeAccesorio } from '../../../domain/entities/Garment';
import { lugarDeAccesorio } from '../../../domain/services/accesoriosDelLook';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { ALTO_DE_CASILLERO, BORDE } from './medidasDelLienzo';
import { PrendaEnLienzo } from './PrendaEnLienzo';

export const NOMBRE_DE_LUGAR: Record<LugarDeAccesorio, string> = { cabeza: 'Cabeza', lentes: 'Lentes', medias: 'Medias', bolso: 'Bolso' };
const CASI_NO_SE_VEN = 'Casi no se ven';
const ENTRE = 8;
const AIRE = 5;
const RENGLON = 15;
/** El alto del casillero no crece: con letra grande, VoiceOver lee el nombre entero. */
const MAX_ESCALA = 1.15;

interface Props {
  accesorios: readonly Garment[]; // los elegidos, uno por lugar
  mediasTapadas: boolean; // con un pantalón largo
  ancho: number;
  onAbrir: (lugar: LugarDeAccesorio) => void;
}

/** Debajo del lienzo: un casillero por lugar. Con algo elegido va su foto sobre el mismo fondo claro; vacío, un "+". */
export function FilaDeAccesorios({ accesorios, mediasTapadas, ancho, onAbrir }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const anchoDeCasillero = Math.floor((ancho - ENTRE * (LUGARES_DE_ACCESORIO.length - 1)) / LUGARES_DE_ACCESORIO.length);
  return (
    <View style={styles.fila}>
      {LUGARES_DE_ACCESORIO.map((lugar) => {
        const elegido = accesorios.find((garment) => lugarDeAccesorio(garment) === lugar) ?? null;
        const nota = lugar === 'medias' && mediasTapadas ? CASI_NO_SE_VEN : null;
        const renglones = nota ? 2 : 1;
        return (
          <Pressable
            key={lugar}
            onPress={() => onAbrir(lugar)}
            accessibilityRole="button"
            accessibilityLabel={[`${NOMBRE_DE_LUGAR[lugar]}: ${elegido?.name ?? 'sin elegir'}`, nota].filter(Boolean).join('. ')}
            accessibilityHint="Abre las opciones"
            style={({ pressed }) => [styles.casillero, { width: anchoDeCasillero }, elegido ? styles.lleno : styles.vacio, pressed && styles.apretado]}
          >
            {elegido ? (
              <PrendaEnLienzo
                garment={elegido}
                ancho={anchoDeCasillero - (BORDE + AIRE) * 2}
                alto={ALTO_DE_CASILLERO - (BORDE + AIRE) * 2 - Math.ceil(RENGLON * MAX_ESCALA) * renglones}
              />
            ) : (
              <Ionicons name="add" size={24} color={colors.link} />
            )}
            <Text style={[styles.nombre, elegido && styles.sobreClaro]} numberOfLines={1} maxFontSizeMultiplier={MAX_ESCALA}>
              {elegido?.name ?? NOMBRE_DE_LUGAR[lugar]}
            </Text>
            {nota ? (
              <Text
                style={[styles.nota, elegido && styles.notaSobreClaro]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                maxFontSizeMultiplier={MAX_ESCALA}
              >
                {nota}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  fila: { flexDirection: 'row', justifyContent: 'space-between' },
  casillero: { height: ALTO_DE_CASILLERO, borderRadius: 16, borderWidth: BORDE, padding: AIRE, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  lleno: { backgroundColor: colors.lienzo, borderColor: colors.lienzoLinea },
  vacio: { borderStyle: 'dashed', borderColor: colors.sub2 },
  apretado: { opacity: 0.7 },
  nombre: { fontSize: 12, lineHeight: RENGLON, fontWeight: '600', color: colors.text },
  sobreClaro: { color: colors.lienzoTexto },
  nota: { fontSize: 11, lineHeight: RENGLON, color: colors.textMuted },
  notaSobreClaro: { color: colors.lienzoSub },
}));
