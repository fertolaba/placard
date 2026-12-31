import type { FotoEncuadrada } from '../../data/seed/referenteImages';
import { fotoDelProyecto } from '../../domain/entities/PrendaDeFoto';
import type { LookReferente } from '../../domain/entities/Referente';
import type { EstadoFotosPropias, FotoPropiaVista } from '../state/fotosPropias';
import type { EstadoLooks } from '../state/looksReferente';
import type { VersionDeLook } from './lugaresDeLooks';

export type TarjetaDeLooks =
  | { tipo: 'propia'; clave: string; foto: FotoPropiaVista }
  | { tipo: 'proyecto'; clave: string; miniatura: FotoEncuadrada; original: number }
  | { tipo: 'web'; clave: string; look: LookReferente; version: VersionDeLook }
  | { tipo: 'espera'; clave: string } // todavía está llegando
  | { tipo: 'caidas'; clave: string; revisarInternet: boolean } // no se pudo mostrar ninguna de las de la web: ofrece reintentar
  | { tipo: 'sumar'; clave: string };

export type VistaDeLooks =
  | { tipo: 'nada' } // no hay sección
  | { tipo: 'vacia' } // solo la tarjeta de sumar, a todo el ancho
  | { tipo: 'carrusel'; tarjetas: TarjetaDeLooks[]; seSabeQueVa: boolean }; // false = quizás termine en 'nada'

/** Tantas como looks tiene, por lo menos, casi cualquier ficha: al llegar las fotos, la tarjeta de sumar no se mueve. */
const TARJETAS_EN_ESPERA = 3;
const EN_ESPERA = Array.from({ length: TARJETAS_EN_ESPERA }, (_, index): TarjetaDeLooks => ({ tipo: 'espera', clave: `espera-${index}` }));

interface Fotos {
  propias: EstadoFotosPropias;
  proyecto: { looks: readonly number[]; lookThumbs: readonly FotoEncuadrada[] }; // las de los cargados a mano
  web: Omit<EstadoLooks, 'ficha'>; // las de los del buscador
}

/** Qué se ve en "Looks": las fotos propias, las del referente y la tarjeta de sumar, en ese orden. */
export function vistaDeLooks({ propias, proyecto, web }: Fotos): VistaDeLooks {
  const delReferente: TarjetaDeLooks[] = [
    ...proyecto.lookThumbs.map((miniatura, index): TarjetaDeLooks => ({
      tipo: 'proyecto',
      clave: fotoDelProyecto(index),
      miniatura,
      original: proyecto.looks[index] ?? miniatura.source,
    })),
    ...web.lugares.map(({ look, version }): TarjetaDeLooks => ({ tipo: 'web', clave: look.url, look, version })),
  ];
  if (web.todasCaidas || web.falla) {
    // Si lo que falló es la búsqueda, el internet del teléfono no tiene nada que ver.
    delReferente.push({ tipo: 'caidas', clave: 'caidas', revisarInternet: web.todasCaidas || web.falla?.motivo === 'sin-conexion' });
  }

  // Sin el SQL no se pueden sumar fotos, y mientras no se sepa tampoco se ofrece.
  if (propias.fase === 'no-disponible' || (propias.fase === 'cargando' && delReferente.length > 0)) {
    const tarjetas = web.reintentando ? [...delReferente, ...EN_ESPERA] : delReferente; // la sección ya estaba: no desaparece mientras tanto
    return tarjetas.length > 0 ? { tipo: 'carrusel', tarjetas, seSabeQueVa: true } : { tipo: 'nada' };
  }
  if (propias.fase === 'cargando') return { tipo: 'carrusel', tarjetas: EN_ESPERA, seSabeQueVa: false };

  const fotos: TarjetaDeLooks[] = [
    ...propias.fotos.map((foto): TarjetaDeLooks => ({ tipo: 'propia', clave: foto.clave, foto })),
    ...delReferente,
    ...(web.cargando ? EN_ESPERA : []),
  ];
  if (fotos.length === 0) return { tipo: 'vacia' };
  return { tipo: 'carrusel', tarjetas: [...fotos, { tipo: 'sumar', clave: 'sumar' }], seSabeQueVa: true };
}
