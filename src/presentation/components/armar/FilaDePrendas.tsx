import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type AccessibilityActionEvent, type FlatList } from 'react-native';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Garment } from '../../../domain/entities/Garment';
import type { Fila } from '../../../domain/services/armarOutfit';
import { idDe } from '../../outfits/armado';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { BotonCandado } from './BotonCandado';
import { crearMovimientoDeFila } from './movimientoDeFila';
import { PrendaEnLienzo } from './PrendaEnLienzo';
import { vibrarSuave } from './vibracion';

/** La del medio se lleva la mitad del ancho: así las vecinas asoman a los costados. */
const PARTE_DEL_MEDIO = 0.5;
const ESCALA_VECINA = 0.62;
const OPACIDAD_VECINA = 0.42;
/** Entre la del medio y una vecina, y entre una fila y la otra: nunca se tocan. */
const AIRE = 8;

const EN_LA_WEB = Platform.OS === 'web';
const ETIQUETA: Record<Fila, string> = { arriba: 'Arriba', abajo: 'Abajo', calzado: 'Calzado' };
const ACCIONES = [{ name: 'increment' }, { name: 'decrement' }];

type Opcion = Garment | null; // null = "Sin calzado"
const claveDeOpcion = (garment: Opcion) => garment?.id ?? 'sin-calzado';

interface PrendaProps {
  garment: Opcion;
  indice: number;
  x: SharedValue<number>;
  paso: number;
  ancho: number;
  alto: number; // el de la fila: la prenda deja un poco de aire
  onTocar: (indice: number) => void;
}

/** Una prenda de la fila. Se achica y se aclara a medida que se aleja del medio, en el hilo de la interfaz. */
const PrendaDeFila = memo(function PrendaDeFila({ garment, indice, x, paso, ancho, alto, onTocar }: PrendaProps) {
  // La opacidad va acá, por prenda: en la fila o en el lienzo, las fotos dejarían de fundirse con el fondo.
  const cercania = useAnimatedStyle(() => {
    const lejos = Math.min(1, Math.abs(x.get() / paso - indice));
    return { opacity: 1 - (1 - OPACIDAD_VECINA) * lejos, transform: [{ scale: 1 - (1 - ESCALA_VECINA) * lejos }] };
  });
  return (
    <Pressable onPress={() => onTocar(indice)} accessible={false} style={[styles.lugar, { width: paso, height: alto }]}>
      <Animated.View style={cercania}>
        <PrendaEnLienzo garment={garment} ancho={ancho} alto={alto - AIRE} />
      </Animated.View>
    </Pressable>
  );
});

interface Props {
  fila: Fila;
  opciones: readonly Opcion[];
  elegida: string | null; // el id de la que va al medio; null = "Sin calzado"
  fija: boolean;
  mezclas: number; // sube con cada "Mezclar": la fila va a su prenda aunque sea la misma, por si venía deslizándose
  ancho: number; // el del lienzo
  alto: number;
  onElegir: (fila: Fila, id: string | null) => void;
  onCandado: (fila: Fila) => void;
}

