import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import { guardadoConEstasPrendas } from '../../domain/services/outfitsPropios';
import { fotoMasCercana } from '../../domain/services/recrearLook';
import { BarraDeAtras } from '../components/BarraDeAtras';
import { FotoDelLook } from '../components/looks/FotoDelLook';
import { CapturaDelLook } from '../components/recrear/CapturaDelLook';
import { DosMitades } from '../components/recrear/DosMitades';
import { ElegirPrenda } from '../components/recrear/ElegirPrenda';
import { FilaDePrenda } from '../components/recrear/FilaDePrenda';
import { StateMessage } from '../components/StateMessage';
import { Toast } from '../components/Toast';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { useAviso } from '../hooks/useAviso';
import { useEsperaLarga } from '../hooks/useEsperaLarga';
import { useFotoDeReferente } from '../hooks/useFotoDeReferente';
import { useGarments } from '../hooks/useGarments';
import { usePulso } from '../hooks/usePulso';
import { useTuVersion } from '../hooks/useTuVersion';
import { ALREADY_SAVED_MESSAGE, SAVE_ERROR_MESSAGE } from '../outfits/deckSave';
import { armarLookInspirado } from '../referentes/armarLookInspirado';
import { fuentesDe, idParaMirar, prendasALaVista, textoDeRuta } from '../referentes/fotosDeLaFicha';
import { lookParaGuardar } from '../referentes/guardarLook';
import {
  ESPERA_LARGA,
  ETIQUETA_ACCION,
  FOTO_QUE_NO_ESTA,
  LOOK_GUARDADO,
  MENSAJES_PRENDAS,
  MIRANDO_PRENDAS,
  NO_HAY_OTRA_COMBINACION,
  NO_SE_PUDO_COMPARTIR,
  type MensajeReferentes,
} from '../referentes/mensajes';
import { lineaDelLook, tituloDelLook } from '../referentes/textosDeRecrear';
import { filasDelLook, pantallaDeTuVersion, type FilaDeLook } from '../referentes/tuVersion';
import { usePrendasAnalizadas, usePrendasDeFoto, type EstadoPrendas } from '../state/prendasDeFoto';
import { savedOutfitsSnapshot, toggleSavedOutfit, useSavedOutfits } from '../state/savedOutfits';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';
import { SE_PUEDE_COMPARTIR } from '../utils/compartirImagen';

const MAX_CONTENT_WIDTH = 480;
const SIN_PRENDAS: readonly PrendaDeFoto[] = [];
const ALTO_DE_LAS_MITADES = 300;
const PARTE_DE_LA_PANTALLA = 0.42; // en un iPhone chico miden un poco menos: el título y las prendas tienen que asomar
const FILAS_EN_ESPERA = [0, 1, 2];

const CARGA_TU_ROPA = 'Cargá tu ropa para compararla';

/** El look de una foto armado con tu ropa, al lado del original. */
export function TuVersionScreen() {
  const ruta = useLocalSearchParams();
  const [id, foto, nombre] = [ruta.id, ruta.foto, ruta.nombre].map(textoDeRuta);
  // Con la clave, un link a otra foto empieza de cero: lo que se eligió era para la anterior.
  return <VersionAbierta key={`${id}|${foto}`} id={id} clave={foto} nombreDeRuta={nombre} />;
}

