import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { FlatList, Platform, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { crearMovimientoDeFila } from './movimientoDeFila';
import { vibrarSuave } from './vibracion';

const EN_LA_WEB = Platform.OS === 'web';
/** Más que el margen de la pantalla: con el lienzo quieto, los de al lado no asoman. */
const ENTRE_LIENZOS = 24;

type EventoDeScroll = NativeSyntheticEvent<NativeScrollEvent>;

export interface CarruselHandle {
  /** Lleva el lienzo a ese lugar, como si se hubiera deslizado hasta ahí. */
  mostrar: (lugar: number) => void;
  /** Lo frena y dice en cuál quedó; null si ya estaba quieto. Que ese sea el elegido queda a cargo de quien llama. */
  parar: () => number | null;
}

interface Props<T> {
  ref: Ref<CarruselHandle>;
  /** Tiene que ser la misma lista mientras no cambie lo que hay: con otra, el lienzo va directo a su lugar, sin animar. */
  items: readonly T[];
  claveDe: (item: T) => string;
  lugar: number; // el que está a la vista
  ancho: number;
  alto: number;
  /** Cuántos se dibujan, contando el que se ve y los de los dos lados. */
  ventana: number;
  /** Lo que separa a un lienzo del otro. Con menos que el margen de la pantalla, el siguiente asoma. */
  separacion?: number;
  /** Cuánto del siguiente se ve a la derecha. La lista llega hasta ahí: si no, iOS no le pasa el dedo que se apoya en él. */
  asoma?: number;
  /** Cuántos se dibujan de entrada: dos, si el siguiente asoma. */
  deEntrada?: number;
  seDesliza?: boolean; // false = el dedo no lo mueve; `mostrar` sí
  dibujar: (item: T, lugar: number) => ReactNode;
  onVer: (lugar: number) => void; // frenó en otro
  /** Lo agarró el dedo (true) o quedó quieto (false). Al desmontarse también avisa que quedó quieto. */
  onMover?: (moviendo: boolean) => void;
}

/** Un lienzo a la vista; se desliza a los otros, siguiendo al dedo, y avisa al frenar. Para otro ancho hay que montarlo de nuevo (con `key`). */
export function CarruselDeLienzos<T>({
  ref,
  items,
  claveDe,
  lugar,
  ancho,
  alto,
  ventana,
  separacion = ENTRE_LIENZOS,
  asoma = 0,
  deEntrada = 1,
  seDesliza = true,
  dibujar,
  onVer,
  onMover,
}: Props<T>) {
  const reducedMotion = useReducedMotion();
  const paso = ancho + separacion;

  const lista = useRef<FlatList<T>>(null);
  const [primero] = useState(lugar);
  const x = useRef(primero * paso);

  // El mismo que mueve las filas de "Armá tu outfit": manda lo último, así lo que se ve y lo elegido nunca quedan distintos.
  const movimiento = useRef<ReturnType<typeof crearMovimientoDeFila> | null>(null);

  const alConfirmar = useRef<(nuevo: number) => void>(() => undefined);
  const anteriores = useRef(items);
  useLayoutEffect(() => {
    alConfirmar.current = (nuevo) => {
      onMover?.(false);
      if (nuevo === lugar || items[nuevo] === undefined) return;
      vibrarSuave();
      onVer(nuevo);
    };
  });
  useLayoutEffect(() => {
    movimiento.current ??= crearMovimientoDeFila({
      donde: () => x.current,
      mover: (offset, animated) => lista.current?.scrollToOffset({ offset, animated }),
      confirmar: (nuevo) => alConfirmar.current(nuevo),
    });
    const cambiaron = anteriores.current !== items;
    anteriores.current = items;
    movimiento.current.ajustar({ paso, cantidad: items.length, animada: !reducedMotion });
    movimiento.current.llevar(lugar, cambiaron);
    onMover?.(false); // si lo tenía agarrado el dedo, ese movimiento ya no cuenta y nadie va a confirmar
  }, [paso, items, lugar, reducedMotion, onMover]);
  useEffect(() => () => movimiento.current?.terminar(), []);
  useEffect(() => () => onMover?.(false), [onMover]);
  useImperativeHandle(
    ref,
    () => ({ mostrar: (cual) => movimiento.current?.tocar(cual), parar: () => movimiento.current?.parar() ?? null }),
    [],
  );

  const anotar = ({ nativeEvent }: EventoDeScroll): number => (x.current = nativeEvent.contentOffset.x);

  return (
    <FlatList
      ref={lista}
      horizontal
      // No pasa del lienzo, para no tapar el borde de la pantalla: ahí empieza el gesto de volver del iPhone.
      style={[styles.lista, { width: ancho + asoma, height: alto }]}
      contentContainerStyle={asoma > 0 && { paddingRight: asoma }} // el último frena en el mismo lugar que los demás
      data={items}
      keyExtractor={claveDe}
      renderItem={({ item, index }) => (
        <View
          style={{ width: ancho, marginRight: index < items.length - 1 ? separacion : 0 }}
          // El lector de pantalla solo lee el que está a la vista.
          accessibilityElementsHidden={index !== lugar}
          importantForAccessibility={index === lugar ? 'auto' : 'no-hide-descendants'}
        >
          {dibujar(item, index)}
        </View>
      )}
      getItemLayout={(_, index) => ({ length: paso, offset: index * paso, index })}
      initialScrollIndex={primero}
      // Primero el que se ve; los demás, enseguida.
      initialNumToRender={deEntrada}
      windowSize={ventana}
      // Android saca de la pantalla lo que queda fuera de la lista: el que asoma no se vería.
      removeClippedSubviews={separacion < ENTRE_LIENZOS ? false : undefined}
      scrollEnabled={seDesliza && items.length > 1}
      snapToInterval={paso}
      decelerationRate="fast"
      disableIntervalMomentum
      showsHorizontalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={(event) => {
        anotar(event);
        if (EN_LA_WEB) movimiento.current?.rodo();
      }}
      onScrollBeginDrag={() => {
        movimiento.current?.empezo();
        onMover?.(true);
      }}
      onScrollEndDrag={(event) => {
        anotar(event);
        movimiento.current?.solto();
      }}
      onMomentumScrollEnd={(event) => movimiento.current?.freno(anotar(event))}
    />
  );
}

const styles = StyleSheet.create({
  lista: { overflow: 'visible' }, // al deslizar, los lienzos salen por el borde de la pantalla y no se cortan antes
});
