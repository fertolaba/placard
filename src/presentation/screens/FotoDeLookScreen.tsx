import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LookReferente } from '../../domain/entities/Referente';
import { BarraDeAtras } from '../components/BarraDeAtras';
import { BotonSobreFoto } from '../components/looks/BotonSobreFoto';
import { FotoCaida } from '../components/looks/FotoCaida';
import { FotoDelLook } from '../components/looks/FotoDelLook';
import { MenuDeFoto, type OpcionDeMenu } from '../components/looks/MenuDeFoto';
import { LlevaPuesto } from '../components/recrear/LlevaPuesto';
import { StateMessage } from '../components/StateMessage';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { useEsperaLarga } from '../hooks/useEsperaLarga';
import { useFotoDeReferente } from '../hooks/useFotoDeReferente';
import { fuentesDe, idParaMirar, textoDeRuta, type FotoDeLaFicha } from '../referentes/fotosDeLaFicha';
import { avisoDeBorrado, avisoDeOcultar, ETIQUETA_ACCION, FOTO_QUE_NO_ESTA } from '../referentes/mensajes';
import { sePuedeRecrear } from '../referentes/tuVersion';
import { avisarEnLaFicha } from '../state/avisosDeFicha';
import { usePrendasDeFoto } from '../state/prendasDeFoto';
import { makeStyles } from '../theme/makeStyles';
import { abrirEnlace } from '../utils/abrirEnlace';
import { confirmDestructive } from '../utils/confirm';

const MAX_CONTENT_WIDTH = 480;
const RADIO_DE_LA_HOJA = 28;
const ALTO_MINIMO_DE_LA_FOTO = 0.42; // del alto de la pantalla: con letra grande se desliza la hoja, la foto no desaparece
const DEMORA_MS = 300; // lo que tarda en verse "Mirando…": si ya estaba analizada, o no se puede analizar, no aparece
const BOTON_SOBRE_FOTO = 44;

/** Un look de un referente: la foto entera, qué lleva puesto y el botón para armarlo con tu ropa. */
export function FotoDeLookScreen() {
  const ruta = useLocalSearchParams();
  const [id, foto, nombre] = [ruta.id, ruta.foto, ruta.nombre].map(textoDeRuta);
  // De un look que queda lejos se vuelve acá con otra foto, y la pantalla es la misma: con la clave, empieza de cero.
  return <FotoAbierta key={`${id}|${foto}`} id={id} clave={foto} nombreDeRuta={nombre} />;
}

