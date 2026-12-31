import { useMemo } from 'react';
import { esIdDeWikidata } from '../../domain/entities/Referente';
import { getReferenteImages } from '../components/referenteImages';
import { vistaDeLooks } from '../referentes/carruselLooks';
import { buscarFoto, fotosDeLaFicha } from '../referentes/fotosDeLaFicha';
import { useFotosPropias } from '../state/fotosPropias';
import { useLooksReferente } from '../state/looksReferente';
import { useVersionPersonal } from '../state/versionesReferente';
import { useReferente } from './useReferente';

/**
 * Una foto de la ficha de un referente, buscada por la clave que viaja en la ruta. Las fotos salen del mismo estado que usa la
 * ficha, que sigue abierta debajo: están al instante, y lo que se oculta o se borra acá se ve allá. El nombre también viaja en la
 * ruta, para no esperarlo; manda el del referente en cuanto se sabe.
 */
export function useFotoDeReferente(id: string, clave: string, nombreDeRuta: string) {
  const delBuscador = esIdDeWikidata(id) ? id : null;
  const { version } = useVersionPersonal(delBuscador);
  const looks = useLooksReferente(delBuscador, version);
  const propias = useFotosPropias(id);
  const referente = useReferente(id);

  const fotos = useMemo(
    () => fotosDeLaFicha(vistaDeLooks({ propias: propias.estado, proyecto: getReferenteImages(id), web: looks.estado })),
    [id, propias.estado, looks.estado],
  );
  const buscada = useMemo(
    () => buscarFoto(fotos, clave, { propias: propias.estado.fase === 'cargando', web: looks.estado.cargando }),
    [fotos, clave, propias.estado.fase, looks.estado.cargando],
  );

  return { referente, nombre: referente?.nombre ?? nombreDeRuta, fotos, buscada, looks, propias };
}
