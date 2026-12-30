import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRouter, type NativeStackNavigationProp } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Platform, Pressable, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ResultadoReferente } from '../../domain/entities/Referente';
import type { ReferenteReciente } from '../../domain/entities/ReferenteReciente';
import { MIN_LETRAS_BUSQUEDA } from '../../domain/usecases/BuscarReferentes';
import { ResultadoReferenteRow } from '../components/ResultadoReferenteRow';
import { StateMessage } from '../components/StateMessage';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { useBuscarReferentes } from '../hooks/useBuscarReferentes';
import { abrirFicha } from '../referentes/abrirFicha';
import {
  AVISOS_DEBAJO,
  ETIQUETA_ACCION,
  MENSAJES_BUSQUEDA,
  NADIE_MAS,
  SIN_RESULTADOS,
  VER_MAS_ARTISTAS,
  type MensajeReferentes,
} from '../referentes/mensajes';
import { useRecientes } from '../state/recientes';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

const MAX_CONTENT_WIDTH = 480;
const MAX_LETRAS = 80;
/** Lo que se espera a los recientes antes de mostrar el texto inicial: casi siempre llegan antes, y así no hay parpadeo. */
const DEMORA_MS = 250;
/** Sin escribir por este rato, VoiceOver dice cuántos hay: con cada letra sería demasiado. */
const PAUSA_AL_ESCRIBIR_MS = 1000;