function FotoAbierta({ id, clave, nombreDeRuta }: { id: string; clave: string; nombreDeRuta: string }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { height } = useWindowDimensions();
  const { buscada, nombre, looks, propias } = useFotoDeReferente(id, clave, nombreDeRuta);

  // Al ocultarla o borrarla sale de la ficha al instante: se sigue viendo mientras esta pantalla se va.
  const [saliente, setSaliente] = useState<FotoDeLaFicha | null>(null);
  const foto = saliente ?? (buscada.estado === 'lista' ? buscada.foto : null);
  // Se pide al abrir la foto: al tocar el botón, casi siempre ya está.
  const { estado, reintentar } = usePrendasDeFoto(id, idParaMirar(foto));
  const mirando = estado.fase === 'mirando';
  const yaTarda = useEsperaLarga(mirando, DEMORA_MS);
  // Hasta saber que está el SQL tampoco: sin él, la foto se abre como siempre. Si tocó "Reintentar", se ve enseguida.
  const [reintento, setReintento] = useState(false);
  const oculta = estado.fase === 'mirando' && !reintento && !(yaTarda && estado.confirmado);

  const [menuAbierto, setMenuAbierto] = useState(false);
  const [noCargo, setNoCargo] = useState(false);
  const [intento, setIntento] = useState(0);
  const noEsta = foto === null && buscada.estado === 'no-esta';
  useAnnouncement(noEsta ? FOTO_QUE_NO_ESTA.titulo : null);

  const volverAMirar = () => {
    setReintento(true);
    reintentar();
  };
  const goBack = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/inspiracion/[id]', params: { id } }));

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

  const { tarjeta, lugar } = foto;

  // Las dos vuelven a la ficha y avisan ahí cómo salió, también si falla cuando esta pantalla ya no está.
  const salir = () => {
    setSaliente(foto);
    goBack();
  };
  const ocultar = async (look: LookReferente) => {
    salir();
    avisarEnLaFicha(id, avisoDeOcultar(null));
    const motivo = await looks.ocultar(look);
    if (motivo) avisarEnLaFicha(id, avisoDeOcultar(motivo));
  };
  const borrar = async (claveDePropia: string) => {
    if (!(await confirmDestructive('¿Borrar esta foto?', 'No se puede deshacer.', 'Borrar'))) return;
    salir();
    const motivo = await propias.quitar(claveDePropia);
    if (motivo) avisarEnLaFicha(id, avisoDeBorrado(motivo));
  };

  const opciones: OpcionDeMenu[] =
    tarjeta.tipo === 'web'
      ? [
          {
            icon: 'open-outline',
            texto: 'Ver original',
            ayuda: `Abre la página de donde salió la foto: ${tarjeta.look.sitio}`,
            rol: 'link',
            onPress: () => abrirEnlace(tarjeta.look.paginaUrl),
          },
          {
            icon: 'eye-off-outline',
            texto: 'No es esta persona / No me gusta',
            ayuda: 'Saca la foto de tus looks',
            onPress: () => void ocultar(tarjeta.look),
          },
        ]
      : tarjeta.tipo === 'propia' && tarjeta.foto.foto !== null
        ? [
            {
              icon: 'trash-outline',
              texto: 'Borrar foto',
              ayuda: 'La saca de tus fotos',
              destructiva: true,
              onPress: () => void borrar(tarjeta.clave),
            },
          ]
        : [];

  const conBoton = sePuedeRecrear(estado);
  const margen = { top: insets.top, bottom: RADIO_DE_LA_HOJA };

  return (
    <View style={styles.screen}>
      <View style={[styles.foto, { flexBasis: Math.round(height * ALTO_MINIMO_DE_LA_FOTO) }]}>
        <View style={StyleSheet.absoluteFill} accessible accessibilityRole="image" accessibilityLabel={nombre ? `${lugar}. Foto de ${nombre}` : lugar}>
          <FotoDelLook key={intento} fuentes={fuentesDe(tarjeta)} aPantalla margen={margen} onFallo={() => setNoCargo(true)} />
        </View>
        {noCargo ? (
          <Pressable
            onPress={() => {
              setNoCargo(false);
              setIntento((actual) => actual + 1);
            }}
            accessibilityRole="button"
            accessibilityLabel="No se pudo cargar la foto. Reintentar"
            style={StyleSheet.absoluteFill}
          >
            <FotoCaida mensaje="No se pudo cargar." />
          </Pressable>
        ) : null}
        <View style={[styles.botones, { top: insets.top + 8 }]}>
          <BotonSobreFoto icon="chevron-back" etiqueta="Atrás" onPress={goBack} />
          {opciones.length > 0 ? (
            <BotonSobreFoto icon="ellipsis-horizontal" etiqueta="Más opciones" onPress={() => setMenuAbierto(true)} />
          ) : null}
        </View>
      </View>

      <View style={styles.hoja}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: conBoton ? 8 : insets.bottom + 24 }]}
          alwaysBounceVertical={false}
        >
          <Text style={styles.lugar}>{lugar}</Text>
          {nombre ? (
            <Text style={styles.nombre} accessibilityRole="header">
              {nombre}
            </Text>
          ) : null}
          {estado.fase === 'no-disponible' ? null : <LlevaPuesto estado={estado} oculta={oculta} onReintentar={volverAMirar} />}
        </ScrollView>
        {conBoton ? (
          <View
            style={[styles.footer, { paddingBottom: insets.bottom + 12 }, oculta && styles.oculto]}
            pointerEvents={oculta ? 'none' : 'auto'}
            accessibilityElementsHidden={oculta}
            importantForAccessibility={oculta ? 'no-hide-descendants' : 'auto'}
          >
            <Pressable
              onPress={() => router.navigate({ pathname: '/recrear/[id]', params: { id, foto: clave, nombre } })}
              accessibilityRole="button"
              accessibilityHint="Lo arma con la ropa de tu placard"
              style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
            >
              <Text style={styles.ctaLabel} maxFontSizeMultiplier={MAX_ESCALA}>
                Recreá este look
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <MenuDeFoto visible={menuAbierto} arriba={insets.top + 8 + BOTON_SOBRE_FOTO + 8} opciones={opciones} onCerrar={() => setMenuAbierto(false)} />
    </View>
  );
}

const MAX_ESCALA = 1.8; // más grande, lo que queda fijo abajo le sacaría lugar a la hoja en un iPhone chico

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  loader: { marginTop: 40 },
  // Ocupa lo que deja libre la hoja, y nunca menos que su base.
  foto: { flexGrow: 1, flexShrink: 0, overflow: 'hidden', backgroundColor: colors.surface },
  botones: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' },
  hoja: {
    flexShrink: 1,
    marginTop: -RADIO_DE_LA_HOJA,
    borderTopLeftRadius: RADIO_DE_LA_HOJA,
    borderTopRightRadius: RADIO_DE_LA_HOJA,
    overflow: 'hidden', // al deslizar, el texto no se sale por las esquinas
    backgroundColor: colors.background,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 22 },
  lugar: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  nombre: { fontSize: 28, fontWeight: '700', color: colors.text, marginTop: 2 },
  footer: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12 },
  oculto: { opacity: 0 },
  cta: { minHeight: 50, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  ctaLabel: { fontSize: 17, fontWeight: '600', color: colors.onPrimary, textAlign: 'center' },
  pressed: { opacity: 0.7 },
}));
