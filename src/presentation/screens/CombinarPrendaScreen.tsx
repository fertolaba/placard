import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Outfit } from '../../domain/entities/Outfit';
import { guardadoConEstasPrendas } from '../../domain/services/outfitsPropios';
import { conTu, loQueFalta, NADA_LE_VA } from '../combinar/frases';
import { faseDeCombinar, lugarDe, opcionesALaVista, type OpcionALaVista } from '../combinar/opciones';
import { ordenarPorMatch } from '../combinar/match';
import { ALTO_DEL_TEXTO, SEPARACION } from '../components/armar/medidasDelLienzo';
import { vibrarSuave } from '../components/armar/vibracion';
import { BarraDeAtras } from '../components/BarraDeAtras';
import { CarruselDeOpciones, type CarruselHandle } from '../components/combinar/CarruselDeOpciones';
import { FilaDeMiniaturas } from '../components/combinar/FilaDeMiniaturas';
import { altoDeLaOpcion } from '../components/combinar/medidasDeCombinar';
import { TextoDelLook } from '../components/combinar/TextoDelLook';
import { StateMessage } from '../components/StateMessage';
import { Toast } from '../components/Toast';
import { useAviso } from '../hooks/useAviso';
import { useOpcionesParaPrenda } from '../hooks/useOpcionesParaPrenda';
import { paramsConFijada } from '../outfits/armado';
import { ALREADY_SAVED_MESSAGE, SAVE_ERROR_MESSAGE, savedFromDeck } from '../outfits/deckSave';
import { LOOK_GUARDADO } from '../referentes/mensajes';
import { savedOutfitsSnapshot, toggleSavedOutfit, useSavedOutfits } from '../state/savedOutfits';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

const MAX_CONTENT_WIDTH = 480;
const LADO = 16; // el lienzo no llega al borde: ahí empieza el gesto de volver del iPhone

/** "¿Con qué la combino?": lo que mejor le va a una prenda del placard. `idea` es el id del outfit con el que abre. */
export function CombinarPrendaScreen() {
  const { id, idea } = useLocalSearchParams<{ id: string; idea?: string }>();
  // Con la clave, otra prenda empieza de cero.
  return <Combinar key={`${id}|${idea}`} id={id} idea={idea ?? null} />;
}

