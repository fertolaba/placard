import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View, type AccessibilityActionEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NO_COMBINAN, textoDeMatch } from '../combinar/match';
import { CarruselDeLienzos, type CarruselHandle } from '../components/armar/CarruselDeLienzos';
import { altoDelLienzo, ALTO_DEL_TEXTO, SEPARACION } from '../components/armar/medidasDelLienzo';
import { BarraDeAtras } from '../components/BarraDeAtras';
import { ALTO_DE_LA_FILA, FilaDeGuardados } from '../components/saved/FilaDeGuardados';
import { HojaPorQue } from '../components/saved/HojaPorQue';
import { LookEntero } from '../components/saved/LookEntero';
import { StateMessage } from '../components/StateMessage';
import { useEsperaLarga } from '../hooks/useEsperaLarga';
import { useGuardadosVivos } from '../hooks/useGuardadosVivos';
import { useLectorDePantalla } from '../hooks/useLectorDePantalla';
import { avisoDelGuardado, filtroDeRuta, matchesSavedFilter, savedOutfitView, type SavedOutfitView } from '../outfits/savedOutfitView';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

const MAX_CONTENT_WIDTH = 480;
const LADO = 16;
/** Los guardados se leen del teléfono: si en este rato no aparece, es que ya no está. */
const ESPERA_MS = 2000;
/** El que se ve y dos de cada lado. */
const VENTANA = 5;
const ACCIONES = [{ name: 'increment' }, { name: 'decrement' }];
const claveDe = (view: SavedOutfitView) => view.saved.id;

/** Un outfit guardado en grande. `filtro` es el que tenía Guardados: de ahí salen los otros, a los que se llega deslizando o con la fila de abajo. */
export function DetalleDeGuardadoScreen() {
  const { id, filtro } = useLocalSearchParams<{ id: string; filtro?: string }>();
  // Con la clave, otro outfit empieza de cero.
  return <Detalle key={`${id}|${filtro}`} id={id} filtro={filtro} />;
}

