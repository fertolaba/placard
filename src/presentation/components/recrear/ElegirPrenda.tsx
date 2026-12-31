import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Text, useWindowDimensions, View } from 'react-native';
import type { Garment } from '../../../domain/entities/Garment';
import type { OpcionDePrenda } from '../../../domain/entities/LookRecreado';
import type { PrendaDeFoto } from '../../../domain/entities/PrendaDeFoto';
import { nombreDeLugar } from '../../../domain/services/nombreDePrenda';
import { opcionesPara } from '../../../domain/services/recrearLook';
import { ayudaParaElegir, botonUsar } from '../../referentes/textosDeRecrear';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { EditSheet } from '../garmentForm/EditSheet';
import { GarmentSwatch } from '../GarmentSwatch';

const MAX_CONTENT_WIDTH = 480;
const SIDE_PADDING = 20;
const GAP = 12;
const MARCO = 3; // va siempre, transparente si no está elegida: al elegirla nada se corre

interface Props {
  prenda: PrendaDeFoto; // la de la foto
  puesta: Garment | null; // la que se ve ahora en ese lugar
  placard: readonly Garment[];
  onUsar: (garmentId: string) => void;
  onAgregar: () => void; // no hay ropa para ese lugar: la hoja ya se cerró
  onCerrada: () => void;
}

/** La hoja para cambiar una prenda del look: toda la ropa de ese lugar, de la más parecida a la menos. */
export function ElegirPrenda({ prenda, puesta, placard, onUsar, onAgregar, onCerrada }: Props) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const opciones = useMemo(() => opcionesPara(prenda, placard), [prenda, placard]);
  const [elegida, setElegida] = useState(puesta?.id ?? null);
  const vaAAgregar = useRef(false);
  const ancho = Math.floor((Math.min(width, MAX_CONTENT_WIDTH) - SIDE_PADDING * 2 - GAP) / 2);

  const renderOpcion = useCallback(
    ({ item }: { item: OpcionDePrenda }) => <Opcion opcion={item} ancho={ancho} elegida={item.garment.id === elegida} onElegir={setElegida} />,
    [ancho, elegida],
  );

  if (opciones.length === 0) {
    return (
      <EditSheet
        title={nombreDeLugar(prenda.lugar)}
        subtitle="Todavía no tenés ropa para este lugar."
        doneLabel="Agregar una prenda"
        onDone={() => {
          vaAAgregar.current = true;
        }}
        onClosed={() => {
          onCerrada();
          if (vaAAgregar.current) onAgregar(); // se abre como otra hoja: primero se tiene que ir esta
        }}
      >
        <Text style={styles.vacia}>Cargá una y la comparamos con la de la foto.</Text>
      </EditSheet>
    );
  }

  return (
    <EditSheet
      title={nombreDeLugar(prenda.lugar)}
      subtitle={ayudaParaElegir(prenda)}
      doneLabel={botonUsar(prenda)}
      doneDisabled={elegida === null}
      onDone={() => {
        if (elegida !== null) onUsar(elegida);
      }}
      onClosed={onCerrada}
      ownScroll
    >
      <FlatList
        data={opciones}
        keyExtractor={claveDeOpcion}
        renderItem={renderOpcion}
        numColumns={2}
        columnWrapperStyle={styles.renglon}
        initialNumToRender={3} // renglones
        maxToRenderPerBatch={3}
        windowSize={5}
        alwaysBounceVertical={false}
        style={styles.lista}
        contentContainerStyle={styles.contenido}
      />
    </EditSheet>
  );
}

const claveDeOpcion = ({ garment }: OpcionDePrenda) => garment.id;

interface OpcionProps {
  opcion: OpcionDePrenda;
  ancho: number;
  elegida: boolean;
  onElegir: (garmentId: string) => void;
}

/** Memo: al tocar una se dibujan de nuevo solo las dos que cambian. */
const Opcion = memo(function Opcion({ opcion: { garment, nota }, ancho, elegida, onElegir }: OpcionProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => onElegir(garment.id)}
      accessibilityRole="button"
      accessibilityLabel={`${garment.name}. ${nota}`}
      accessibilityHint={elegida ? undefined : 'La marca para usarla'}
      accessibilityState={{ selected: elegida }}
      style={({ pressed }) => [{ width: ancho }, pressed && styles.pressed]}
    >
      <View style={[styles.marco, elegida && styles.marcoElegida]}>
        <GarmentSwatch garment={garment} height={ancho - MARCO * 2} />
        {elegida ? (
          <View style={styles.tilde}>
            <Ionicons name="checkmark" size={18} color={colors.onPrimary} />
          </View>
        ) : null}
      </View>
      <Text style={styles.nombre} numberOfLines={3}>
        {garment.name}
      </Text>
      <Text style={styles.nota}>{nota}</Text>
    </Pressable>
  );
});

const TILDE = 28;

const useStyles = makeStyles((colors) => ({
  vacia: { fontSize: 15, lineHeight: 21, color: colors.text },
  lista: { flexGrow: 0, flexShrink: 1 },
  contenido: { paddingHorizontal: SIDE_PADDING, paddingBottom: 16, gap: 16 },
  renglon: { gap: GAP },
  pressed: { opacity: 0.7 },
  marco: { borderRadius: 15, borderWidth: MARCO, borderColor: 'transparent' },
  marcoElegida: { borderColor: colors.primary },
  // Con su propio borde, para que se distinga sobre cualquier foto. Elegida no se nota solo por el color.
  tilde: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: TILDE,
    height: TILDE,
    borderRadius: TILDE / 2,
    borderWidth: 2,
    borderColor: colors.onPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  nombre: { fontSize: 15, fontWeight: '600', color: colors.text, marginTop: 6 },
  nota: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
}));
