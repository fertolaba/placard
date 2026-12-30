import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ESTILO_OUTFIT, esIdDeWikidata, type Referente } from '../../domain/entities/Referente';
import { calcularMatch } from '../../domain/services/calcularMatch';
import { aplicarVersion } from '../../domain/services/versionReferente';
import { FichaCreditos } from '../components/FichaCreditos';
import { FichaPlaceholder } from '../components/FichaPlaceholder';
import { FormGroup } from '../components/FormGroup';
import { MiReferenteButton } from '../components/MiReferenteButton';
import { ReferenteGarmentGrid } from '../components/ReferenteGarmentGrid';
import { ReferenteHero } from '../components/ReferenteHero';
import { ReferenteLooks } from '../components/ReferenteLooks';
import { SaveButton } from '../components/SaveButton';
import { StateMessage } from '../components/StateMessage';
import { Toast } from '../components/Toast';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { useAviso } from '../hooks/useAviso';
import { useFichaReferente } from '../hooks/useFichaReferente';
import { useReferentes } from '../hooks/useReferentes';
import { toggleReferenteGuardado, useReferentesGuardados } from '../hooks/useReferentesGuardados';
import { descripcionDeClave } from '../referentes/claves';
import { fotoDeParametro } from '../referentes/fotoReferente';
import { avisoDeArmar, avisoDeCambio, ETIQUETA_ACCION, mensajeDeCambio, MENSAJES_FICHA } from '../referentes/mensajes';
import { useFotosPropias } from '../state/fotosPropias';
import { useLooksReferente } from '../state/looksReferente';
import { agregarMiReferente, quitarMiReferente } from '../state/misReferentes';
import { useVersionPersonal } from '../state/versionesReferente';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

const MAX_CONTENT_WIDTH = 480;
const SIDE_PADDING = 20;
/** Si la ficha se rehace mientras se mira, lo que se está viendo no se corre aunque cambie el alto de lo de arriba. */
const MISMO_LUGAR = { minIndexForVisible: 0 };

