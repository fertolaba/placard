import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRouter, type NativeStackNavigationProp } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Platform, Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ResultadoReferente } from '../../domain/entities/Referente';
import { MIN_LETRAS_BUSQUEDA } from '../../domain/usecases/BuscarReferentes';
import { ResultadoReferenteRow } from '../components/ResultadoReferenteRow';
import { StateMessage } from '../components/StateMessage';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { useBuscarReferentes } from '../hooks/useBuscarReferentes';
import { ETIQUETA_ACCION, MENSAJES_BUSQUEDA, SIN_RESULTADOS, type MensajeReferentes } from '../referentes/mensajes';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

const MAX_CONTENT_WIDTH = 480;
const MAX_LETRAS = 80;

const INICIAL: MensajeReferentes = {
  titulo: '¿Quién te inspira?',
  detalle: 'Buscá músicos, actrices, deportistas o modelos y mirá cómo se visten.',
};
const CORTO: MensajeReferentes = {
  titulo: 'Seguí escribiendo',
  detalle: `Con ${MIN_LETRAS_BUSQUEDA} letras empezamos a buscar.`,
};
const BUSCANDO: MensajeReferentes = { titulo: 'Buscando…', detalle: '' };

const keyOf = (resultado: ResultadoReferente) => resultado.id;

export function BuscarReferenteScreen() {
  const styles = useStyles();
  const { scheme, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { texto, escribir, buscarYa, reintentar, fase, resultados, motivo } = useBuscarReferentes();
  const inputRef = useRef<TextInputInstance>(null);
  useFocusAfterEntrance(inputRef);
  const [focused, setFocused] = useState(false);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/inspiracion'));
  const borrar = () => {
    escribir('');
    inputRef.current?.focus();
  };

  const openFicha = useCallback(
    ({ id, nombre, fotoUrl }: ResultadoReferente) => {
      Keyboard.dismiss(); // si no, el teclado vuelve a aparecer al volver de la ficha
      // El nombre y la foto viajan con la ruta: se ven al instante, mientras se arma la ficha.
      router.push({ pathname: '/inspiracion/[id]', params: fotoUrl ? { id, nombre, foto: fotoUrl } : { id, nombre } });
    },
    [router],
  );

  const renderResultado = useCallback(
    ({ item, index }: { item: ResultadoReferente; index: number }) => (
      <ResultadoReferenteRow resultado={item} first={index === 0} last={index === resultados.length - 1} onPress={openFicha} />
    ),
    [resultados.length, openFicha],
  );

  const mensaje: MensajeReferentes | null = motivo
    ? MENSAJES_BUSQUEDA[motivo]
    : fase === 'inicial'
      ? INICIAL
      : fase === 'corto'
        ? CORTO
        : resultados.length > 0
          ? null // también mientras busca: quedan los anteriores en vez de parpadear
          : fase === 'buscando'
            ? BUSCANDO
            : SIN_RESULTADOS;
  const alTocar = { reintentar, 'buscar-otra': borrar, volver: goBack };

  useAnnouncement(
    fase === 'error' || (fase === 'listo' && mensaje)
      ? (mensaje?.titulo ?? null)
      : fase === 'listo'
        ? `${resultados.length} ${resultados.length === 1 ? 'resultado' : 'resultados'}`
        : null,
  );

  return (
    <View style={styles.screen}>
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Atrás"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={24} color={colors.link} />
        </Pressable>
        <View style={[styles.field, focused && styles.fieldFocused]}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            ref={inputRef}
            value={texto}
            onChangeText={escribir}
            onSubmitEditing={buscarYa}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            autoFocus={Platform.OS === 'web'} // en el teléfono, al terminar de entrar la pantalla
            placeholder="Buscá un artista"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Buscar un referente por su nombre"
            maxLength={MAX_LETRAS}
            autoCapitalize="words"
            autoCorrect={false}
            spellCheck={false}
            returnKeyType="search"
            keyboardAppearance={scheme}
            selectionColor={colors.link}
            style={styles.input}
          />
          {fase === 'buscando' && resultados.length > 0 && <ActivityIndicator size="small" color={colors.textMuted} />}
          {texto !== '' && (
            <Pressable
              onPress={borrar}
              accessibilityRole="button"
              accessibilityLabel="Borrar lo escrito"
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <Ionicons name="close-circle" size={20} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
      </View>

      <FlatList
        data={mensaje ? [] : resultados}
        keyExtractor={keyOf}
        renderItem={renderResultado}
        ListEmptyComponent={
          mensaje ? (
            <View accessibilityLiveRegion="polite">
              {fase === 'buscando' && <ActivityIndicator color={colors.textMuted} style={styles.loader} />}
              <StateMessage
                title={mensaje.titulo}
                detail={mensaje.detalle}
                actionLabel={mensaje.accion && ETIQUETA_ACCION[mensaje.accion]}
                onAction={mensaje.accion && alTocar[mensaje.accion]}
              />
            </View>
          ) : undefined
        }
        keyboardShouldPersistTaps="handled" // un toque abre el resultado aunque el teclado esté abierto
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        style={styles.list}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      />
    </View>
  );
}

/**
 * Enfoca el campo cuando la pantalla terminó de entrar: con autoFocus, en iOS el teclado sube a la vez que la pantalla
 * se desliza y la animación se corta. Solo la primera vez: al volver de una ficha se ven los resultados, no el teclado.
 */
function useFocusAfterEntrance(inputRef: RefObject<TextInputInstance | null>) {
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
  useEffect(() => {
    const unsubscribe = navigation.addListener('transitionEnd', (event) => {
      if (event.data.closing) return;
      unsubscribe();
      inputRef.current?.focus();
    });
    return unsubscribe;
  }, [navigation, inputRef]);
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingLeft: 6,
    paddingRight: 20,
    paddingBottom: 12,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 46,
    paddingLeft: 14,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.fillMuted,
  },
  fieldFocused: { borderColor: colors.textMuted },
  // outlineWidth: en la web, el foco se marca en el borde redondeado y no con el recuadro del navegador.
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 0, fontSize: 16, color: colors.text, outlineWidth: 0 },
  loader: { marginTop: 32, marginBottom: -16 },
  list: { flex: 1 },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingTop: 4 },
}));