function Combinar({ id, idea }: { id: string; idea: string | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const { width, fontScale } = useWindowDimensions();

  const { opciones: leidas, status, reload } = useOpcionesParaPrenda(id);
  const fase = faseDeCombinar(leidas, status);
  const opciones = useMemo(() => (leidas ? ordenarPorMatch(opcionesALaVista(leidas)) : []), [leidas]);

  const [mirando, setMirando] = useState(idea);
  const lugar = lugarDe(opciones, mirando);
  const aLaVista = opciones[lugar] ?? null;
  if (aLaVista && aLaVista.id !== mirando) setMirando(aLaVista.id); // la que se miraba ya no está: ahora es la primera

  const guardados = useSavedOutfits();
  const yaEsta = (lista: typeof guardados, { garments }: Outfit) =>
    guardadoConEstasPrendas(
      lista,
      garments.map((garment) => garment.id),
    ) !== null;
  const guardado = aLaVista !== null && yaEsta(guardados, aLaVista.outfit);

  const [altoLibre, setAltoLibre] = useState(0); // 0 = todavía no se midió
  const carrusel = useRef<CarruselHandle>(null);
  const { aviso, avisar } = useAviso();

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const agregarPrenda = () => router.push('/add-garment'); // al guardarla, las opciones se calculan de nuevo solas
  const armar = (outfit?: Outfit) => {
    // El segundo de dos toques seguidos llega cuando la otra pantalla ya se está abriendo.
    if (navigation.isFocused()) router.push({ pathname: '/armar-outfit', params: paramsConFijada(id, outfit?.garments) });
  };

  /** El outfit que se ve: si el lienzo todavía se mueve, lo frena ahí. Si no, los botones usarían el de antes. */
  const elQueSeVe = (actual: OpcionALaVista): Outfit => {
    const quedo = carrusel.current?.parar() ?? null;
    const opcion = (quedo === null ? null : opciones[quedo]) ?? actual;
    setMirando(opcion.id);
    return opcion.outfit;
  };

  const guardar = async (outfit: Outfit) => {
    // toggle lo quitaría. Se mira en el momento: dos toques seguidos llegan antes de que la pantalla se dibuje de nuevo.
    if (yaEsta(savedOutfitsSnapshot(), outfit)) return avisar(ALREADY_SAVED_MESSAGE);
    vibrarSuave();
    avisar((await toggleSavedOutfit(savedFromDeck(outfit))) ? LOOK_GUARDADO : SAVE_ERROR_MESSAGE);
  };

  const encabezado = leidas ? conTu(leidas.prenda) : fase === 'cargando' ? null : '¿Con qué la combino?';
  const barra = (
    <BarraDeAtras onAtras={volver}>
      {encabezado ? (
        <Text style={styles.encabezado} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4}>
          {encabezado}
        </Text>
      ) : null}
    </BarraDeAtras>
  );

  if (!aLaVista) {
    return (
      <View style={styles.screen}>
        {barra}
        {/* Con letra grande, un mensaje largo se puede deslizar. */}
        <ScrollView alwaysBounceVertical={false} contentContainerStyle={{ paddingBottom: insets.bottom }}>
          {fase === 'cargando' ? <ActivityIndicator style={styles.loader} color={colors.link} accessibilityLabel="Buscando con qué va" /> : null}
          {fase === 'falla' ? (
            <StateMessage
              title="No pudimos buscar con qué va"
              detail="Revisá tu conexión a internet y probá de nuevo."
              actionLabel="Reintentar"
              onAction={reload}
            />
          ) : null}
          {fase === 'no-esta' ? <StateMessage title="Esa prenda ya no está en tu placard" actionLabel="Volver" onAction={volver} /> : null}
          {fase === 'falta-ropa' && leidas ? (
            <StateMessage title={loQueFalta(leidas) ?? ''} actionLabel="Agregar una prenda" onAction={agregarPrenda} />
          ) : null}
          {fase === 'nada-combina' ? (
            <StateMessage title={NADA_LE_VA} actionLabel="Armarlo a mano" onAction={() => armar()} />
          ) : null}
        </ScrollView>
      </View>
    );
  }

  const conMiniaturas = opciones.length > 1;
  const ancho = Math.min(width, MAX_CONTENT_WIDTH) - LADO * 2;

  return (
    <View style={styles.screen}>
      {barra}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.contenido}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        onLayout={({ nativeEvent }) => setAltoLibre(Math.floor(nativeEvent.layout.height))}
      >
        {altoLibre > 0 ? (
          <>
            <CarruselDeOpciones
              key={ancho}
              ref={carrusel}
              opciones={opciones}
              lugar={lugar}
              ancho={ancho}
              alto={altoDeLaOpcion(altoLibre, fontScale, conMiniaturas)}
              onVer={setMirando}
            />
            <View style={[styles.texto, { minHeight: ALTO_DEL_TEXTO * fontScale }]}>
              <TextoDelLook lectura={aLaVista.lectura} match={aLaVista.match} />
            </View>
            {conMiniaturas ? (
              <View style={styles.miniaturas}>
                <FilaDeMiniaturas opciones={opciones} lugar={lugar} ancho={ancho} onTocar={(cual) => carrusel.current?.mostrar(cual)} />
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <View style={[styles.pie, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Pressable
          onPress={() => armar(elQueSeVe(aLaVista))}
          accessibilityRole="button"
          accessibilityHint="Abre Armá tu outfit con estas prendas"
          style={({ pressed }) => [styles.cambiar, pressed && styles.apretado]}
        >
          <Text style={styles.cambiarTexto} maxFontSizeMultiplier={MAX_ESCALA}>
            Cambiar algo
          </Text>
        </Pressable>
        <Pressable
          onPress={() => void guardar(elQueSeVe(aLaVista))}
          accessibilityRole="button"
          accessibilityHint={guardado ? undefined : 'Lo suma a Guardados'}
          style={({ pressed }) => [styles.guardar, guardado && styles.yaEsta, pressed && styles.apretado]}
        >
          {guardado ? <Ionicons name="checkmark" size={20} color={colors.link} /> : null}
          <Text style={[styles.guardarTexto, guardado && styles.yaEstaTexto]} maxFontSizeMultiplier={MAX_ESCALA}>
            {guardado ? 'Guardado' : 'Guardar'}
          </Text>
        </Pressable>
      </View>
      {aviso ? <Toast key={aviso.vez} message={aviso.texto} placement="bajo-encabezado" /> : null}
    </View>
  );
}

const MAX_ESCALA = 1.6; // más grande, los botones le sacarían lugar al lienzo en un iPhone chico
const BOTON = 50;
const ANCHO_DE_ATRAS = 75; // para que el título quede en el medio de la pantalla

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  loader: { marginTop: 40 },
  encabezado: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.text, textAlign: 'center', paddingRight: ANCHO_DE_ATRAS },
  scroll: { flex: 1 },
  contenido: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: LADO, paddingTop: SEPARACION / 2 },
  texto: { marginTop: SEPARACION, marginBottom: SEPARACION / 2 },
  miniaturas: { marginTop: SEPARACION / 2, marginBottom: SEPARACION / 2 },
  pie: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: LADO,
    paddingTop: 8,
  },
  // Con letra grande se achica este, que tiene dos palabras: "Guardado" no se puede partir.
  cambiar: {
    flexShrink: 1,
    minHeight: BOTON,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.primaryFill,
  },
  cambiarTexto: { fontSize: 17, fontWeight: '600', color: colors.link, textAlign: 'center' },
  apretado: { opacity: 0.7 },
  guardar: {
    flexGrow: 1,
    minHeight: BOTON,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.primary,
  },
  guardarTexto: { fontSize: 17, fontWeight: '600', color: colors.onPrimary },
  // Más tranquilo que "Guardar": ya no hace falta tocarlo.
  yaEsta: { backgroundColor: colors.primaryFill },
  yaEstaTexto: { color: colors.link },
}));