function Detalle({ id, filtro }: { id: string; filtro: string | undefined }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const { width, fontScale } = useWindowDimensions();
  const { vivos, total, wardrobe, status, reload } = useGuardadosVivos();

  const [mirando, setMirando] = useState(id);
  const [porQue, setPorQue] = useState(false);
  const [altoLibre, setAltoLibre] = useState(0); // 0 = todavía no se midió

  // No depende de `mirando`: con otra lista en cada paso, el lienzo saltaría en lugar de deslizarse.
  const views = useMemo(() => {
    const todos = vivos.flatMap((item) => savedOutfitView(item, wardrobe) ?? []);
    const delFiltro = todos.filter((view) => matchesSavedFilter(view, filtroDeRuta(filtro)));
    const esEl = ({ saved }: SavedOutfitView) => saved.id === id;
    return todos.some(esEl) && !delFiltro.some(esEl) ? todos : delFiltro;
  }, [vivos, wardrobe, filtro, id]);
  const lugar = views.findIndex(({ saved }) => saved.id === mirando);
  const view: SavedOutfitView | undefined = views[lugar];
  const carrusel = useRef<CarruselHandle>(null);
  const conLector = useLectorDePantalla();
  const noEsta = useEsperaLarga(total !== null && !view, ESPERA_MS);

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/guardados'));
  /** El segundo de dos toques seguidos llega cuando la otra pantalla ya se está abriendo. */
  const unaVez = (ir: () => void) => {
    if (navigation.isFocused()) ir();
  };

  const verFicha = useCallback(
    (prenda: string) => {
      if (navigation.isFocused()) router.push({ pathname: '/garment/[id]', params: { id: prenda } });
    },
    [navigation, router],
  );
  const tocarMiniatura = useCallback((cual: number) => carrusel.current?.mostrar(cual), []);

  if (!view) {
    return (
      <View style={styles.screen}>
        <BarraDeAtras onAtras={volver} />
        {total === null && status === 'error' ? (
          <StateMessage
            title="No pudimos cargar tus guardados"
            detail="Revisá tu conexión a internet y probá de nuevo."
            actionLabel="Reintentar"
            onAction={reload}
          />
        ) : noEsta ? (
          <StateMessage title="Ese outfit ya no está en Guardados" actionLabel="Volver" onAction={volver} />
        ) : (
          <ActivityIndicator style={styles.loader} color={colors.link} accessibilityLabel="Cargando el outfit" />
        )}
      </View>
    );
  }

  const { title, variant } = view;
  const conFila = views.length > 1;
  const ancho = Math.min(width, MAX_CONTENT_WIDTH) - LADO * 2;
  const alto = altoDelLienzo(altoLibre - (conFila ? ALTO_DE_LA_FILA + SEPARACION : 0), fontScale);
  const estado = !variant.complete ? 'Incompleto' : avisoDelGuardado(view) !== null ? NO_COMBINAN : null;

  /** Si el lienzo todavía se mueve, lo frena ahí. Si no, los botones usarían el de antes. */
  const elQueSeVe = (): SavedOutfitView => {
    const quedo = carrusel.current?.parar() ?? null;
    const visto = (quedo === null ? null : views[quedo]) ?? view;
    setMirando(visto.saved.id);
    return visto;
  };
  const cambiarConVoiceOver = ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    const otro = views[lugar + (actionName === 'increment' ? 1 : -1)];
    if (otro) setMirando(otro.saved.id);
  };

  // Se quita en Guardados y no acá: ahí está su "Deshacer".
  const quitar = () => unaVez(() => router.dismissTo({ pathname: '/guardados', params: { quitar: elQueSeVe().saved.id } }));
  const cambiar = () =>
    unaVez(() => {
      const { saved, propio } = elQueSeVe();
      router.push({ pathname: '/armar-outfit', params: propio ? { id: saved.id } : { desde: saved.id } });
    });
  const explicar = () => {
    elQueSeVe();
    setPorQue(true);
  };

  return (
    <View style={styles.screen}>
      <BarraDeAtras onAtras={volver}>
        <Text
          style={styles.cuenta}
          // Con VoiceOver, acá se pasa de outfit: las prendas del lienzo se leen una por una.
          accessibilityRole={conFila ? 'adjustable' : undefined}
          accessibilityLabel="Outfit"
          accessibilityValue={{ text: `${lugar + 1} de ${views.length}, ${title}` }}
          accessibilityActions={conFila ? ACCIONES : undefined}
          onAccessibilityAction={cambiarConVoiceOver}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          maxFontSizeMultiplier={1.4}
        >
          {lugar + 1} de {views.length}
        </Text>
        <View style={styles.derecha}>
          <Pressable
            onPress={quitar}
            accessibilityRole="button"
            accessibilityLabel={`Quitar de guardados: ${title}`}
            style={({ pressed }) => [styles.corazon, pressed && styles.apretado]}
          >
            <Ionicons name="heart" size={24} color={colors.primary} />
          </Pressable>
        </View>
      </BarraDeAtras>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.contenido}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        onLayout={({ nativeEvent }) => setAltoLibre(Math.floor(nativeEvent.layout.height))}
      >
        {altoLibre > 0 ? (
          <>
            <CarruselDeLienzos
              key={ancho}
              ref={carrusel}
              items={views}
              claveDe={claveDe}
              lugar={lugar}
              ancho={ancho}
              alto={alto}
              ventana={VENTANA}
              seDesliza={!conLector} // el gesto de tres dedos podría dejarlo entre dos outfits
              dibujar={(item, cual) => <LookEntero view={item} ancho={ancho} alto={alto} activo={cual === lugar} onVerFicha={verFicha} />}
              onVer={(cual) => setMirando(views[cual].saved.id)}
            />
            <View style={[styles.texto, { minHeight: ALTO_DEL_TEXTO * fontScale }]}>
              <View style={styles.izquierda}>
                <Text
                  style={styles.titulo}
                  accessibilityRole="header"
                  numberOfLines={fontScale > 1.2 ? 2 : 1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {title}
                </Text>
                <Pressable
                  onPress={explicar}
                  accessibilityRole="button"
                  accessibilityLabel="Por qué combina"
                  style={({ pressed }) => [styles.porQue, pressed && styles.apretado]}
                >
                  <Text style={styles.porQueTexto}>Por qué combina ›</Text>
                </Pressable>
              </View>
              {estado ? (
                <Text style={styles.estado} maxFontSizeMultiplier={1.4}>
                  {estado}
                </Text>
              ) : (
                <View accessible accessibilityLabel={textoDeMatch(variant.matchPercent)} style={styles.match}>
                  <Text style={styles.porcentaje} maxFontSizeMultiplier={1.4}>
                    {variant.matchPercent}%
                  </Text>
                  <Text style={styles.palabra} maxFontSizeMultiplier={1.4}>
                    match
                  </Text>
                </View>
              )}
            </View>
            {conFila ? (
              <View style={styles.fila}>
                <FilaDeGuardados views={views} lugar={lugar} onTocar={tocarMiniatura} />
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <View style={[styles.pie, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Pressable
          onPress={cambiar}
          accessibilityRole="button"
          accessibilityHint="Abre Armá tu outfit con estas prendas"
          style={({ pressed }) => [styles.cambiar, pressed && styles.apretado]}
        >
          <Text style={styles.cambiarTexto} maxFontSizeMultiplier={1.6}>
            Cambiar algo
          </Text>
        </Pressable>
      </View>
      <HojaPorQue view={view} visible={porQue} onCerrar={() => setPorQue(false)} />
    </View>
  );
}

const ANCHO_DE_ATRAS = 75; // lo mismo a la derecha, para que "1 de 11" quede en el medio de la pantalla

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  loader: { marginTop: 40 },
  cuenta: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.text, textAlign: 'center' },
  derecha: { width: ANCHO_DE_ATRAS, alignItems: 'flex-end' },
  corazon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  contenido: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: LADO, paddingTop: SEPARACION / 2 },
  texto: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: SEPARACION, marginBottom: SEPARACION / 2 },
  izquierda: { flex: 1 },
  titulo: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.text },
  porQue: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingRight: 12 },
  porQueTexto: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.link },
  match: { alignItems: 'flex-end' },
  porcentaje: { fontSize: 28, lineHeight: 32, fontWeight: '700', color: colors.text },
  palabra: { fontSize: 13, lineHeight: 16, color: colors.textMuted },
  estado: { fontSize: 15, lineHeight: 28, fontWeight: '700', color: colors.text },
  fila: { marginTop: SEPARACION / 2, marginBottom: SEPARACION / 2 },
  pie: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: LADO, paddingTop: 8 },
  cambiar: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.primary,
  },
  cambiarTexto: { fontSize: 17, fontWeight: '600', color: colors.onPrimary, textAlign: 'center' },
  apretado: { opacity: 0.7 },
}));
