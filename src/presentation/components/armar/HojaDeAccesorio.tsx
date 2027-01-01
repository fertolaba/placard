import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import type { LugarDeAccesorio } from '../../../domain/entities/Garment';
import type { OpcionDeAccesorio } from '../../../domain/services/ordenarAccesorios';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { EditSheet } from '../garmentForm/EditSheet';
import { NOMBRE_DE_LUGAR } from './FilaDeAccesorios';
import { PrendaEnLienzo } from './PrendaEnLienzo';

const MAX_WIDTH = 480; // los de EditSheet
const LADO = 20;
const COLUMNAS = 3;
const ENTRE = 10;
const BORDE_ELEGIDA = 3;
const MARGEN = 6;
const MAX_ESCALA = 1.6;

interface Props {
  lugar: LugarDeAccesorio;
  opciones: readonly OpcionDeAccesorio[]; // ya ordenadas
  elegida: string | null; // null = ninguna
  onListo: (id: string | null) => void;
  onCargar: () => void;
  onCerrada: () => void;
}

/** Las opciones de un casillero. Como en la ficha, solo "Listo" aplica. */
export function HojaDeAccesorio({ lugar, opciones, elegida, onListo, onCargar, onCerrada }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [marcada, setMarcada] = useState(elegida);
  const lado = Math.floor((Math.min(width, MAX_WIDTH) - LADO * 2 - ENTRE * (COLUMNAS - 1)) / COLUMNAS);

  return (
    <EditSheet
      title={NOMBRE_DE_LUGAR[lugar]}
      subtitle={opciones.length > 0 ? 'Primero, lo que mejor va con tu outfit.' : 'Todavía no cargaste ninguno.'}
      onDone={() => onListo(marcada)}
      onClosed={onCerrada}
    >
      <View style={styles.grilla}>
        {opciones.map(({ accesorio, motivo }) => (
          <Opcion
            key={accesorio.id}
            lado={lado}
            nombre={accesorio.name}
            motivo={motivo}
            elegida={marcada === accesorio.id}
            onPress={() => setMarcada(accesorio.id)}
          >
            <PrendaEnLienzo garment={accesorio} ancho={lado - MARGEN * 2} alto={lado - MARGEN * 2} />
          </Opcion>
        ))}
        <Opcion lado={lado} nombre="Ninguna" elegida={marcada === null} onPress={() => setMarcada(null)}>
          <Ionicons name="ban-outline" size={28} color={colors.lienzoSub} />
        </Opcion>
        <Pressable
          onPress={onCargar}
          accessibilityRole="button"
          accessibilityHint="Abre la pantalla para cargar una prenda"
          style={({ pressed }) => [{ width: lado }, pressed && styles.apretada]}
        >
          <View style={[styles.cuadro, styles.cargar, { height: lado }]}>
            <Ionicons name="add" size={28} color={colors.link} />
          </View>
          <Text style={styles.nombre} maxFontSizeMultiplier={MAX_ESCALA}>
            Cargar otro
          </Text>
        </Pressable>
      </View>
    </EditSheet>
  );
}

interface OpcionProps {
  lado: number;
  nombre: string;
  motivo?: string;
  elegida: boolean;
  onPress: () => void;
  children: ReactNode;
}

function Opcion({ lado, nombre, motivo, elegida, onPress, children }: OpcionProps) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: elegida }}
      accessibilityLabel={motivo ? `${nombre}. ${motivo}` : nombre}
      style={({ pressed }) => [{ width: lado }, pressed && styles.apretada]}
    >
      <View style={[styles.cuadro, styles.claro, elegida && styles.elegida, { height: lado }]}>{children}</View>
      <Text style={styles.nombre} numberOfLines={2} maxFontSizeMultiplier={MAX_ESCALA}>
        {nombre}
      </Text>
      {motivo ? (
        <Text style={styles.motivo} maxFontSizeMultiplier={MAX_ESCALA}>
          {motivo}
        </Text>
      ) : null}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  grilla: { flexDirection: 'row', flexWrap: 'wrap', columnGap: ENTRE, rowGap: 14 },
  cuadro: { borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  claro: { backgroundColor: colors.lienzo, borderColor: colors.lienzoLinea },
  elegida: { borderWidth: BORDE_ELEGIDA, borderColor: colors.primary }, // más grueso, no solo de otro color
  cargar: { borderStyle: 'dashed', borderColor: colors.sub2 },
  apretada: { opacity: 0.7 },
  nombre: { fontSize: 13, lineHeight: 17, fontWeight: '600', color: colors.text, marginTop: 6 },
  motivo: { fontSize: 12, lineHeight: 16, color: colors.textMuted },
}));
