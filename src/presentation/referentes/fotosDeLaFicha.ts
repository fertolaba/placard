import type { ImageSource } from 'expo-image';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import { idDeFoto } from '../../domain/services/idDeFoto';
import type { FotoPropiaVista } from '../state/fotosPropias';
import type { TarjetaDeLooks, VistaDeLooks } from './carruselLooks';
import { imagenesDelVisor } from './lugaresDeLooks';

/** Una tarjeta de "Looks" que es una foto: al tocarla se abre. */
export type TarjetaConFoto = Extract<TarjetaDeLooks, { tipo: 'propia' | 'proyecto' | 'web' }>;

const esFoto = (tarjeta: TarjetaDeLooks): tarjeta is TarjetaConFoto => ['propia', 'proyecto', 'web'].includes(tarjeta.tipo);

export interface FotoDeLaFicha {
  clave: string; // la que va en la ruta (ver claveDeFoto)
  lugar: string; // "Look 1 de 4"
  tarjeta: TarjetaConFoto;
}

/** Los parámetros de la ruta. Un link puede traer uno repetido, y entonces llega una lista: no vale. */
export const textoDeRuta = (valor: unknown): string => (typeof valor === 'string' ? valor : '');

const PROPIA = 'propia-';

/**
 * Cómo se nombra una foto en la ruta. Si no es propia, es también el id con el que se la analiza. Nunca va su dirección:
 * cualquiera puede armar un link a la app, y así solo abre fotos que ya están en esa ficha.
 */
export function claveDeFoto(tarjeta: TarjetaConFoto): string {
  switch (tarjeta.tipo) {
    case 'propia':
      return `${PROPIA}${tarjeta.clave}`;
    case 'proyecto':
      return tarjeta.clave; // ya es la de fotoDelProyecto
    case 'web':
      return idDeFoto(tarjeta.look.url);
  }
}

/** Las fotos a la vista, en el orden del carrusel. Las propias se cuentan aparte: "Look 1 de 4" habla solo de las del referente. */
export function fotosDeLaFicha(vista: VistaDeLooks): FotoDeLaFicha[] {
  const tarjetas = vista.tipo === 'carrusel' ? vista.tarjetas.filter(esFoto) : [];
  const propias = tarjetas.filter(({ tipo }) => tipo === 'propia').length;
  return tarjetas.map((tarjeta, indice) => ({
    clave: claveDeFoto(tarjeta),
    lugar:
      tarjeta.tipo === 'propia' ? `Tu foto ${indice + 1} de ${propias}` : `Look ${indice + 1 - propias} de ${tarjetas.length - propias}`,
    tarjeta,
  }));
}

/** 'no-esta' = se ocultó, no cargó o la borraron. */
export type FotoBuscada = { estado: 'lista'; foto: FotoDeLaFicha } | { estado: 'cargando' } | { estado: 'no-esta' };

/** `cargando`: qué fotos están llegando todavía. Con las otras no hace falta esperar para saber que no está. */
export function buscarFoto(fotos: readonly FotoDeLaFicha[], clave: string, cargando: { propias: boolean; web: boolean }): FotoBuscada {
  const foto = fotos.find((una) => una.clave === clave);
  if (foto) return { estado: 'lista', foto };
  return (clave.startsWith(PROPIA) ? cargando.propias : cargando.web) ? { estado: 'cargando' } : { estado: 'no-esta' };
}

/** El id con el que se analiza la ropa. null = no se analiza: es una foto de la cuenta, o no hay foto. */
export const idParaMirar = (foto: FotoDeLaFicha | null): string | null => (foto && foto.tarjeta.tipo !== 'propia' ? foto.clave : null);

/** Las prendas ya analizadas de las fotos que se ven en la ficha: las ocultas y las que no cargaron no cuentan. */
export function prendasALaVista(
  fotos: readonly FotoDeLaFicha[],
  analizadas: ReadonlyMap<string, readonly PrendaDeFoto[]>,
): ReadonlyMap<string, readonly PrendaDeFoto[]> {
  return new Map(
    fotos.flatMap((foto) => {
      const prendas = analizadas.get(idParaMirar(foto) ?? '');
      return prendas ? [[foto.clave, prendas] as const] : [];
    }),
  );
}

export type Fuente = ImageSource | number;

export interface FuentesDeFoto {
  fondo: Fuente; // la más liviana: va desenfocada alrededor
  source: Fuente; // la de la tarjeta: ya se sabe que carga
  grande: Fuente | null; // una mejor para verla a pantalla completa, si hay
  pesada: boolean; // las de la web pueden ser enormes: van solo al disco, no a la memoria
}

/** La dirección firmada cambia cada vez que se pide: con el id, la foto ya descargada se sigue usando. */
export function sourceDePropia({ uri, foto }: FotoPropiaVista): ImageSource {
  return foto && foto.uri === uri ? { uri, cacheKey: foto.id } : { uri };
}

/** Las imágenes de una foto, entera y sin recortar. */
export function fuentesDe(tarjeta: TarjetaConFoto): FuentesDeFoto {
  switch (tarjeta.tipo) {
    case 'propia': {
      const source = sourceDePropia(tarjeta.foto);
      return { fondo: source, source, grande: null, pesada: false };
    }
    case 'proyecto':
      return { fondo: tarjeta.miniatura.source, source: tarjeta.original, grande: null, pesada: false };
    case 'web': {
      const { source, mientras } = imagenesDelVisor(tarjeta.look, tarjeta.version);
      return { fondo: { uri: tarjeta.look.miniatura }, source: mientras ?? source, grande: mientras ? source : null, pesada: true };
    }
  }
}