export function ReferenteDetailScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { id, nombre, foto } = useLocalSearchParams<{ id: string; nombre?: string; foto?: string }>();
  const { items, garments, status, reload } = useReferentes();
  const guardados = useReferentesGuardados();

  // Los del buscador que todavía no están en la lista: su ficha se pide aparte y, si nadie la pidió antes, se arma ahora.
  const delBuscador = esIdDeWikidata(id);
  const { referente: fichaPedida, agregado, motivo, reintentar } = useFichaReferente(delBuscador ? id : null);
  // La versión que armó la cuenta con las fotos que eligió. Se aplica al mostrar: `ficha` es siempre la original.
  const { version, sePuedeElegir, armando: armandoVersion, fallida } = useVersionPersonal(delBuscador ? id : null);
  // Recién con la ficha: si es nueva, sus fotos se eligen en ese mismo pedido. Al elegirlas la ficha puede rehacerse.
  const looks = useLooksReferente(fichaPedida ? id : null, version);
  const ficha = looks.estado.ficha ?? fichaPedida;
  const enLista = items.find(({ referente }) => referente.id === id); // ya viene con su versión
  const item = useMemo(() => {
    if (enLista || !ficha) return enLista;
    const referente = aplicarVersion(ficha, version);
    return { referente, match: calcularMatch(referente, garments) };
  }, [enLista, ficha, version, garments]);
  const armando = delBuscador && !agregado && motivo === null && status !== 'error' && (ficha === null || status === 'loading');
  const [seArmo, setSeArmo] = useState(false); // la ficha viene de su placeholder
  if (armando && !seArmo) setSeArmo(true);
  // Se piden al abrir la pantalla, sin esperar a la ficha: cuando se dibuja, casi siempre ya están.
  const fotosPropias = useFotosPropias(id);
  const falla = motivo ? MENSAJES_FICHA[motivo] : null;
  useAnnouncement(falla?.titulo ?? null);

  const saved = item !== undefined && guardados.has(item.referente.id);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/inspiracion'));
  const alTocar = {
    reintentar: () => {
      reintentar();
      if (status === 'error') reload();
    },
    'buscar-otra': () => router.dismissTo('/buscar-referente'), // vuelve al buscador con lo que ya estaba escrito
    volver: goBack,
  };

  const { aviso, avisar } = useAviso();

  // Si se cerró "Elegir fotos" y después falló, se dice acá. Con esa pantalla abierta, lo dice ella.
  const navigation = useNavigation();
  const yaVista = useRef(fallida);
  useEffect(() => {
    if (fallida === yaVista.current) return;
    yaVista.current = fallida;
    if (fallida && navigation.isFocused()) avisar(avisoDeArmar(fallida.motivo));
  }, [fallida, navigation, avisar]);

  const cambiarMiReferente = async (referente: Referente) => {
    const cambio = agregado ? 'quitar' : 'agregar';
    if (!agregado) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    avisar(avisoDeCambio(cambio, referente.nombre));
    const problema = await (agregado ? quitarMiReferente(referente.id) : agregarMiReferente(referente));
    if (problema) avisar(mensajeDeCambio(cambio, problema));
  };

  const elegirFotos = () => router.push({ pathname: '/elegir-fotos/[id]', params: { id, nombre: item?.referente.nombre ?? '' } });

  const armarLook = () => {
    if (!item) return;
    const estilo = ESTILO_OUTFIT[item.referente.estilo];
    // Con el referente, Outfits arma las variantes solo con prendas que van con su formalidad y su estampado.
    router.navigate({ pathname: '/outfits', params: estilo ? { estilo, referente: item.referente.id } : {} });
  };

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
        {item && ficha && delBuscador && !falla && (
          <MiReferenteButton
            nombre={item.referente.nombre}
            agregado={agregado}
            color={colors.link}
            onPress={() => void cambiarMiReferente(ficha)} // la original: "mis referentes" no guarda versiones
          />
        )}
        {item && !delBuscador && (
          <SaveButton
            nombre={item.referente.nombre}
            saved={saved}
            color={colors.link}
            onPress={() => toggleReferenteGuardado(item.referente.id)}
          />
        )}
      </View>

      {armando && <FichaPlaceholder referenteId={id} nombre={nombre ?? ''} foto={fotoDeParametro(foto)} conLooks={fotosPropias.estado.fase !== 'no-disponible'} />}
      {falla && (
        <StateMessage
          title={falla.titulo}
          detail={falla.detalle}
          actionLabel={falla.accion && ETIQUETA_ACCION[falla.accion]}
          onAction={falla.accion && alTocar[falla.accion]}
        />
      )}
      {!falla && !armando && status === 'loading' && <ActivityIndicator style={styles.loader} />}
      {!falla && status === 'error' && (
        <StateMessage
          title="No pudimos cargar este referente"
          detail="Revisá tu conexión a internet y probá de nuevo."
          actionLabel="Reintentar"
          onAction={reload}
        />
      )}
      {!falla && !armando && status === 'ready' && !item && (
        <StateMessage title={MENSAJES_FICHA['no-encontrado'].titulo} detail={MENSAJES_FICHA['no-encontrado'].detalle} />
      )}

      {!falla && status === 'ready' && item && (
        <>
          <View style={styles.scroll}>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.content}
              maintainVisibleContentPosition={MISMO_LUGAR}
            >
              <ReferenteHero
                referenteId={item.referente.id}
                nombre={item.referente.nombre}
                iniciales={item.referente.iniciales}
                color={item.referente.colorAvatar}
                foto={item.referente.foto?.url}
              >
                <View style={styles.tags}>
                  {item.referente.etiquetas.map((etiqueta) => (
                    <View key={etiqueta} style={styles.tag}>
                      <Text style={styles.tagLabel}>{etiqueta}</Text>
                    </View>
                  ))}
                </View>
              </ReferenteHero>

              <ReferenteLooks
                key={item.referente.id}
                referenteId={item.referente.id}
                nombre={item.referente.nombre}
                sidePadding={SIDE_PADDING}
                propias={fotosPropias}
                looks={looks}
                version={version ?? null}
                armando={armandoVersion}
                onElegir={sePuedeElegir && !looks.estado.cargando ? elegirFotos : null} // mientras la IA elige, todavía no están
                yaEsperaba={seArmo}
                onAviso={avisar}
              />

              <Text style={styles.sectionTitle} accessibilityRole="header">
                Su estilo en {item.referente.claves.length} claves
              </Text>
              <FormGroup>
                {item.referente.claves.map((clave) => (
                  <View key={clave.titulo} style={styles.clave}>
                    <Text style={styles.claveTitle}>{clave.titulo}</Text>
                    <Text style={styles.claveDetail}>{descripcionDeClave(clave.descripcion)}</Text>
                  </View>
                ))}
              </FormGroup>

              <View style={styles.garmentsHeader}>
                <Text style={styles.garmentsTitle} accessibilityRole="header">
                  Tus prendas
                </Text>
                <Text style={styles.count}>
                  {item.match.tengo} de {item.match.total}
                </Text>
              </View>
              <ReferenteGarmentGrid
                match={item.match}
                width={Math.min(width, MAX_CONTENT_WIDTH) - SIDE_PADDING * 2}
              />

              <Text style={styles.notice}>Estilo orientativo: es una interpretación, no una lista oficial de lo que usa.</Text>
              <FichaCreditos referente={item.referente} />
            </ScrollView>
            {aviso ? <Toast key={aviso.vez} message={aviso.texto} /> : null}
          </View>

          <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
            <Pressable
              onPress={armarLook}
              accessibilityRole="button"
              accessibilityHint="Abre Outfits con este estilo preseleccionado"
              style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
            >
              <Text style={styles.ctaLabel}>Armar un look inspirado</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingRight: 8 },
  backLabel: { fontSize: 17, color: colors.link },
  pressed: { opacity: 0.7 },
  loader: { marginTop: 40 },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: SIDE_PADDING, paddingBottom: 24 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  tag: { backgroundColor: colors.primaryFill, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagLabel: { fontSize: 12, fontWeight: '600', color: colors.link },
  sectionTitle: { fontSize: 20, fontWeight: '700', color: colors.text, marginTop: 22, marginBottom: 10 },
  clave: { flex: 1, paddingVertical: 10 },
  claveTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  claveDetail: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  garmentsHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2, marginBottom: 10 },
  garmentsTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  count: { fontSize: 14, color: colors.textMuted },
  notice: { fontSize: 12, color: colors.textMuted, marginTop: 18 },
  footer: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: SIDE_PADDING,
    paddingTop: 12,
    backgroundColor: colors.background,
  },
  cta: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  ctaLabel: { fontSize: 17, fontWeight: '600', color: colors.onPrimary },
}));