function VersionAbierta({ id, clave, nombreDeRuta }: { id: string; clave: string; nombreDeRuta: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { height } = useWindowDimensions();
  const { buscada, fotos, nombre, referente } = useFotoDeReferente(id, clave, nombreDeRuta);
  const foto = buscada.estado === 'lista' ? buscada.foto : null;

  const { estado, reintentar } = usePrendasDeFoto(id, idParaMirar(foto));
  const analizadas = usePrendasAnalizadas(id);
  const { garments, status: placard, reload } = useGarments('todo');
  const { look, propuesto, combinacion, cambiar, probarOtra } = useTuVersion(estado.fase === 'lista' ? estado.prendas : SIN_PRENDAS, garments);
  const pantalla = pantallaDeTuVersion({ estado, placard, cuantas: garments.length, look, propuesto });
  const comparado = pantalla === 'lejos' || pantalla === 'normal' ? look : null; // null = todavía no hay nada para comparar

  const guardados = useSavedOutfits();
  const paraGuardar = useMemo(() => look && lookParaGuardar(look, nombre), [look, nombre]);
  const guardado = paraGuardar !== null && guardadoConEstasPrendas(guardados, paraGuardar.garmentIds) !== null;

  const { aviso, avisar } = useAviso();
  const [cambiando, setCambiando] = useState<number | null>(null); // el lugar de la prenda, con la hoja abierta
  const [compartiendo, setCompartiendo] = useState(false);

  const mirando = pantalla === 'mirando';
  const tarda = useEsperaLarga(mirando);
  const pulso = usePulso(mirando);
  const espera = tarda ? ESPERA_LARGA : MIRANDO_PRENDAS;
  const mensaje = mensajeDe(estado);
  const noEsta = buscada.estado === 'no-esta';

  // El título y la cuenta cambian solos al cambiar una prenda o la combinación: VoiceOver lo dice.
  const cual = combinacion ? `Combinación ${combinacion.numero} de ${combinacion.de}. ` : '';
  useAnnouncement(
    noEsta
      ? FOTO_QUE_NO_ESTA.titulo
      : mirando
        ? espera
        : comparado
          ? `${cual}${tituloDelLook(comparado)}. ${lineaDelLook(comparado)}`
          : pantalla === 'placard-vacio'
            ? CARGA_TU_ROPA
            : (mensaje?.titulo ?? null),
  );

  const goBack = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/inspiracion/[id]', params: { id } }));
  const agregarPrenda = () => router.push('/add-garment'); // al guardarla, el placard se vuelve a leer y la pantalla cambia sola

  if (!foto) {
    return (
      <View style={styles.screen}>
        <BarraDeAtras onAtras={goBack} />
        {noEsta ? (
          <StateMessage title={FOTO_QUE_NO_ESTA.titulo} detail={FOTO_QUE_NO_ESTA.detalle} actionLabel={ETIQUETA_ACCION.volver} onAction={goBack} />
        ) : (
          <ActivityIndicator style={styles.loader} />
        )}
      </View>
    );
  }

  const fuentes = fuentesDe(foto.tarjeta);
  const listas = comparado && filasDelLook(comparado);
  // Con el placard vacío van las siluetas. Mientras carga no: parecería que falta todo.
  const aLaDerecha = pantalla === 'placard-vacio' ? look : comparado;

  const guardar = async () => {
    if (!paraGuardar) return;
    // toggle lo quitaría. Se mira en el momento: dos toques seguidos llegan antes de que la pantalla se dibuje de nuevo.
    if (guardadoConEstasPrendas(savedOutfitsSnapshot(), paraGuardar.garmentIds)) return avisar(ALREADY_SAVED_MESSAGE);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    avisar((await toggleSavedOutfit(paraGuardar)) ? LOOK_GUARDADO : SAVE_ERROR_MESSAGE);
  };

  const otraCombinacion = () => {
    if (!probarOtra()) avisar(NO_HAY_OTRA_COMBINACION);
  };

  /** La foto de este referente en la que más cerca se está. Reemplaza a la que estaba abierta: "Atrás" vuelve a la ficha. */
  const verUnoQueSiSePuede = () => {
    const cercana = fotoMasCercana(prendasALaVista(fotos, analizadas), garments, clave);
    if (cercana) router.dismissTo({ pathname: '/look/[id]', params: { id, foto: cercana, nombre } });
    else armarLookInspirado(router, referente);
  };

  const terminarDeCompartir = (salioBien: boolean) => {
    setCompartiendo(false);
    if (!salioBien) avisar(NO_SE_PUDO_COMPARTIR);
  };

  const filas = (lista: readonly FilaDeLook[], comoFaltante = false) => (
    <View style={styles.filas}>
      {lista.map(({ indice, recreada }) => (
        <FilaDePrenda key={indice} recreada={recreada} comoFaltante={comoFaltante} onPress={() => setCambiando(indice)} />
      ))}
    </View>
  );

  return (
    <View style={styles.screen}>
      {/* Debajo de todo lo demás, que es opaco: se dibuja, pero no se ve. */}
      {compartiendo && look ? <CapturaDelLook fuentes={fuentes} nombre={nombre} prendas={look.prendas} onFin={terminarDeCompartir} /> : null}

      <View style={styles.encima}>
        <BarraDeAtras onAtras={goBack}>
          {SE_PUEDE_COMPARTIR && comparado ? (
            <Pressable
              onPress={() => setCompartiendo(true)}
              disabled={compartiendo}
              accessibilityRole="button"
              accessibilityLabel={compartiendo ? 'Preparando la imagen' : 'Compartir'}
              accessibilityHint={compartiendo ? undefined : 'Arma una imagen con las dos versiones'}
              accessibilityState={{ disabled: compartiendo, busy: compartiendo }}
              style={({ pressed }) => [styles.compartir, pressed && styles.pressed]}
            >
              {compartiendo ? <ActivityIndicator size="small" color={colors.link} /> : <Ionicons name="share-outline" size={24} color={colors.link} />}
            </Pressable>
          ) : null}
        </BarraDeAtras>

        <View style={styles.scroll}>
          <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: comparado ? 24 : insets.bottom + 24 }]}>
            <DosMitades
              foto={<FotoDelLook fuentes={fuentes} />}
              nombre={nombre}
              prendas={aLaDerecha?.prendas ?? []}
              alto={Math.min(ALTO_DE_LAS_MITADES, Math.round(height * PARTE_DE_LA_PANTALLA))}
            />

            {mirando ? (
              <>
                <Text style={styles.espera} accessibilityLiveRegion="polite">
                  {espera}
                </Text>
                <Animated.View style={[styles.filas, pulso]} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  {FILAS_EN_ESPERA.map((fila) => (
                    <View key={fila} style={styles.filaEnEspera} />
                  ))}
                </Animated.View>
              </>
            ) : null}
            {mensaje ? (
              <StateMessage
                title={mensaje.titulo}
                detail={mensaje.detalle}
                actionLabel={mensaje.accion && ETIQUETA_ACCION[mensaje.accion]}
                onAction={mensaje.accion === 'reintentar' ? reintentar : goBack}
              />
            ) : null}
            {pantalla === 'placard-cargando' ? <ActivityIndicator style={styles.loader} /> : null}
            {pantalla === 'placard-falla' ? (
              <StateMessage
                title="No pudimos cargar tu ropa"
                detail="Revisá tu conexión a internet y probá de nuevo."
                actionLabel={ETIQUETA_ACCION.reintentar}
                onAction={reload}
              />
            ) : null}
            {pantalla === 'placard-vacio' ? <StateMessage title={CARGA_TU_ROPA} actionLabel="Agregar una prenda" onAction={agregarPrenda} /> : null}

            {comparado && listas ? (
              <>
                <Text style={styles.titulo} accessibilityRole="header">
                  {tituloDelLook(comparado)}
                </Text>
                <Text style={styles.linea}>{lineaDelLook(comparado)}</Text>
                {pantalla === 'normal' ? (
                  filas(listas.todas)
                ) : (
                  <>
                    <Text style={styles.seccion} accessibilityRole="header">
                      Lo que te falta
                    </Text>
                    {filas(listas.faltan, true)}
                    {listas.hay.length > 0 ? (
                      <>
                        <Text style={styles.seccion} accessibilityRole="header">
                          Lo que podés usar
                        </Text>
                        {filas(listas.hay)}
                      </>
                    ) : null}
                  </>
                )}
              </>
            ) : null}
          </ScrollView>
          {aviso ? <Toast key={aviso.vez} message={aviso.texto} /> : null}
        </View>

        {comparado ? (
          <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
            {pantalla === 'lejos' ? (
              <Pressable onPress={verUnoQueSiSePuede} accessibilityRole="button" style={({ pressed }) => [styles.cta, pressed && styles.pressed]}>
                <Text style={styles.ctaLabel} maxFontSizeMultiplier={MAX_ESCALA}>
                  Ver un look que sí podés armar
                </Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  onPress={otraCombinacion}
                  accessibilityRole="button"
                  accessibilityLabel="Probar otra combinación"
                  accessibilityHint="Arma el mismo look con otras prendas tuyas"
                  style={({ pressed }) => [styles.otra, pressed && styles.pressed]}
                >
                  <Ionicons name="shuffle" size={24} color={colors.link} />
                </Pressable>
                <Pressable
                  onPress={() => void guardar()}
                  accessibilityRole="button"
                  accessibilityHint={guardado ? undefined : 'Lo suma a Guardados'}
                  accessibilityState={{ selected: guardado }}
                  style={({ pressed }) => [styles.cta, guardado && styles.ctaGuardado, pressed && styles.pressed]}
                >
                  {guardado ? <Ionicons name="checkmark" size={20} color={colors.link} /> : null}
                  <Text style={[styles.ctaLabel, guardado && styles.ctaLabelGuardado]} maxFontSizeMultiplier={MAX_ESCALA}>
                    {guardado ? 'Guardado' : 'Guardar look'}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        ) : null}
      </View>

      {cambiando !== null && look?.prendas[cambiando] ? (
        <ElegirPrenda
          key={cambiando}
          prenda={look.prendas[cambiando].original}
          puesta={look.prendas[cambiando].garment}
          placard={garments}
          onUsar={(garmentId) => cambiar(cambiando, garmentId)}
          onAgregar={agregarPrenda}
          onCerrada={() => setCambiando(null)}
        />
      ) : null}
    </View>
  );
}

