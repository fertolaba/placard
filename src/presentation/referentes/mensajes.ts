import { ReferentesError, type MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';

/** Qué puede hacer la persona desde un aviso. */
export type AccionReferentes = 'reintentar' | 'buscar-otra' | 'volver';

export interface MensajeReferentes {
  titulo: string;
  detalle: string;
  accion?: AccionReferentes;
}

export const ETIQUETA_ACCION: Record<AccionReferentes, string> = {
  reintentar: 'Reintentar',
  'buscar-otra': 'Buscar a otra persona',
  volver: 'Volver',
};

/** Lo que no sea un ReferentesError también es un error, y vale la pena reintentar. */
export function motivoDe(error: unknown): MotivoReferentes {
  return error instanceof ReferentesError ? error.motivo : 'error';
}

export const SIN_RESULTADOS: MensajeReferentes = {
  titulo: 'No encontramos a nadie con ese nombre',
  detalle: 'Fijate cómo se escribe o probá con su nombre artístico.',
  accion: 'buscar-otra',
};

/** Por qué no se pudo buscar. */
export const MENSAJES_BUSQUEDA: Record<MotivoReferentes, MensajeReferentes> = {
  'no-disponible': {
    titulo: 'No disponible por ahora',
    detalle: 'Mientras tanto, podés mirar los referentes de Inspiración.',
    accion: 'volver',
  },
  'sin-conexion': {
    titulo: 'Estás sin conexión',
    detalle: 'Revisá tu internet y probá de nuevo.',
    accion: 'reintentar',
  },
  'limite-diario': {
    titulo: 'Por hoy ya buscaste un montón',
    detalle: 'Mañana podés seguir buscando.',
    accion: 'volver',
  },
  'sin-informacion': SIN_RESULTADOS,
  'no-encontrado': SIN_RESULTADOS,
  error: {
    titulo: 'No pudimos buscar',
    detalle: 'Algo falló de nuestro lado. Probá de nuevo.',
    accion: 'reintentar',
  },
};

/** Por qué no se pudo mostrar una ficha. */
export const MENSAJES_FICHA: Record<MotivoReferentes, MensajeReferentes> = {
  'no-disponible': {
    titulo: 'No disponible por ahora',
    detalle: 'Todavía no podemos armar esta ficha. Probá más adelante.',
    accion: 'volver',
  },
  'sin-conexion': {
    titulo: 'Estás sin conexión',
    detalle: 'Conectate a internet para ver su estilo.',
    accion: 'reintentar',
  },
  'limite-diario': {
    titulo: 'Ya armaste tus fichas nuevas de hoy',
    detalle: 'Mañana podés armar más. Las que ya existen las podés seguir viendo.',
    accion: 'buscar-otra',
  },
  'sin-informacion': {
    titulo: 'No tenemos suficiente información sobre su estilo',
    detalle: 'Probá con alguien más conocido por cómo se viste.',
    accion: 'buscar-otra',
  },
  'no-encontrado': {
    titulo: 'No encontramos este referente',
    detalle: 'Volvé a Inspiración y elegí otro.',
  },
  error: {
    titulo: 'No pudimos armar su ficha',
    detalle: 'Algo falló de nuestro lado. Probá de nuevo.',
    accion: 'reintentar',
  },
};

export type CambioMisReferentes = 'agregar' | 'quitar';

/** El aviso al tocar el ícono: el cambio se ve al instante. */
export function avisoDeCambio(cambio: CambioMisReferentes, nombre: string): string {
  return cambio === 'agregar' ? `Agregaste a ${nombre} a tus referentes.` : `Quitaste a ${nombre} de tus referentes.`;
}

const comoSeguir = (motivo: MotivoReferentes) => (motivo === 'sin-conexion' ? 'Revisá tu internet.' : 'Probá de nuevo.');

/** El aviso cuando no se pudo agregar o quitar: la lista ya volvió a como estaba. */
export function mensajeDeCambio(cambio: CambioMisReferentes, motivo: MotivoReferentes): string {
  if (motivo === 'no-disponible') return 'No disponible por ahora. Probá más adelante.';
  const falla = cambio === 'agregar' ? 'No se pudo agregar a tus referentes.' : 'No se pudo quitar de tus referentes.';
  return `${falla} ${comoSeguir(motivo)}`;
}

/** Cómo borrar una foto propia: en el teléfono, manteniéndola apretada; en la web, desde la foto abierta. */
export const COMO_BORRAR_FOTO = { telefono: 'Mantenela apretada para borrarla.', web: 'Abrila para borrarla.' };

/** El aviso al terminar de subir una tanda de fotos propias. */
export function avisoDeSubida(total: number, fallaron: number, motivo: MotivoReferentes | null, comoBorrar: string): string {
  if (fallaron === 0 || motivo === null) return total === 1 ? `Foto agregada. ${comoBorrar}` : `Agregaste ${total} fotos.`;
  if (motivo === 'no-disponible') return 'No disponible por ahora. Probá más adelante.';
  const verbo = fallaron === 1 ? 'No se pudo' : 'No se pudieron';
  const cuales = total === 1 ? 'la foto' : fallaron === total ? 'las fotos' : `${fallaron} de ${total} fotos`;
  return `${verbo} subir ${cuales}. ${comoSeguir(motivo)}`;
}

/** El aviso cuando no se pudo borrar una foto propia: ya volvió a aparecer. */
export function avisoDeBorrado(motivo: MotivoReferentes): string {
  return `No se pudo borrar la foto. ${comoSeguir(motivo)}`;
}

/** Mientras se eligen las fotos de alguien. Puede tardar hasta un minuto. */
export const BUSCANDO_LOOKS = 'Buscando sus mejores looks…';

/** El aviso al ocultar una foto de la web: se va al instante y, si no se pudo guardar (`motivo`), ya volvió a aparecer. */
export function avisoDeOcultar(motivo: MotivoReferentes | null): string {
  if (motivo === null) return 'Listo, esa foto no aparece más.';
  if (motivo === 'no-disponible') return 'No disponible por ahora. Probá más adelante.';
  return `No se pudo ocultar la foto. ${comoSeguir(motivo)}`;
}
