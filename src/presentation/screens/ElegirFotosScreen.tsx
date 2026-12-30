import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_FOTOS_VERSION, MIN_FOTOS_VERSION } from '../../domain/entities/VersionReferente';
import { FotoElegible } from '../components/looks/FotoElegible';
import { FotoComprobada } from '../components/looks/FotoEntera';
import { LOOK_HEIGHT, LOOK_RADIUS, LOOK_WIDTH } from '../components/looks/medidas';
import { VisorDeLook } from '../components/looks/VisorDeLook';
import { StateMessage } from '../components/StateMessage';
import { Toast } from '../components/Toast';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { useAviso } from '../hooks/useAviso';
import { useElegirFotos } from '../hooks/useElegirFotos';
import { useEsperaLarga } from '../hooks/useEsperaLarga';
import { usePulso } from '../hooks/usePulso';
import { imagenesDelVisor } from '../referentes/lugaresDeLooks';
import {
  ARMANDO_VERSION,
  BUSCANDO_FOTOS,
  ESPERA_LARGA,
  ETIQUETA_ACCION,
  MENSAJES_CANDIDATAS,
  type MensajeReferentes,
} from '../referentes/mensajes';
import { porComprobar, type FotoParaElegir } from '../referentes/seleccionDeFotos';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';
import { confirmDestructive } from '../utils/confirm';

const MAX_CONTENT_WIDTH = 480;
const SIDE_PADDING = 20;
const GAP = 12;
const EN_ESPERA = [0, 1, 2, 3];

const TITULO = '¿Qué looks te gustan?';
const SUBTITULO = `Elegí entre ${MIN_FOTOS_VERSION} y ${MAX_FOTOS_VERSION} y armamos su estilo con esas fotos`;
const NO_CARGARON: MensajeReferentes = {
  titulo: 'No pudimos cargar las fotos',
  detalle: 'Revisá tu internet y probá de nuevo.',
  accion: 'reintentar',
};

/** Por lugar: cada renglón son dos fotos, y con sus ids, si cambiara una se dibujaría de nuevo también la otra. */
const claveDelLugar = (_: FotoParaElegir, lugar: number) => String(lugar);