/** Por qué no se sabe qué lleva puesto. null = se sabe, o se está mirando. */
function mensajeDe(estado: EstadoPrendas): MensajeReferentes | null {
  if (estado.fase === 'falla') return MENSAJES_PRENDAS[estado.motivo];
  if (estado.fase === 'no-disponible') return MENSAJES_PRENDAS['no-disponible'];
  return estado.fase === 'lista' && estado.prendas.length === 0 ? MENSAJES_PRENDAS['sin-informacion'] : null;
}

const MAX_ESCALA = 1.8; // más grande, lo que queda fijo abajo le sacaría lugar a las prendas en un iPhone chico
const BOTON = 50;

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  encima: { flex: 1, backgroundColor: colors.background },
  loader: { marginTop: 40 },
  pressed: { opacity: 0.7 },
  compartir: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 4 },
  titulo: { fontSize: 28, fontWeight: '700', color: colors.text, marginTop: 18 },
  linea: { fontSize: 16, lineHeight: 22, color: colors.textMuted, marginTop: 4 },
  seccion: { fontSize: 20, fontWeight: '700', color: colors.text, marginTop: 22 },
  filas: { gap: 8, marginTop: 14 },
  espera: { fontSize: 17, fontWeight: '600', color: colors.text, marginTop: 18 },
  filaEnEspera: { height: 78, borderRadius: 16, backgroundColor: colors.line },
  footer: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: colors.background,
  },
  otra: { width: BOTON, minHeight: BOTON, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryFill },
  cta: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: BOTON,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  ctaLabel: { flexShrink: 1, fontSize: 17, fontWeight: '600', color: colors.onPrimary, textAlign: 'center' },
  // Más tranquilo que "Guardar look": ya no hace falta tocarlo.
  ctaGuardado: { backgroundColor: colors.primaryFill },
  ctaLabelGuardado: { color: colors.link },
}));