/** Una fila del lienzo: se desliza, frena en una prenda y avisa cuál. Para otro ancho hay que montarla de nuevo (con `key`). */
export const FilaDePrendas = memo(function FilaDePrendas({ fila, opciones, elegida, fija, mezclas, ancho, alto, onElegir, onCandado }: Props) {
  const { reducedMotion } = useOutfitsTheme();
  const cuadro = Math.round(ancho * PARTE_DEL_MEDIO);
  const paso = Math.round((cuadro * (1 + ESCALA_VECINA)) / 2) + AIRE;
  const indice = Math.max(
    0,
    opciones.findIndex((garment) => idDe(garment) === elegida),
  );
  const seDesliza = !fija && opciones.length > 1;

  const lista = useRef<FlatList<Opcion>>(null);
  const x = useSharedValue(indice * paso);
  const [primera] = useState(indice);

  const confirmar = (nuevo: number) => {
    const id = idDe(opciones[nuevo]);
    if (id === elegida) return;
    vibrarSuave();
    onElegir(fila, id);
  };
  const alConfirmar = useRef(confirmar);
  const movimiento = useMemo(
    () =>
      crearMovimientoDeFila({
        donde: () => x.get(),
        mover: (offset, animated) => lista.current?.scrollToOffset({ offset, animated }),
        confirmar: (nuevo) => alConfirmar.current(nuevo),
      }),
    [x],
  );

  const placard = useRef(opciones);
  useLayoutEffect(() => {
    alConfirmar.current = confirmar;
  });
  useLayoutEffect(() => {
    const cambioElPlacard = placard.current !== opciones;
    placard.current = opciones;
    movimiento.ajustar({ paso, cantidad: opciones.length, animada: !reducedMotion });
    movimiento.llevar(indice, cambioElPlacard);
  }, [movimiento, paso, opciones, indice, mezclas, reducedMotion]);
  useEffect(() => movimiento.terminar, [movimiento]);

  const { empezo, solto, freno, rodo } = movimiento;
  const alDeslizar = useAnimatedScrollHandler({
    onScroll: ({ contentOffset }) => {
      x.set(contentOffset.x);
      if (EN_LA_WEB) scheduleOnRN(rodo);
    },
    onBeginDrag: () => {
      scheduleOnRN(empezo);
    },
    onEndDrag: ({ contentOffset }) => {
      x.set(contentOffset.x);
      scheduleOnRN(solto);
    },
    onMomentumEnd: ({ contentOffset }) => {
      x.set(contentOffset.x);
      scheduleOnRN(freno, contentOffset.x);
    },
  });

  const tocar = useCallback(
    (tocada: number) => {
      if (seDesliza) movimiento.tocar(tocada);
    },
    [movimiento, seDesliza],
  );
  const dibujar = useCallback(
    ({ item, index }: { item: Opcion; index: number }) => (
      <PrendaDeFila garment={item} indice={index} x={x} paso={paso} ancho={cuadro} alto={alto} onTocar={tocar} />
    ),
    [x, paso, cuadro, alto, tocar],
  );
  // Sin contar el margen de la punta: así `initialScrollIndex` deja a la prenda justo en el medio.
  const medidaDe = useCallback((_: unknown, index: number) => ({ length: paso, offset: index * paso, index }), [paso]);

  const alternarCandado = () => {
    // Si venía deslizándose, se fija la que se está viendo.
    const quedo = fija ? null : movimiento.parar();
    if (quedo !== null && idDe(opciones[quedo]) !== elegida) onElegir(fila, idDe(opciones[quedo]));
    onCandado(fila);
  };

  const cambiarConVoiceOver = ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    const nuevo = indice + (actionName === 'increment' ? 1 : -1);
    if (seDesliza && nuevo >= 0 && nuevo < opciones.length) onElegir(fila, idDe(opciones[nuevo]));
  };
  const nombre = opciones[indice]?.name ?? 'Sin calzado';

  return (
    <View style={{ height: alto }}>
      {/* Para VoiceOver, la fila entera es un solo control que cambia de prenda; el candado va aparte. */}
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={ETIQUETA[fila]}
        accessibilityValue={{ text: fija ? `${nombre}, fijada` : nombre }}
        accessibilityActions={seDesliza ? ACCIONES : undefined}
        onAccessibilityAction={cambiarConVoiceOver}
        style={styles.fila}
      >
        <View style={styles.fila} importantForAccessibility="no-hide-descendants">
          <Animated.FlatList
            ref={lista}
            horizontal
            data={opciones}
            keyExtractor={claveDeOpcion}
            renderItem={dibujar}
            getItemLayout={medidaDe}
            initialScrollIndex={primera}
            // Se montan solo las cercanas: con 200 prendas se cargan unas diez fotos por fila.
            initialNumToRender={3}
            maxToRenderPerBatch={4}
            windowSize={5}
            scrollEnabled={seDesliza}
            snapToInterval={paso}
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            onScroll={alDeslizar}
            scrollEventThrottle={16}
            contentContainerStyle={{ paddingHorizontal: (ancho - paso) / 2 }}
          />
        </View>
      </View>
      <View style={styles.candado} pointerEvents="box-none">
        <BotonCandado fila={fila} fija={fija} onPress={alternarCandado} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  fila: { flex: 1 },
  lugar: { alignItems: 'center', justifyContent: 'center' },
  candado: { position: 'absolute', right: 2, top: 0, bottom: 0, justifyContent: 'center' },
});
