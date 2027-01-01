import { useRef, useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { altoDeLaGrilla, armarGrilla, cuantosCargar, MAX_VACIOS, pisoDe, proporcionesVacias, seDibuja, tramoDe } from '../referentes/grillaDeFotos';
import { porCargar, puestas, SIN_FOTOS, type SeleccionDeFotos } from '../referentes/seleccionDeFotos';

/**
 * La grilla de "Elegir fotos": dónde va cada foto, cuáles hay que dibujar y cuáles ir cargando según por dónde va el scroll.
 * `seleccion` null = todavía no llegaron las candidatas.
 */
export function useGrillaDeFotos(seleccion: SeleccionDeFotos | null, ancho: number, separacion: number) {
  const { height: pantalla } = useWindowDimensions();
  const [tramo, setTramo] = useState(0);
  const [piso, setPiso] = useState(0);
  const inicio = useRef(0); // dónde empieza, debajo del encabezado
  if (!seleccion && (tramo > 0 || piso > 0)) {
    setTramo(0); // al pedirlas de nuevo, la lista vuelve a ser corta
    setPiso(0);
  }

  const actual = seleccion ?? SIN_FOTOS;
  const listas = puestas(actual);
  const faltan = seleccion ? seleccion.fotos.length - listas.length : MAX_VACIOS;
  const lugares = armarGrilla([...listas.map(({ proporcion }) => proporcion), ...proporcionesVacias(listas.length, faltan)], ancho, separacion);
  const vacios = lugares.slice(listas.length, listas.length + MAX_VACIOS);

  return {
    fotos: listas.flatMap((item, i) => (seDibuja(lugares[i], tramo, pantalla) ? { item, orden: i + 1, lugar: lugares[i] } : [])),
    vacios: vacios.filter((lugar) => seDibuja(lugar, tramo, pantalla)), // lejos no laten: se deslizaría peor
    alto: altoDeLaGrilla(lugares.slice(0, listas.length + vacios.length)),
    porCargar: porCargar(actual, cuantosCargar(lugares, tramo, pantalla)),
    completa: faltan === 0,
    piso,
    alMedir: ({ nativeEvent }: LayoutChangeEvent) => {
      inicio.current = nativeEvent.layout.y;
    },
    alDeslizar: ({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }: NativeSyntheticEvent<NativeScrollEvent>) => {
      setTramo(tramoDe(contentOffset.y - inicio.current, pantalla));
      setPiso(pisoDe(contentOffset.y + layoutMeasurement.height, contentSize.height, pantalla));
    },
  };
}