const INICIAL: MensajeReferentes = {
  titulo: '¿Quién te inspira?',
  detalle: 'Buscá cantantes, modelos o actores y mirá cómo se visten.',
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
  const { recientes, leyendo, agregar, quitar, borrarTodos } = useRecientes();
  const { texto, escribir, buscarYa, reintentar, apoyarElDedo, valeElToque, fase, resultados, motivo, nadieMas } = useBuscarReferentes(recientes);
  const inputRef = useRef<TextInputInstance>(null);
  useFocusAfterEntrance(inputRef);
  const [focused, setFocused] = useState(false);

  const { enSuLugar, fijar } = useSinSaltos(recientes);
  const [tardan, setTardan] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTardan(true), DEMORA_MS);
    return () => clearTimeout(timer);
  }, []);
  const conRecientes = texto.trim() === '' && enSuLugar.length > 0;
  const lista: readonly ResultadoReferente[] = conRecientes ? enSuLugar : resultados;

  // Los recientes y los resultados comparten la lista: cada uno empieza desde arriba.
  const listaRef = useRef<FlatList<ResultadoReferente>>(null);
  useEffect(() => listaRef.current?.scrollToOffset({ offset: 0, animated: false }), [conRecientes]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/inspiracion'));
  const borrar = () => {
    escribir('');
    inputRef.current?.focus();
  };

  const verMas = () => {
    Keyboard.dismiss(); // el teclado tapa justo donde van a aparecer
    buscarYa();
  };

  const openResultado = useCallback(
    (resultado: ResultadoReferente) => {
      if (valeElToque()) abrirFicha(router, resultado, agregar); // si no, la lista se acaba de mover: el dedo iba a otra persona
    },
    [router, valeElToque, agregar],
  );
  const openReciente = useCallback(
    (reciente: ReferenteReciente) => {
      fijar(); // pasa a ser el primero, pero no bajo el dedo
      abrirFicha(router, reciente, agregar);
    },
    [router, fijar, agregar],
  );

  const renderFila = useCallback(
    ({ item, index }: { item: ResultadoReferente; index: number }) => (
      <ResultadoReferenteRow
        resultado={item}
        first={index === 0}
        last={index === lista.length - 1}
        onPressIn={conRecientes ? undefined : apoyarElDedo}
        onPress={conRecientes ? openReciente : openResultado}
        onQuitar={conRecientes ? quitar : undefined}
      />
    ),
    [lista.length, conRecientes, apoyarElDedo, openReciente, openResultado, quitar],
  );

  // Ocupa toda la pantalla solo si no hay nadie para mostrar. Con alguien a la vista, lo que pase va al pie de la lista.
  const falla = motivo && MENSAJES_BUSQUEDA[motivo];
  const mensaje = falla ?? (fase === 'inicial' ? INICIAL : fase === 'corto' ? CORTO : fase === 'buscando' ? BUSCANDO : SIN_RESULTADOS);
  const alTocar = { reintentar, 'buscar-otra': borrar, volver: goBack };

  // Recién al terminar, no con cada letra. El de una falla es siempre el mismo texto: mientras siga, no se repite.
  const [quieto, setQuieto] = useState(''); // lo último que quedó escrito un rato
  useEffect(() => {
    const timer = setTimeout(() => setQuieto(texto), PAUSA_AL_ESCRIBIR_MS);
    return () => clearTimeout(timer);
  }, [texto]);
  const termino = fase === 'listo' || (fase === 'conocidos' && quieto === texto);
  useAnnouncement(
    falla
      ? falla.titulo
      : !termino
        ? null
        : nadieMas
          ? NADIE_MAS
          : resultados.length === 0
            ? SIN_RESULTADOS.titulo
            : `${resultados.length} ${resultados.length === 1 ? 'resultado' : 'resultados'}`,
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
        ref={listaRef}
        data={lista}
        keyExtractor={keyOf}
        renderItem={renderFila}
        ListHeaderComponent={
          conRecientes ? (
            <View style={styles.recentsHeader}>
              <Text style={styles.recentsTitle} accessibilityRole="header">
                Recientes
              </Text>
              <Pressable
                onPress={borrarTodos}
                accessibilityRole="button"
                accessibilityLabel="Borrar todos los recientes"
                style={({ pressed }) => [styles.clearRecents, pressed && styles.pressed]}
              >
                <Text style={styles.clearRecentsLabel}>Borrar todo</Text>
              </Pressable>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          fase === 'inicial' && leyendo && !tardan ? undefined : (
            <View accessibilityLiveRegion="polite">
              {fase === 'buscando' && <ActivityIndicator color={colors.textMuted} style={styles.loader} />}
              <StateMessage
                title={mensaje.titulo}
                detail={mensaje.detalle}
                actionLabel={mensaje.accion && ETIQUETA_ACCION[mensaje.accion]}
                onAction={mensaje.accion && alTocar[mensaje.accion]}
              />
            </View>
          )
        }
        ListFooterComponent={
          !conRecientes && resultados.length > 0 ? (
            <View style={styles.footer}>
              {fase === 'conocidos' && (
                <Pressable
                  onPress={verMas}
                  accessibilityRole="button"
                  accessibilityHint="Busca en internet y los suma debajo de estos"
                  style={({ pressed }) => [styles.verMas, pressed && styles.pressed]}
                >
                  <Ionicons name="search" size={18} color={colors.link} />
                  <Text style={styles.verMasLabel}>{VER_MAS_ARTISTAS}</Text>
                </Pressable>
              )}
              {nadieMas && <Text style={styles.footerText}>{NADIE_MAS}</Text>}
              {fase === 'buscando' && (
                <View accessible accessibilityRole="progressbar" accessibilityLabel="Buscando más artistas" style={styles.searchingMore}>
                  <ActivityIndicator size="small" color={colors.textMuted} />
                  <Text style={styles.footerText}>Buscando más…</Text>
                </View>
              )}
              {motivo && (
                <View accessibilityLiveRegion="polite" style={styles.notice}>
                  <Text style={styles.footerText}>{AVISOS_DEBAJO[motivo]}</Text>
                  {falla?.accion && (
                    <Pressable
                      onPress={alTocar[falla.accion]}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.noticeButton, pressed && styles.pressed]}
                    >
                      <Text style={styles.noticeButtonLabel}>{ETIQUETA_ACCION[falla.accion]}</Text>
                    </Pressable>
                  )}
                </View>
              )}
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

/**
 * Quien se toca pasa a ser el primero de los recientes, pero la lista no se reordena bajo el dedo: recién cuando su ficha
 * terminó de taparla o, si no llegó a taparla, al volver.
 */
function useSinSaltos(recientes: readonly ReferenteReciente[]) {
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, undefined>>>();
  const [orden, setOrden] = useState<readonly string[] | null>(null); // los ids, como estaban al tocar
  useEffect(() => {
    const soltar = () => setOrden(null);
    const bajas = [
      navigation.addListener('transitionEnd', (event) => {
        if (event.data.closing) soltar();
      }),
      navigation.addListener('focus', soltar),
    ];
    return () => bajas.forEach((baja) => baja());
  }, [navigation]);

  // Un segundo toque no lo cambia: ahí `recientes` ya está reordenado.
  const fijar = useCallback(() => setOrden((anterior) => anterior ?? recientes.map(({ id }) => id)), [recientes]);
  const enSuLugar = useMemo(() => (orden ? orden.flatMap((id) => recientes.find((uno) => uno.id === id) ?? []) : recientes), [orden, recientes]);
  return { enSuLugar, fijar };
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
  // Con letra grande, "Borrar todo" baja de renglón.
  recentsHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
    marginHorizontal: 20,
    marginBottom: 4,
  },
  recentsTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  clearRecents: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, marginRight: -8 },
  clearRecentsLabel: { fontSize: 15, fontWeight: '600', color: colors.link },
  // Está siempre que hay lista, aunque quede vacío: al aparecer o irse el indicador, la lista no salta.
  footer: { minHeight: 56, marginHorizontal: 20, justifyContent: 'center' },
  verMas: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    marginTop: 8,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  verMasLabel: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: colors.link },
  searchingMore: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  footerText: { flexShrink: 1, fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  notice: { alignItems: 'center', gap: 8, paddingTop: 16 },
  noticeButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, borderRadius: 22, backgroundColor: colors.primaryFill },
  noticeButtonLabel: { fontSize: 15, fontWeight: '600', color: colors.link },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingTop: 4 },
}));
