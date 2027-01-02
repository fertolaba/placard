import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LugarDeAccesorio } from '../../domain/entities/Garment';
import { lugarDeAccesorio, tapaLasMedias } from '../../domain/services/accesoriosDelLook';
import { ordenarAccesorios } from '../../domain/services/ordenarAccesorios';
import { matchDe } from '../combinar/match';
import { FilaDeAccesorios } from '../components/armar/FilaDeAccesorios';
import { HojaDeAccesorio } from '../components/armar/HojaDeAccesorio';
import { estaEnBlanco, HojaDeGuardar } from '../components/armar/HojaDeGuardar';
import { LienzoDeOutfit } from '../components/armar/LienzoDeOutfit';
import { ALTO_DEL_TEXTO_DE_ARMAR, altoDelLienzoDeArmar, SEPARACION } from '../components/armar/medidasDelLienzo';
import { vibrarSuave } from '../components/armar/vibracion';
import { BarraDeAtras } from '../components/BarraDeAtras';
import { TextoDelLook } from '../components/combinar/TextoDelLook';
import { StateMessage } from '../components/StateMessage';
import { Toast } from '../components/Toast';
import { useAnuncioDeArmado } from '../hooks/useAnuncioDeArmado';
import { useArmarOutfit } from '../hooks/useArmarOutfit';
import { useAviso } from '../hooks/useAviso';
import { nombreALaVista, pedidoDeArmar, type PedidoDeArmar } from '../outfits/armado';
import { SAVE_ERROR_MESSAGE } from '../outfits/deckSave';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

const MAX_CONTENT_WIDTH = 480;
const LADO = 16; // el lienzo no llega al borde: ahí empieza el gesto de volver del iPhone
/** Lo que tarda en bajar la hoja: recién después se cambia de pantalla. */
const HOJA_MS = 320;

/**
 * "Armá tu outfit": la persona combina a mano sus prendas. Con `id`, edita uno propio. Con `desde`, abre con lo de
 * un guardado que no armó ella, sin editarlo. Con `fija`, abre con esa prenda y el candado
 * puesto; `prendas` son las del outfit con el que abre, separadas por coma.
 */
export function ArmarOutfitScreen() {
  const { id, desde, fija, prendas } = useLocalSearchParams<{ id?: string; desde?: string; fija?: string; prendas?: string }>();
  const pedido = useMemo(() => pedidoDeArmar({ id, desde, fija, prendas }), [id, desde, fija, prendas]);
  return <Armar key={[id, desde, fija, prendas].join('|')} pedido={pedido} />;
}

