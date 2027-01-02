import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLectorDePantalla } from '../../hooks/useLectorDePantalla';
import type { LookDeEstilo } from '../../outfits/porEstilo';
import { pausarFondos } from '../../state/fondosDeFotos';
import { CarruselDeLienzos, type CarruselHandle } from '../armar/CarruselDeLienzos';
import { BotonSuave } from './BotonSuave';
import { CartaDeEstilo } from './CartaDeEstilo';
import { FilaDeLooks } from './FilaDeLooks';
import { GrillaDeLooks } from './GrillaDeLooks';
import { AL_BORDE } from './medidasDelMazo';
import { AIRE_DE_MINIATURAS, ENTRE_CARTAS, type MedidasDePorEstilo } from './medidasDePorEstilo';

/** El que se ve y dos de cada lado. */
const VENTANA = 5;
/** Con más, la grilla no se ve entera y volver lleva otro botón arriba. */
const GRILLA_CORTA = 4;
const elMismo = (id: string) => id;

interface Props {
  looks: readonly LookDeEstilo[]; // al menos uno
  papel: string;
  medidas: MedidasDePorEstilo;
  guardados: ReadonlySet<string>;
  onGuardar: (look: LookDeEstilo) => void;
  /** Lleva la pantalla al principio de la sección, sin animar: la grilla se va y abajo no queda tanto para deslizar. */
  onVolverALaSeccion: () => void;
}

/** Los looks de un estilo: de a uno, en una carta que se desliza con las miniaturas debajo, o todos juntos. Se monta con key={estilo}. */
export function LooksDelEstilo({ looks, papel, medidas, guardados, onGuardar, onVolverALaSeccion }: Props) {
  // Prender o apagar los accesorios cambia los looks pero no cuáles son: con la misma lista, la carta se queda en su lugar.
  const clave = looks.map(({ id }) => id).join('|');
  const ids = useMemo(() => clave.split('|'), [clave]);
  const porId = useMemo(() => new Map(looks.map((look) => [look.id, look])), [looks]);
  const [mirando, setMirando] = useState(ids[0]);
  const [juntos, setJuntos] = useState(false);
  const lugar = Math.max(0, ids.indexOf(mirando)); // si ya no está, el primero
  const total = ids.length;

  const carrusel = useRef<CarruselHandle>(null);
  const conLector = useLectorDePantalla();
  const mostrar = useCallback((cual: number) => carrusel.current?.mostrar(cual), []);
  // Al pasar de look con VoiceOver, el foco va a la carta nueva: la otra deja de leerse y se perdería.
  const pasarFoco = useRef(false);
  const pasar = useCallback(
    (cual: number) => {
      pasarFoco.current = true;
      mostrar(cual);
    },
    [mostrar],
  );
  const tomarFoco = useCallback(() => {
    const toca = pasarFoco.current;
    pasarFoco.current = false;
    return toca;
  }, []);

  const verDeAUno = useCallback(
    (id: string) => {
      onVolverALaSeccion();
      setMirando(id);
      setJuntos(false);
    },
    [onVolverALaSeccion],
  );

  if (juntos && total > 1) {
    const volver = <BotonSuave texto="Ver de a uno" onTocar={() => verDeAUno(ids[lugar])} />;
    return (
      <View>
        {total > GRILLA_CORTA ? <View style={styles.volver}>{volver}</View> : null}
        <GrillaDeLooks
          looks={looks}
          papel={papel}
          anchoDePantalla={medidas.anchoDePantalla}
          guardados={guardados}
          onGuardar={onGuardar}
          onVer={verDeAUno}
        />
        {volver}
      </View>
    );
  }

  const { ancho, alto } = medidas.look;
  return (
    <View>
      <View style={{ marginLeft: total > 1 ? AL_BORDE : (medidas.anchoDePantalla - ancho) / 2 }}>
        <CarruselDeLienzos
          key={ancho}
          ref={carrusel}
          items={ids}
          claveDe={elMismo}
          lugar={lugar}
          ancho={ancho}
          alto={alto}
          ventana={VENTANA}
          separacion={ENTRE_CARTAS}
          asoma={total > 1 ? medidas.anchoDePantalla - AL_BORDE - ancho : 0}
          deEntrada={2}
          seDesliza={!conLector} // el gesto de tres dedos podría dejarlo entre dos looks
          dibujar={(id, indice) => {
            const look = porId.get(id);
            return look ? (
              <CartaDeEstilo
                look={look}
                indice={indice}
                total={total}
                papel={papel}
                medidas={medidas.look}
                aLaVista={indice === lugar}
                guardado={guardados.has(id)}
                onGuardar={onGuardar}
                onPasar={pasar}
                tomarFoco={tomarFoco}
              />
            ) : null;
          }}
          onVer={(cual) => setMirando(ids[cual])}
          onMover={pausarFondos}
        />
      </View>
      {total > 1 ? (
        <>
          <View style={styles.miniaturas}>
            <FilaDeLooks
              looks={looks}
              lugar={lugar}
              papel={papel}
              ancho={medidas.miniatura.ancho}
              alto={medidas.miniatura.alto}
              onTocar={mostrar}
            />
          </View>
          <BotonSuave texto={`Ver los ${total} juntos`} onTocar={() => setJuntos(true)} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  miniaturas: { marginTop: AIRE_DE_MINIATURAS },
  volver: { marginTop: -14, marginBottom: 14 }, // arriba de la grilla, sin el aire de arriba del botón
});
