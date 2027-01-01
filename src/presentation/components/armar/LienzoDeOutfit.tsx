import { memo } from 'react';
import { FILAS, type Fila, type FilasDeRopa } from '../../../domain/services/armarOutfit';
import type { Armado } from '../../outfits/armado';
import { FilaDePrendas } from './FilaDePrendas';
import { MarcoDeLienzo } from './MarcoDeLienzo';
import { altosDeFilas, BORDE } from './medidasDelLienzo';

interface Props {
  filas: FilasDeRopa;
  armado: Pick<Armado, 'eleccion' | 'fijas'>;
  mezclas: number;
  ancho: number;
  alto: number;
  onElegir: (fila: Fila, id: string | null) => void;
  onCandado: (fila: Fila) => void;
}

/** El lienzo con las tres filas como la ropa puesta. Cada una se desliza y se fija. */
export const LienzoDeOutfit = memo(function LienzoDeOutfit({ filas, armado, mezclas, ancho, alto, onElegir, onCandado }: Props) {
  const altos = altosDeFilas(alto);
  const adentro = ancho - BORDE * 2;
  return (
    <MarcoDeLienzo ancho={ancho} alto={alto}>
      {FILAS.map((fila) => (
        <FilaDePrendas
          key={`${fila}-${adentro}`}
          fila={fila}
          opciones={filas[fila]}
          elegida={armado.eleccion[fila]}
          fija={armado.fijas.includes(fila)}
          mezclas={mezclas}
          ancho={adentro}
          alto={altos[fila]}
          onElegir={onElegir}
          onCandado={onCandado}
        />
      ))}
    </MarcoDeLienzo>
  );
});