function Armar({ pedido }: { pedido: PedidoDeArmar }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { pantalla, mezclas, puedeMezclar, reintentar, elegir, alternarCandado, ponerAccesorio, nombrar, otraIdea, guardar } = useArmarOutfit(pedido);

  const [altoLibre, setAltoLibre] = useState(0); // 0 = todavía no se midió
  const [hoja, setHoja] = useState(false);
  const [lugar, setLugar] = useState<LugarDeAccesorio | null>(null); // el casillero con la hoja abierta
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saliendo, setSaliendo] = useState(false);
  const enCurso = useRef(false); // dos toques seguidos llegan antes de que el botón se dibuje apagado
  const { aviso, avisar } = useAviso();

  const listo = pantalla.fase === 'listo' ? pantalla : null;
  const prendas = listo ? [listo.combinacion.arriba.name, listo.combinacion.abajo.name, listo.combinacion.calzado?.name ?? 'Sin calzado'].join(', ') : '';
  const dicho = listo && (listo.lectura.aviso ? `${listo.lectura.titulo}. ${listo.lectura.aviso}` : listo.lectura.titulo);
  useAnuncioDeArmado(dicho, prendas, mezclas);

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/guardados'));
  const agregarPrenda = () => router.push('/add-garment'); // al guardarla, el placard se vuelve a leer y la pantalla cambia sola

  const cargarAccesorio = () => {
    setLugar(null); // la hoja es una ventana: se saca antes de cambiar de pantalla
    setTimeout(agregarPrenda, reducedMotion ? 0 : HOJA_MS);
  };

  const mezclar = () => {
    if (otraIdea()) vibrarSuave(); // una sola para las tres filas
    else avisar('Con lo que fijaste no hay otra combinación.');
  };

  const cerrarHoja = () => {
    setHoja(false);
    setError(null);
    if (listo?.armado.nombre != null && estaEnBlanco(listo.armado.nombre)) nombrar(null);
  };

  const guardarOutfit = async () => {
    if (enCurso.current) return;
    enCurso.current = true;
    setGuardando(true);
    setError(null);
    const resultado = await guardar();
    setGuardando(false);
    if (resultado.estado === 'error') {
      enCurso.current = false;
      if (hoja) setError(SAVE_ERROR_MESSAGE);
      else avisar(SAVE_ERROR_MESSAGE);
      return;
    }
    const { estado, outfit } = resultado;
    setSaliendo(true);
    setHoja(false);
    setTimeout(
      () => router.dismissTo({ pathname: '/guardados', params: estado === 'guardado' ? { guardado: outfit.id } : { abrir: outfit.id } }),
      reducedMotion || !hoja ? 0 : HOJA_MS,
    );
  };

  const barra = (
    <BarraDeAtras onAtras={volver}>
      <Text style={styles.encabezado} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4}>
        Armá tu outfit
      </Text>
    </BarraDeAtras>
  );

  if (!listo) {
    return (
      <View style={styles.screen}>
        {barra}
        {pantalla.fase === 'cargando' ? <ActivityIndicator style={styles.loader} color={colors.link} accessibilityLabel="Cargando tu ropa" /> : null}
        {pantalla.fase === 'falla' ? (
          <StateMessage
            title="No pudimos cargar tu ropa"
            detail="Revisá tu conexión a internet y probá de nuevo."
            actionLabel="Reintentar"
            onAction={reintentar}
          />
        ) : null}
        {pantalla.fase === 'faltan-prendas' ? (
          <StateMessage
            title="Cargá una prenda de arriba y una de abajo para armar tu primer outfit"
            actionLabel="Agregar una prenda"
            onAction={agregarPrenda}
          />
        ) : null}
        {pantalla.fase === 'no-esta' ? (
          <StateMessage title="Ese outfit ya no está en Guardados" actionLabel="Volver" onAction={volver} />
        ) : null}
      </View>
    );
  }

  const { filas, armado, combinacion, lectura, accesorios, placard } = listo;
  const look = [combinacion.arriba, combinacion.abajo, ...(combinacion.calzado ? [combinacion.calzado] : [])];
  // Con la misma ropa y otros accesorios hay algo para guardar. Y recién guardado, ya es uno de los guardados.
  const repetido = saliendo || guardando || listo.cambiaAccesorios ? null : listo.repetido;
  const guardarOPedirNombre = () => {
    if (repetido) router.dismissTo({ pathname: '/guardados', params: { abrir: repetido.id } });
    else if (listo.cambiaAccesorios) void guardarOutfit(); // ese ya tiene nombre
    else setHoja(true);
  };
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
            <LienzoDeOutfit
              filas={filas}
              armado={armado}
              mezclas={mezclas}
              ancho={ancho}
              alto={altoDelLienzoDeArmar(altoLibre, fontScale)}
              onElegir={elegir}
              onCandado={alternarCandado}
            />
            <View style={styles.accesorios}>
              <FilaDeAccesorios accesorios={accesorios} mediasTapadas={tapaLasMedias(combinacion.abajo)} ancho={ancho} onAbrir={setLugar} />
            </View>
            {/* En iPhone lo dice useAnuncioDeArmado. */}
            <View
              style={[styles.texto, { minHeight: ALTO_DEL_TEXTO_DE_ARMAR * fontScale }]}
              accessibilityLiveRegion={Platform.OS === 'ios' ? undefined : 'polite'}
            >
              <TextoDelLook lectura={lectura} match={matchDe(combinacion)} accesorios={accesorios.length} />
            </View>
          </>
        ) : null}
      </ScrollView>

      <View style={[styles.pie, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Pressable
          onPress={mezclar}
          disabled={!puedeMezclar}
          accessibilityRole="button"
          accessibilityLabel="Mezclar"
          accessibilityHint={puedeMezclar ? 'Cambia las prendas que no fijaste' : undefined}
          accessibilityState={{ disabled: !puedeMezclar }}
          style={({ pressed }) => [styles.mezclar, !puedeMezclar && styles.apagado, pressed && styles.apretado]}
        >
          <Ionicons name="shuffle" size={22} color={colors.link} />
          <Text style={styles.mezclarTexto} maxFontSizeMultiplier={MAX_ESCALA}>
            Mezclar
          </Text>
        </Pressable>
        <Pressable
          onPress={guardarOPedirNombre}
          disabled={saliendo || guardando}
          accessibilityRole="button"
          accessibilityHint={repetido ? 'Lo abre en Guardados' : undefined}
          style={({ pressed }) => [styles.guardar, repetido && styles.yaEsta, pressed && styles.apretado]}
        >
          {repetido ? <Ionicons name="checkmark" size={18} color={colors.link} /> : null}
          <Text style={[styles.guardarTexto, repetido && styles.yaEstaTexto]} maxFontSizeMultiplier={MAX_ESCALA}>
            {repetido ? 'Ya lo tenés guardado' : 'Guardar'}
          </Text>
        </Pressable>
      </View>

      {lugar ? (
        <HojaDeAccesorio
          key={lugar}
          lugar={lugar}
          opciones={ordenarAccesorios(placard.filter((garment) => lugarDeAccesorio(garment) === lugar), look)}
          elegida={accesorios.find((garment) => lugarDeAccesorio(garment) === lugar)?.id ?? null}
          onListo={(elegido) => ponerAccesorio(lugar, elegido)}
          onCargar={cargarAccesorio}
          onCerrada={() => setLugar(null)}
        />
      ) : null}
      <HojaDeGuardar
        visible={hoja}
        editando={pedido.propioId !== null}
        combinacion={combinacion}
        nombre={nombreALaVista(armado, lectura.titulo)}
        nombreDeLaApp={armado.nombre === null}
        guardando={guardando}
        error={error}
        onNombre={nombrar}
        onGuardar={() => void guardarOutfit()}
        onCerrar={cerrarHoja}
      />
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
  accesorios: { marginTop: SEPARACION },
  texto: { marginTop: SEPARACION, marginBottom: SEPARACION / 2 },
  pie: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: LADO,
    paddingTop: 8,
  },
  mezclar: {
    minHeight: BOTON,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: colors.primaryFill,
  },
  mezclarTexto: { fontSize: 17, fontWeight: '600', color: colors.link },
  apagado: { opacity: 0.4 },
  apretado: { opacity: 0.7 },
  guardar: {
    flex: 1,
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
  guardarTexto: { flexShrink: 1, fontSize: 17, fontWeight: '600', color: colors.onPrimary, textAlign: 'center' },
  yaEsta: { backgroundColor: colors.primaryFill },
  yaEstaTexto: { fontSize: 15, color: colors.link },
}));
