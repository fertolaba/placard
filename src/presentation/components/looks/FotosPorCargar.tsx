import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Medidas, VersionDeLook } from '../../referentes/lugaresDeLooks';
import type { FotoParaElegir } from '../../referentes/seleccionDeFotos';
import { FotoComprobada } from './FotoEntera';
import { LOOK_HEIGHT, LOOK_WIDTH } from './medidas';

const TARDA_MS = 3000;
const NO_LLEGA_S = 30; // por imagen. Con menos, con internet lento se irían fotos que estaban llegando

interface Avisos {
  onCargada: (id: string, version: VersionDeLook, imagen: Medidas) => void;
  onCaida: (id: string, version: VersionDeLook) => void;
  onTarda: (id: string) => void;
}

/** Las que siguen, cargando sin que se vean: cada una entra a la grilla recién cuando se sabe que sirve y cuánto mide. */
export function FotosPorCargar({ fotos, ...avisos }: Avisos & { fotos: readonly FotoParaElegir[] }) {
  return (
    <View style={styles.cuadro} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {fotos.map((item) => (
        <FotoPorCargar key={item.foto.id} item={item} {...avisos} />
      ))}
    </View>
  );
}

function FotoPorCargar({ item: { foto, version }, onCargada, onCaida, onTarda }: Avisos & { item: FotoParaElegir }) {
  useEffect(() => {
    const timer = setTimeout(() => onTarda(foto.id), TARDA_MS);
    return () => clearTimeout(timer);
  }, [foto.id, onTarda]);

  // Sin un tope, una que nunca contesta no deja armar la versión ni buscar más. De a un segundo: con la app en pausa no corre.
  useEffect(() => {
    let segundos = 0;
    const reloj = setInterval(() => {
      segundos += 1;
      if (segundos === NO_LLEGA_S) onCaida(foto.id, version);
    }, 1000);
    return () => clearInterval(reloj);
  }, [foto.id, version, onCaida]);

  return (
    <FotoComprobada
      key={version}
      look={foto}
      version={version}
      onCargada={(cual, imagen) => onCargada(foto.id, cual, imagen)}
      onCaida={(cual) => onCaida(foto.id, cual)}
    />
  );
}

const styles = StyleSheet.create({
  // Del tamaño de la ficha, porque ahí se tiene que ver bien.
  cuadro: { position: 'absolute', width: LOOK_WIDTH, height: LOOK_HEIGHT, opacity: 0 },
});
