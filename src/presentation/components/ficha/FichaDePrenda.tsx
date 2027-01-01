import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { container } from '../../../core/di/container';
import { CATEGORY_ZONE, type Garment } from '../../../domain/entities/Garment';
import { botonDeLaFicha, type Ocupada } from '../../garmentForm/botonDeLaFicha';
import { editOf } from '../../garmentForm/garmentDraft';
import { guardarConFoto } from '../../garmentForm/guardarConFoto';
import { nombreDePrenda } from '../../garmentForm/nombreDePrenda';
import { useDiscardQuestion, useFormAnnouncements } from '../../garmentForm/useFormGuards';
import { useGarmentForm } from '../../garmentForm/useGarmentForm';
import { useAviso } from '../../hooks/useAviso';
import { notifyDataChanged } from '../../state/dataVersion';
import { decirQueNo, decirQueSi, escucharNombre, pedirModelo, useModeloDeCalzado } from '../../state/modeloDeCalzado';
import { borrarPrenda } from '../../state/savedOutfits';
import { makeStyles } from '../../theme/makeStyles';
import { useTheme } from '../../theme/ThemeProvider';
import { avisarEnCualquierPantalla, confirmDestructive } from '../../utils/confirm';
import { FotoEnLienzo } from '../armar/FotoEnLienzo';
import { BarraDeAtras } from '../BarraDeAtras';
import { ScanLine } from '../garmentForm/AnalyzingEffects';
import { AvisoDeVuelta } from '../garmentForm/AvisoDeVuelta';
import { BackgroundRemovalBar } from '../garmentForm/BackgroundRemovalBar';
import { BotonesDeFoto } from '../garmentForm/BotonesDeFoto';
import { FormFooter } from '../garmentForm/FormFooter';
import { GarmentDetails } from '../garmentForm/GarmentDetails';
import { OpenSheet } from '../garmentForm/OpenSheet';
import { TextAction } from '../garmentForm/TextAction';
import { MenuDeFoto, type OpcionDeMenu } from '../looks/MenuDeFoto';
import { Toast } from '../Toast';
import { BuscandoElModelo, PreguntaDelModelo } from './DebajoDelNombre';
import { altoDeLaFoto, anchoDelContenido, BARRA, LADO, MAX_CONTENT_WIDTH } from './medidasDeLaFicha';
import { AVISO_DEL_SI, avisoDePedir } from './textosDeModelo';

interface Props {
  prenda: Garment; // como estaba al abrir la ficha
  onVolver: () => void;
}