/** Las fotos que encontró el buscador, para que cada cuenta arme su versión del estilo con las que le gustan. */
export function ElegirFotosScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const { id, nombre } = useLocalSearchParams<{ id: string; nombre?: string }>();

  const goBack = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/inspiracion/[id]', params: { id } }));
  const { aviso, avisar } = useAviso();
  const {
    cargando,
    motivo,
    seleccion,
    alTocar,
    alCargar,
    alCaer,
    reintentar,
    puedeBuscarMas,
    buscandoMas,
    sumadas,
    buscarMas,
    sePuedeArmar,
    armar,
    hayVersion,
    volverALaOriginal,
    tarea,
  } = useElegirFotos(id, avisar, () => {
    if (navigation.isFocused()) goBack(); // si ya se había cerrado, la ficha se actualiza igual
  });
  const [grande, setGrande] = useState<FotoParaElegir | null>(null);
  const verGrande = useCallback((item: FotoParaElegir) => setGrande(item), []);

  const { fotos, elegidas, caidas } = seleccion;
  const seVen = !cargando && motivo === null && fotos.length > 0;
  const ancho = Math.floor((Math.min(width, MAX_CONTENT_WIDTH) - SIDE_PADDING * 2 - GAP) / 2);
  const alto = Math.round((ancho * LOOK_HEIGHT) / LOOK_WIDTH); // la misma forma que en "Looks"
  const pulso = usePulso(cargando);

  const tarda = useEsperaLarga(cargando || tarea !== null);
  const textoDeEspera = tarda ? ESPERA_LARGA : BUSCANDO_FOTOS;
  const textoDeTarea = tarea === 'volviendo' ? 'Volviendo a la original…' : tarda ? `${ARMANDO_VERSION} Puede tardar hasta un minuto.` : ARMANDO_VERSION;

  const mensaje = motivo ? MENSAJES_CANDIDATAS[motivo] : caidas.length > 0 ? NO_CARGARON : MENSAJES_CANDIDATAS['sin-informacion'];
  const alTocarMensaje = { reintentar, volver: goBack, 'buscar-otra': goBack };
  // Sin ninguna foto, buscar más es la salida: el botón va debajo del mensaje.
  const seBuscanMas = !cargando && motivo === null && puedeBuscarMas && (fotos.length > 0 || caidas.length === 0);
  const noAlcanzan = seVen && !puedeBuscarMas && fotos.length < MIN_FOTOS_VERSION;

  useAnnouncement(
    tarea ? textoDeTarea : cargando ? textoDeEspera : !seVen ? mensaje.titulo : sumadas > 0 ? 'Hay más fotos al final de la lista' : null,
  );

  const total = fotos.length;
  const bloqueada = tarea !== null;
  const renderFoto = useCallback(
    ({ item, index }: { item: FotoParaElegir; index: number }) => (
      <FotoElegible
        key={item.foto.id} // la clave de la lista es el lugar: otra foto en ese lugar empieza de cero
        item={item}
        numero={elegidas.indexOf(item.foto.id) + 1}
        etiqueta={`Foto ${index + 1} de ${total}${nombre ? ` de ${nombre}` : ''}`}
        ancho={ancho}
        alto={alto}
        bloqueada={bloqueada}
        onTocar={alTocar}
        onVer={verGrande}
        onCargada={alCargar}
        onCaida={alCaer}
      />
    ),
    [elegidas, total, nombre, ancho, alto, bloqueada, alTocar, verGrande, alCargar, alCaer],
  );

  const confirmarVolver = async () => {
    const seguro = await confirmDestructive(
      '¿Volver a la versión original?',
      'Se borra tu versión y se ven otra vez las fotos y el estilo de antes.',
      'Usar la original',
    );
    if (seguro) await volverALaOriginal();
  };

  const lejos = seVen ? porComprobar(seleccion) : undefined;

  return (
    <View style={styles.screen}>
      <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Atrás"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.link} />
          <Text style={styles.backLabel}>Atrás</Text>
        </Pressable>
      </View>

      <View style={styles.list}>
        {/* Las que venían marcadas pueden estar lejos, sin dibujar. Se prueban de a una: si no cargan, no se mandan. */}
        {lejos ? (
          <View style={styles.comprobacion} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <FotoComprobada
              key={`${lejos.foto.id}-${lejos.version}`}
              look={lejos.foto}
              version={lejos.version}
              onCargada={(version) => alCargar(lejos.foto.id, version)}
              onCaida={(version) => alCaer(lejos.foto.id, version)}
            />
          </View>
        ) : null}

        <FlatList
          data={seVen ? fotos : []}
          keyExtractor={claveDelLugar}
          renderItem={renderFoto}
          numColumns={2}
          columnWrapperStyle={styles.fila}
          // Son fotos de hasta varios megas: se dibujan pocas de más.
          initialNumToRender={3}
          maxToRenderPerBatch={2}
          windowSize={3}
          ListHeaderComponent={
            <View style={styles.header}>
              <Text style={styles.title} accessibilityRole="header">
                {TITULO}
              </Text>
              <Text style={styles.subtitle}>{SUBTITULO}</Text>
              {hayVersion ? (
                <Pressable
                  onPress={() => void confirmarVolver()}
                  disabled={bloqueada}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: bloqueada }}
                  style={({ pressed }) => [styles.original, pressed && styles.pressed]}
                >
                  <Ionicons name="arrow-undo-outline" size={18} color={colors.link} />
                  <Text style={styles.originalLabel}>Volver a la versión original</Text>
                </Pressable>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            cargando ? (
              <View>
                <Text style={styles.espera} accessibilityLiveRegion="polite">
                  {textoDeEspera}
                </Text>
                <View style={styles.grilla} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  {EN_ESPERA.map((lugar) => (
                    <Animated.View key={lugar} style={[styles.lugar, { width: ancho, height: alto }, pulso]} />
                  ))}
                </View>
              </View>
            ) : (
              <View accessibilityLiveRegion="polite">
                <StateMessage
                  title={mensaje.titulo}
                  detail={mensaje.detalle}
                  actionLabel={mensaje.accion && !seBuscanMas ? ETIQUETA_ACCION[mensaje.accion] : undefined}
                  onAction={mensaje.accion && alTocarMensaje[mensaje.accion]}
                />
              </View>
            )
          }
          ListFooterComponent={
            <>
              {seBuscanMas ? (
                <Pressable
                  onPress={() => void buscarMas()}
                  disabled={buscandoMas || bloqueada}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: buscandoMas || bloqueada, busy: buscandoMas }}
                  style={({ pressed }) => [styles.mas, pressed && styles.pressed]}
                >
                  {buscandoMas ? <ActivityIndicator size="small" color={colors.link} /> : null}
                  <Text style={styles.masLabel}>{buscandoMas ? 'Buscando más fotos…' : 'Buscar más fotos'}</Text>
                </Pressable>
              ) : null}
              {noAlcanzan ? <Text style={styles.noAlcanzan}>No hay fotos suficientes para armar tu versión.</Text> : null}
            </>
          }
          style={[styles.list, bloqueada && styles.enPausa]}
          contentContainerStyle={styles.content}
        />
        {aviso ? <Toast key={aviso.vez} message={aviso.texto} /> : null}
      </View>

      {cargando || seVen || tarea ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          {tarea ? (
            <View accessible accessibilityRole="progressbar" accessibilityLabel={textoDeTarea} accessibilityLiveRegion="polite" style={styles.tarea}>
              <ActivityIndicator color={colors.link} />
              <Text style={styles.tareaLabel} maxFontSizeMultiplier={MAX_ESCALA}>
                {textoDeTarea}
              </Text>
            </View>
          ) : (
            <Pressable
              onPress={() => void armar()}
              disabled={!sePuedeArmar}
              accessibilityRole="button"
              accessibilityHint={
                sePuedeArmar ? undefined : elegidas.length < MIN_FOTOS_VERSION ? `Elegí por lo menos ${MIN_FOTOS_VERSION} fotos` : 'Esperá a que carguen las que elegiste'
              }
              accessibilityState={{ disabled: !sePuedeArmar }}
              style={({ pressed }) => [styles.cta, !sePuedeArmar && styles.ctaDisabled, pressed && styles.pressed]}
            >
              <Text style={styles.ctaLabel} maxFontSizeMultiplier={MAX_ESCALA}>
                {seVen && elegidas.length > 0 ? `Armar su estilo (${elegidas.length})` : 'Armar su estilo'}
              </Text>
            </Pressable>
          )}
        </View>
      ) : null}

      <VisorDeLook
        foto={
          grande
            ? {
                ...imagenesDelVisor(grande.foto, grande.version),
                etiqueta: nombre ? `Look de ${nombre}` : 'Look',
                look: null,
                soloEnDisco: true,
              }
            : null
        }
        onCerrar={() => setGrande(null)}
      />
    </View>
  );
}

