import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CATEGORY_ZONE, esCategoriaDeRopa, type Garment } from '../../../domain/entities/Garment';
import { conQueCombina } from '../../garmentForm/nombreDePrenda';
import { recienCargadaALaVista, SOLO_GUARDADA, YA_ESTA } from '../../garmentForm/recienCargada';
import { useAnnouncement } from '../../hooks/useAnnouncement';
import { useEsperaLarga } from '../../hooks/useEsperaLarga';
import { useOpcionesParaPrenda } from '../../hooks/useOpcionesParaPrenda';
import { paramsConFijada } from '../../outfits/armado';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { FotoEnLienzo } from '../armar/FotoEnLienzo';
import { MiniaturaDeOutfit } from '../armar/MiniaturaDeOutfit';
import { AIRE_ABAJO, AIRE_ARRIBA, ALTO_DEL_BOTON } from '../garmentForm/medidasDelPie';
import {
  altoDeLaRecienCargada,
  anchoDelContenido,
  ENCABEZADO,
  ENTRE_BOTONES,
  ENTRE_MINIATURAS,
  LADO,
  MAX_CONTENT_WIDTH,
  medidasDeMiniatura,
  RENGLON_DE_LA_FRASE,
  SEPARACION,
} from './medidasDeLaFicha';

const APARECER = FadeIn.duration(220);
const DEMORA_MS = 400; // si se calcula antes, "Buscando…" no llega a aparecer

interface Props {
  prenda: Garment;
  fotoLocal: string | null; // la que se acaba de sacar: se ve enseguida, sin esperar a la de la nube
  onOtra: () => void;
  onCerrar: () => void;
}

/** La prenda ya se guardó: con qué combina de lo que hay en el placard. */
export function RecienCargada({ prenda, fotoLocal, onOtra, onCerrar }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const router = useRouter();
  const seCombina = esCategoriaDeRopa(prenda.category);
  const { opciones, status } = useOpcionesParaPrenda(prenda.id);
  const { frase, miniaturas, boton } = seCombina ? recienCargadaALaVista(opciones) : SOLO_GUARDADA;
  const buscando = useEsperaLarga(seCombina && status === 'loading' && opciones === null, DEMORA_MS);
  useAnnouncement(YA_ESTA);
  useAnnouncement(frase);

  // En lugar de esta pantalla: "Atrás" vuelve a la de antes y no a cargar una prenda.
  const combinar = (idea?: string) =>
    router.replace({ pathname: '/combinar/[id]', params: idea === undefined ? { id: prenda.id } : { id: prenda.id, idea } });
  const armar = () => router.replace({ pathname: '/armar-outfit', params: paramsConFijada(prenda.id) });

  const uri = fotoLocal ?? prenda.imageUri;
  const aparecer = reducedMotion ? undefined : APARECER;
  const miniatura = medidasDeMiniatura(width);

  return (
    <View style={styles.screen}>
      {/* En iPhone es una hoja que ya arranca debajo de la barra de estado: el margen de arriba no se suma. */}
      <View style={[styles.encabezado, { paddingTop: Platform.OS === 'ios' ? 8 : Math.max(insets.top, 8) }]}>
        <Pressable
          onPress={onCerrar}
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          style={({ pressed }) => [styles.zonaDeCerrar, pressed && styles.apretado]}
        >
          <View style={styles.cerrar}>
            <Ionicons name="close" size={20} color={colors.textMuted} />
          </View>
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.contenido} alwaysBounceVertical={false}>
        <View accessible={uri !== null} accessibilityRole="image" accessibilityLabel={`Foto de ${prenda.name}`}>
          <FotoEnLienzo
            foto={uri === null ? null : { photoRef: fotoLocal === null ? prenda.photoRef : null, imageUri: uri }}
            zona={CATEGORY_ZONE[prenda.category]}
            colorHex={prenda.colorHex}
            ancho={anchoDelContenido(width)}
            alto={altoDeLaRecienCargada({ ancho: width, alto: height, margenes: insets, letra: fontScale })}
          />
        </View>
        <Text style={styles.titulo} accessibilityRole="header" maxFontSizeMultiplier={1.5}>
          {YA_ESTA}
        </Text>
        {/* Lo que llega después va siempre debajo de lo que ya se ve: nada se corre de lugar. */}
        {buscando ? <Text style={styles.frase}>Buscando con qué combina…</Text> : null}
        {frase ? (
          <Animated.Text entering={aparecer} style={styles.frase}>
            {frase}
          </Animated.Text>
        ) : null}
        {miniaturas.length > 0 ? (
          <Animated.View entering={aparecer} style={styles.miniaturas}>
            {miniaturas.map(({ opcion, enVoz }) => (
              <Pressable
                key={opcion.id}
                onPress={() => combinar(opcion.id)}
                accessibilityRole="button"
                accessibilityLabel={enVoz}
                accessibilityHint="La muestra en grande"
                style={({ pressed }) => pressed && styles.apretado}
              >
                <MiniaturaDeOutfit prendas={opcion.acompanan} elegida={false} ancho={miniatura.ancho} alto={miniatura.alto} />
              </Pressable>
            ))}
          </Animated.View>
        ) : null}
      </ScrollView>

      <View style={[styles.pie, { paddingBottom: Math.max(insets.bottom, AIRE_ABAJO) }]}>
        {boton === 'combinar' ? (
          <Boton texto={conQueCombina(prenda.subtipo)} ayuda="Muestra lo que mejor le va de tu placard" onPress={() => combinar()} />
        ) : null}
        {boton === 'armar' ? <Boton texto="Armarlo a mano" ayuda="Abre Armá tu outfit con esta prenda fijada" onPress={armar} /> : null}
        <Boton texto="Cargar otra prenda" secundario={boton !== null} onPress={onOtra} />
      </View>
    </View>
  );
}

function Boton({ texto, ayuda, secundario = false, onPress }: { texto: string; ayuda?: string; secundario?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint={ayuda}
      style={({ pressed }) => [styles.boton, !secundario && styles.principal, pressed && styles.apretado]}
    >
      <Text style={[styles.textoDelBoton, !secundario && styles.textoPrincipal]} maxFontSizeMultiplier={1.6}>
        {texto}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  encabezado: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    minHeight: ENCABEZADO,
    paddingHorizontal: LADO,
    alignItems: 'flex-end',
  },
  zonaDeCerrar: { width: 44, height: 44, marginRight: -6, alignItems: 'center', justifyContent: 'center' },
  cerrar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.fillMuted, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  contenido: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: LADO, paddingBottom: 8 },
  titulo: { fontSize: 28, fontWeight: '700', color: colors.text, marginTop: SEPARACION },
  frase: { fontSize: 17, lineHeight: RENGLON_DE_LA_FRASE, color: colors.textMuted },
  miniaturas: { flexDirection: 'row', gap: ENTRE_MINIATURAS, marginTop: SEPARACION },
  pie: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    gap: ENTRE_BOTONES,
    paddingHorizontal: LADO,
    paddingTop: AIRE_ARRIBA,
  },
  boton: { minHeight: ALTO_DEL_BOTON, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  principal: { backgroundColor: colors.primary },
  textoDelBoton: { fontSize: 17, fontWeight: '600', color: colors.link, textAlign: 'center' },
  textoPrincipal: { color: colors.onPrimary },
  apretado: { opacity: 0.7 },
}));