/** La ficha de una prenda guardada: se mira, se edita ahí mismo y se busca con qué combinarla. Al guardar sigue abierta. */
export function FichaDePrenda({ prenda, onVolver }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const router = useRouter();
  const navigation = useNavigation();
  const [guardada, setGuardada] = useState(prenda); // como quedó la última vez que se guardó
  const queEs = nombreDePrenda(guardada.subtipo);
  const form = useGarmentForm(guardada);
  const modelo = useModeloDeCalzado(guardada);
  const [ocupada, setOcupada] = useState<Ocupada | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<'prenda' | 'foto' | null>(null);
  const { aviso, avisar } = useAviso();
  const nombre = useRef<ViewInstance>(null);
  const enCurso = useRef(false); // dos toques seguidos llegan antes de que el botón se dibuje apagado

  // El nombre guardado cambió sin tocar "Guardar cambios": lo puso o lo deshizo la app, o la persona dijo que sí.
  const { dispatch } = form;
  useEffect(
    () =>
      escucharNombre(prenda.id, (name) => {
        setGuardada((antes) => ({ ...antes, name }));
        dispatch({ type: 'renombrada', name });
      }),
    [prenda.id, dispatch],
  );

  const { analyzing, foto } = form;
  const { draft, problem } = form.state;
  const shownError = form.problemToShow ?? error;
  useFormAnnouncements(form, shownError);
  // Mientras se guarda o se borra no se pregunta: el guardado sigue y, si falla, se avisa donde esté; borrar ya se confirmó.
  useDiscardQuestion(form.isDirty && ocupada === null, '¿Descartar los cambios?');

  const boton = botonDeLaFicha({
    category: guardada.category,
    subtipo: guardada.subtipo,
    cambios: form.isDirty || form.removal.removing,
    analizando: analyzing || modelo.respondiendo,
    ocupada,
  });

  const guardar = async () => {
    Keyboard.dismiss();
    const ficha = form.fichaAGuardar();
    if (!ficha || enCurso.current) return;
    enCurso.current = true;
    setOcupada('guardando');
    setError(null);
    try {
      const { prenda: actualizada, fotoNueva } = await guardarConFoto(
        ficha,
        (values) => container.updateGarment.execute(editOf(guardada, values)),
        container,
      );
      notifyDataChanged();
      if (form.renamed && modelo.pregunta !== null) decirQueNo(prenda.id); // le puso el suyo
      setGuardada(actualizada);
      form.markSaved(actualizada, fotoNueva);
      avisar('Cambios guardados');
    } catch {
      // "Acomodar mi calzado" pudo cambiar la foto con la ficha abierta: la que se quiso espejar ya no existe, y volver a probar fallaría siempre.
      const actual = ficha.refGuardada === null ? null : await container.getGarment.execute(prenda.id).catch(() => null);
      const cambio = actual !== null && actual.photoRef !== ficha.refGuardada;
      if (cambio) {
        setGuardada((antes) => ({ ...antes, photoRef: actual.photoRef, imageUri: actual.imageUri }));
        form.tomarFoto(actual.imageUri);
      }
      setError(cambio ? 'La foto cambió mientras la editabas. Fijate cómo quedó y probá de nuevo.' : 'No pudimos guardar los cambios. Probá de nuevo.');
      if (!navigation.isFocused()) {
        const quedo = queEs.plural ? 'quedaron como estaban' : 'quedó como estaba';
        avisarEnCualquierPantalla('No pudimos guardar los cambios', `${guardada.name} ${quedo}. Abri${queEs.pronombre} y probá de nuevo.`);
      }
    }
    setOcupada(null);
    enCurso.current = false;
  };

  const combinar = () => {
    // El segundo de dos toques seguidos llega cuando la otra pantalla ya se está abriendo.
    if (navigation.isFocused()) router.push({ pathname: '/combinar/[id]', params: { id: prenda.id } });
  };

  const borrar = async () => {
    const confirmed = await confirmDestructive(`¿Borrar ${queEs.conEsta}?`, 'Se borra también su foto y no se puede deshacer.', 'Borrar');
    if (!confirmed) return;
    setOcupada('borrando');
    setError(null);
    try {
      await borrarPrenda(prenda.id);
      notifyDataChanged();
      if (navigation.isFocused()) onVolver(); // si ya había vuelto por su cuenta, no hay que salir también de la otra pantalla
    } catch {
      setError(`No pudimos borrar ${queEs.conLa}. Probá de nuevo.`);
      setOcupada(null);
    }
  };

  const contestar = async (si: boolean) => {
    // Los botones se van al contestar: VoiceOver sigue en el nombre.
    if (Platform.OS !== 'web' && nombre.current) AccessibilityInfo.sendAccessibilityEvent(nombre.current, 'focus');
    if (!si) return decirQueNo(prenda.id);
    const resultado = await decirQueSi(guardada);
    if (resultado) avisar(AVISO_DEL_SI[resultado]);
  };

  const reconocer = async () => {
    const resultado = await pedirModelo(guardada);
    const texto = resultado && avisoDePedir(resultado);
    if (texto) avisar(texto);
  };

  // Con otro nombre escrito o con otra foto, los dos sin guardar, lo que se sabe del modelo no es de lo que se está viendo.
  const modeloAlDia = !form.renamed && !form.fotoNueva;
  const pregunta = modeloAlDia ? modelo.pregunta : null;

  const reconocerModelo: OpcionDeMenu = {
    icon: 'search-outline',
    texto: 'Reconocer modelo',
    ayuda: 'Busca la marca y el modelo con la foto',
    onPress: () => void reconocer(),
  };
  const deLaPrenda: OpcionDeMenu[] = [
    {
      icon: 'camera-outline',
      texto: foto ? 'Cambiar foto' : 'Agregar foto',
      ayuda: 'Abre las opciones de la foto',
      onPress: () => setMenu('foto'),
    },
    ...(modeloAlDia && modelo.sePuedePedir && !modelo.buscando ? [reconocerModelo] : []),
    {
      icon: 'trash-outline',
      texto: `Borrar ${queEs.nombre}`,
      ayuda: `Te pregunta antes de borrar${queEs.pronombre}`,
      destructiva: true,
      onPress: () => void borrar(),
    },
  ];
  const deLaFoto: OpcionDeMenu[] = [
    { icon: 'camera-outline', texto: 'Cámara', ayuda: 'Saca una foto nueva', onPress: () => void form.choosePhoto('camera') },
    { icon: 'images-outline', texto: 'Galería', ayuda: 'Elige una de tus fotos', onPress: () => void form.choosePhoto('library') },
  ];
  if (form.canRemoveBackground) {
    deLaFoto.push({ icon: 'cut-outline', texto: 'Quitar fondo', ayuda: 'Deja solo la prenda', onPress: form.removeBackground });
  }

  const ancho = anchoDelContenido(width);
  const alto = altoDeLaFoto({ ancho: width, alto: height, margenes: insets, letra: fontScale });
  const sinMenu = analyzing || ocupada !== null;
  const menuDesde = insets.top + BARRA + 4;

  return (
    <View style={styles.screen}>
      <BarraDeAtras onAtras={onVolver}>
        <Pressable
          onPress={() => {
            Keyboard.dismiss();
            setMenu('prenda');
          }}
          disabled={sinMenu}
          accessibilityRole="button"
          accessibilityLabel="Más opciones"
          accessibilityHint={`Para cambiar la foto o borrar ${queEs.conLa}`}
          accessibilityState={{ disabled: sinMenu }}
          style={({ pressed }) => [styles.puntos, sinMenu && styles.apagado, pressed && styles.apretado]}
        >
          <Ionicons name="ellipsis-horizontal" size={24} color={colors.link} />
        </Pressable>
      </BarraDeAtras>

      <View style={styles.medio}>
        <ScrollView
          contentContainerStyle={styles.contenido}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          alwaysBounceVertical={false}
        >
          <View style={styles.foto}>
            {/* Los botones van afuera de lo que es accesible, o VoiceOver no los encontraría. */}
            <View accessible={foto !== null} accessibilityRole="image" accessibilityLabel="Foto de la prenda">
              <FotoEnLienzo
                // Después de guardar se sigue viendo la que sacó, que no es la de la nube: esa referencia es solo de la foto de antes.
                foto={foto && { photoRef: foto.uri === prenda.imageUri ? prenda.photoRef : null, imageUri: foto.uri }}
                orientacion={foto?.orientacion}
                zona={draft.category && CATEGORY_ZONE[draft.category]}
                colorHex={draft.color?.hex ?? null}
                ancho={ancho}
                alto={alto}
              />
            </View>
            {analyzing ? <ScanLine height={alto} /> : null}
            {foto && !analyzing ? (
              <BotonesDeFoto
                disabled={ocupada !== null}
                onEspejar={() => form.dispatch({ type: 'espejar' })}
                onGirar={() => form.dispatch({ type: 'girar' })}
              />
            ) : null}
          </View>
          <AvisoDeVuelta form={form} disabled={ocupada !== null} />
          <View pointerEvents={ocupada ? 'none' : 'auto'}>
            <BackgroundRemovalBar removal={form.removal} />
          </View>
          <GarmentDetails
            form={form}
            disabled={ocupada !== null}
            nameRef={nombre}
            underName={
              pregunta !== null ? (
                <PreguntaDelModelo
                  nombre={pregunta}
                  disabled={ocupada !== null || modelo.respondiendo}
                  onAnswer={(si) => void contestar(si)}
                />
              ) : modelo.buscando === 'pedida' ? (
                <BuscandoElModelo />
              ) : null
            }
          />
          {foto && form.aiAvailable && !problem && !analyzing ? (
            <TextAction label="Volver a analizar con IA" onPress={form.analyzeAgain} disabled={ocupada !== null} />
          ) : null}
        </ScrollView>
        {/* Encima de las filas, que se pueden seguir tocando. */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {aviso ? <Toast key={aviso.vez} message={aviso.texto} /> : null}
        </View>
      </View>

      <FormFooter
        error={shownError}
        label={boton.texto}
        hint={boton.accion === 'combinar' ? 'Muestra lo que mejor le va de tu placard' : undefined}
        disabled={boton.apagado}
        onPress={() => (boton.accion === 'guardar' ? void guardar() : combinar())}
      />

      <MenuDeFoto
        visible={menu === 'prenda'}
        arriba={menuDesde}
        opciones={deLaPrenda}
        etiqueta="Opciones de la prenda"
        onCerrar={() => setMenu(null)}
      />
      <MenuDeFoto visible={menu === 'foto'} arriba={menuDesde} opciones={deLaFoto} onCerrar={() => setMenu(null)} />
      <OpenSheet form={form} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  puntos: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  apagado: { opacity: 0.4 },
  apretado: { opacity: 0.7 },
  medio: { flex: 1 },
  contenido: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: LADO, paddingVertical: 4 },
  foto: { borderRadius: 28, overflow: 'hidden' }, // recorta la línea del análisis con las esquinas del lienzo
}));