const MAX_ESCALA = 1.8; // más grande, lo que queda fijo abajo le sacaría lugar a la grilla en un iPhone chico

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingRight: 8 },
  backLabel: { fontSize: 17, color: colors.link },
  pressed: { opacity: 0.7 },
  list: { flex: 1 },
  enPausa: { opacity: 0.5 },
  // Del tamaño de la ficha, porque ahí se tiene que ver bien.
  comprobacion: { position: 'absolute', width: LOOK_WIDTH, height: LOOK_HEIGHT, opacity: 0 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: SIDE_PADDING, paddingBottom: 24 },
  header: { paddingTop: 4, paddingBottom: 16 },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 15, lineHeight: 21, color: colors.textMuted, marginTop: 4 },
  original: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: 44, marginTop: 4, marginBottom: -8, paddingRight: 8 },
  originalLabel: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.link },
  fila: { gap: GAP, marginBottom: GAP },
  grilla: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  lugar: { borderRadius: LOOK_RADIUS, backgroundColor: colors.line },
  espera: { fontSize: 15, fontWeight: '600', color: colors.text, marginBottom: 12 },
  mas: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.primaryFill,
  },
  masLabel: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: colors.link, textAlign: 'center' },
  noAlcanzan: { fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: 8 },
  footer: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: SIDE_PADDING,
    paddingTop: 12,
    backgroundColor: colors.background,
  },
  // El botón y la espera miden lo mismo: al empezar, nada se corre.
  cta: { minHeight: 50, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  ctaDisabled: { opacity: 0.4 },
  ctaLabel: { fontSize: 17, fontWeight: '600', color: colors.onPrimary, textAlign: 'center' },
  tarea: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  tareaLabel: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.text },
}));
