import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import type { PrendaRecreada } from '../../../domain/entities/LookRecreado';
import type { FuentesDeFoto } from '../../referentes/fotosDeLaFicha';
import { compartirImagen } from '../../utils/compartirImagen';
import { FotoDelLook } from '../looks/FotoDelLook';
import { ImagenParaCompartir } from './ImagenParaCompartir';

const TOPE_MS = 8000; // si para entonces no cargaron las imágenes, se avisa en vez de compartir algo a medias

interface Props {
  fuentes: FuentesDeFoto;
  nombre: string;
  prendas: readonly PrendaRecreada[];
  onFin: (salioBien: boolean) => void; // se cerró el menú de compartir, o no se pudo armar la imagen
}

/**
 * Arma la imagen, la captura y abre el menú de compartir. Se monta recién al tocar compartir y tiene que quedar tapada por el
 * contenido de la pantalla: fuera de ella, o transparente, no se podría capturar.
 */
export function CapturaDelLook({ fuentes, nombre, prendas, onFin }: Props) {
  const imagen = useRef<ViewInstance>(null);
  const [fotoLista, setFotoLista] = useState(false);
  const [ropaLista, setRopaLista] = useState(false);
  const terminar = useEffectEvent(onFin);
  const lista = fotoLista && ropaLista;

  useEffect(() => {
    if (!lista) {
      const tope = setTimeout(() => terminar(false), TOPE_MS);
      return () => clearTimeout(tope);
    }
    let cancelada = false;
    const capturar = () =>
      compartirImagen(imagen, () => !cancelada).then(
        () => !cancelada && terminar(true),
        () => !cancelada && terminar(false),
      );
    // Dos cuadros más: lo último que cargó todavía se tiene que dibujar.
    let cuadro = requestAnimationFrame(() => {
      cuadro = requestAnimationFrame(() => void capturar());
    });
    return () => {
      cancelada = true;
      cancelAnimationFrame(cuadro);
    };
  }, [lista]);

  return (
    <View style={styles.debajo} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <ImagenParaCompartir
        ref={imagen}
        foto={<FotoDelLook fuentes={fuentes} sinFundido onCargada={() => setFotoLista(true)} onFallo={() => onFin(false)} />}
        nombre={nombre}
        prendas={prendas}
        onPreparada={() => setRopaLista(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({ debajo: { position: 'absolute', top: 0, left: 0 } });
