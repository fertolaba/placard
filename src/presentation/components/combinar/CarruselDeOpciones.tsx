import type { Ref } from 'react';
import { View, type AccessibilityActionEvent } from 'react-native';
import { MAX_OPCIONES } from '../../../domain/services/combinarPrenda';
import { opcionEnVoz, type OpcionALaVista } from '../../combinar/opciones';
import { CarruselDeLienzos, type CarruselHandle } from '../armar/CarruselDeLienzos';
import { EtiquetaLaMejor } from '../armar/EtiquetaLaMejor';
import { OutfitEnLienzo } from '../armar/OutfitEnLienzo';

export type { CarruselHandle };

const ACCIONES = [{ name: 'increment' }, { name: 'decrement' }];
const claveDe = ({ id }: OpcionALaVista) => id;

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
  const seDesliza = opciones.length > 1;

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
        <CarruselDeLienzos
          ref={ref}
          items={opciones}
          claveDe={claveDe}
          lugar={lugar}
          ancho={ancho}
          alto={alto}
          ventana={MAX_OPCIONES * 2 + 1} // todas: al tocar una miniatura lejana ya tiene que estar
          dibujar={({ combinacion }, cual) => (
            <>
              <OutfitEnLienzo combinacion={combinacion} ancho={ancho} alto={alto} />
              {cual === 0 ? <EtiquetaLaMejor /> : null}
            </>
          )}
          onVer={(cual) => onVer(opciones[cual].id)}
        />
      </View>
    </View>
  );
}
