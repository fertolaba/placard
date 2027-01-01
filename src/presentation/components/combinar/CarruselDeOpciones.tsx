import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import {
  FlatList,
  Platform,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { MAX_OPCIONES } from '../../../domain/services/combinarPrenda';
import { opcionEnVoz, type OpcionALaVista } from '../../combinar/opciones';
import { EtiquetaLaMejor } from '../armar/EtiquetaLaMejor';
import { crearMovimientoDeFila } from '../armar/movimientoDeFila';
import { OutfitEnLienzo } from '../armar/OutfitEnLienzo';
import { vibrarSuave } from '../armar/vibracion';

const EN_LA_WEB = Platform.OS === 'web';
const ACCIONES = [{ name: 'increment' }, { name: 'decrement' }];
/** Más que el margen de la pantalla: con el lienzo quieto, los de al lado no asoman. */
const ENTRE_LIENZOS = 24;

type EventoDeScroll = NativeSyntheticEvent<NativeScrollEvent>;

export interface CarruselHandle {
  /** Lleva el lienzo a esa opción, como si se hubiera deslizado hasta ahí. */
  mostrar: (lugar: number) => void;
  /** Lo frena y dice en qué opción quedó; null si ya estaba quieto. Que esa sea la elegida queda a cargo de quien llama. */
  parar: () => number | null;
}

interface Props {
  ref: Ref<CarruselHandle>;
  opciones: readonly OpcionALaVista[];
  lugar: number; // el de la opción a la vista
  ancho: number;
  alto: number;
  onVer: (id: string) => void; // frenó en otra
}

/** El lienzo con la opción a la vista; se desliza a las otras y avisa al frenar. Para otro ancho hay que montarlo de nuevo (con `key`). */
export function CarruselDeOpciones({ ref, opciones, lugar, ancho, alto, onVer }: Props) {
  const reducedMotion = useReducedMotion();
  const paso = ancho + ENTRE_LIENZOS;
  const seDesliza = opciones.length > 1;

  const lista = useRef<FlatList<OpcionALaVista>>(null);
  const [primera] = useState(lugar);
  const x = useRef(primera * paso);

  // El mismo que mueve las filas de "Armá tu outfit": manda lo último, así lo que se ve y lo elegido nunca quedan distintos.
  const movimiento = useRef<ReturnType<typeof crearMovimientoDeFila> | null>(null);

  const alConfirmar = useRef<(nuevo: number) => void>(() => undefined);
  const anteriores = useRef(opciones);
  useLayoutEffect(() => {
    alConfirmar.current = (nuevo) => {
      if (nuevo === lugar || !opciones[nuevo]) return;
      vibrarSuave();
      onVer(opciones[nuevo].id);
    };
  });
  useLayoutEffect(() => {
    movimiento.current ??= crearMovimientoDeFila({
      donde: () => x.current,
      mover: (offset, animated) => lista.current?.scrollToOffset({ offset, animated }),
      confirmar: (nuevo) => alConfirmar.current(nuevo),
    });
    const cambiaron = anteriores.current !== opciones;
    anteriores.current = opciones;
    movimiento.current.ajustar({ paso, cantidad: opciones.length, animada: !reducedMotion });
    movimiento.current.llevar(lugar, cambiaron);
  }, [paso, opciones, lugar, reducedMotion]);
  useEffect(() => () => movimiento.current?.terminar(), []);
  useImperativeHandle(
    ref,
    () => ({ mostrar: (cual) => movimiento.current?.tocar(cual), parar: () => movimiento.current?.parar() ?? null }),
    [],
  );

  const anotar = ({ nativeEvent }: EventoDeScroll): number => (x.current = nativeEvent.contentOffset.x);

  const cambiarConVoiceOver = ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
    const nueva = opciones[lugar + (actionName === 'increment' ? 1 : -1)];
    if (nueva) onVer(nueva.id);
  };

  return (
    // Para VoiceOver es un solo control: deslizar hacia arriba o hacia abajo pasa a otra opción.
    <View
      accessible
      accessibilityRole={seDesliza ? 'adjustable' : 'image'}
      accessibilityLabel="Outfit"
      accessibilityValue={{ text: opcionEnVoz(opciones[lugar], lugar, opciones.length) }}
      accessibilityActions={seDesliza ? ACCIONES : undefined}
      onAccessibilityAction={cambiarConVoiceOver}
    >
      <View importantForAccessibility="no-hide-descendants">
        <FlatList
          ref={lista}
          horizontal
          // No pasa del lienzo, para no tapar el borde de la pantalla: ahí empieza el gesto de volver del iPhone.
          style={[styles.lista, { width: ancho, height: alto }]}
          data={opciones}
          keyExtractor={({ id }) => id}
          renderItem={({ item, index }) => (
            <View style={{ width: ancho, marginRight: index < opciones.length - 1 ? ENTRE_LIENZOS : 0 }}>
              <OutfitEnLienzo combinacion={item.combinacion} ancho={ancho} alto={alto} />
              {index === 0 ? <EtiquetaLaMejor /> : null}
            </View>
          )}
          getItemLayout={(_, index) => ({ length: paso, offset: index * paso, index })}
          initialScrollIndex={primera}
          // Primero la que se ve; las demás, enseguida: al tocar una miniatura lejana ya tiene que estar.
          initialNumToRender={1}
          windowSize={MAX_OPCIONES * 2 + 1}
          scrollEnabled={seDesliza}
          snapToInterval={paso}
          decelerationRate="fast"
          disableIntervalMomentum
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(event) => {
            anotar(event);
            if (EN_LA_WEB) movimiento.current?.rodo();
          }}
          onScrollBeginDrag={() => movimiento.current?.empezo()}
          onScrollEndDrag={(event) => {
            anotar(event);
            movimiento.current?.solto();
          }}
          onMomentumScrollEnd={(event) => movimiento.current?.freno(anotar(event))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lista: { overflow: 'visible' }, // al deslizar, los lienzos salen por el borde de la pantalla y no se cortan antes
});
