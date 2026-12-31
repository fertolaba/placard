import { LIMITE_VERSIONES_POR_DIA, MAX_FOTOS_VERSION } from '../../domain/entities/VersionReferente';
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
  titulo: 'No encontramos a ese artista',
  detalle: 'Probá con su nombre artístico.',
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

/** La última fila cuando ya coincide alguien que la app conoce: recién al tocarla se busca en internet. */
export const VER_MAS_ARTISTAS = 'Ver más artistas';
/** Se tocó y no apareció nadie nuevo. */
export const NADIE_MAS = 'No encontramos a nadie más.';

/**
 * Lo mismo en una línea, para cuando no se pudo buscar en internet pero hay conocidos a la vista: va debajo de ellos, con la
 * acción de MENSAJES_BUSQUEDA.
 */
export const AVISOS_DEBAJO: Record<MotivoReferentes, string> = {
  'no-disponible': 'Por ahora solo podemos mostrarte estos.',
  'sin-conexion': 'Estás sin conexión: puede haber más artistas.',
  'limite-diario': 'Por hoy ya buscaste un montón. Mañana podés seguir.',
  'sin-informacion': NADIE_MAS,
  'no-encontrado': NADIE_MAS,
  error: 'No pudimos buscar más artistas.',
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

/** No se pudieron traer. Que de verdad no haya es otra cosa: TODAVIA_NO_HAY_LOOKS. */
export const NO_PUDIMOS_CARGAR_LOOKS = 'No pudimos cargar sus looks';
export const TODAVIA_NO_HAY_LOOKS = 'Todavía no hay looks';
/** Al reintentar, los looks que llegan se ven solos: esto es para quien usa VoiceOver. */
export const LLEGARON_LOOKS = 'Listo, ya están sus looks.';

const MINUTO_MS = 60_000;

/** Cuándo se puede probar de nuevo, a grandes rasgos. */
function cuandoSePuede(fecha: Date, ahora: Date): string {
  const minutos = Math.ceil((fecha.getTime() - ahora.getTime()) / MINUTO_MS);
  if (minutos <= 60) return `en ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;
  const diaSiguiente = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1);
  return fecha.toDateString() === diaSiguiente.toDateString() ? 'mañana' : 'más adelante';
}

/** El aviso cuando se reintentó traer los looks y siguen sin poderse: si hay que esperar, dice hasta cuándo. */
export function avisoDeReintento(motivo: MotivoReferentes, proximoIntento: Date | null, ahora = new Date()): string {
  if (proximoIntento && proximoIntento > ahora) return `Todavía no se puede. Probá de nuevo ${cuandoSePuede(proximoIntento, ahora)}.`;
  if (motivo === 'no-disponible') return 'No disponible por ahora. Probá más adelante.';
  return `${NO_PUDIMOS_CARGAR_LOOKS}. ${comoSeguir(motivo)}`;
}

/** El aviso al ocultar una foto de la web: se va al instante y, si no se pudo guardar (`motivo`), ya volvió a aparecer. */
export function avisoDeOcultar(motivo: MotivoReferentes | null): string {
  if (motivo === null) return 'Listo, esa foto no aparece más.';
  if (motivo === 'no-disponible') return 'No disponible por ahora. Probá más adelante.';
  return `No se pudo ocultar la foto. ${comoSeguir(motivo)}`;
}

/** Lo que dicen las esperas que pueden tardar hasta un minuto, después de un rato. */
export const ESPERA_LARGA = 'Seguimos en eso. Puede tardar hasta un minuto.';

export const BUSCANDO_FOTOS = 'Buscando fotos para elegir…';
export const ARMANDO_VERSION = 'Armando tu versión de su estilo…';
export const YA_HAY_SEIS = `Ya elegiste ${MAX_FOTOS_VERSION}. Sacá una para sumar otra.`;

/** Por qué no se pudieron traer las fotos para elegir. */
export const MENSAJES_CANDIDATAS: Record<MotivoReferentes, MensajeReferentes> = {
  'no-disponible': {
    titulo: 'No disponible por ahora',
    detalle: 'Todavía no se pueden elegir las fotos. Probá más adelante.',
    accion: 'volver',
  },
  'sin-conexion': {
    titulo: 'Estás sin conexión',
    detalle: 'Conectate a internet para ver las fotos.',
    accion: 'reintentar',
  },
  'limite-diario': {
    titulo: 'Por hoy no podemos traer más fotos',
    detalle: 'Mañana las podés elegir.',
    accion: 'volver',
  },
  'sin-informacion': {
    titulo: 'No hay fotos para elegir',
    detalle: 'No encontramos fotos donde se vea cómo se viste.',
    accion: 'volver',
  },
  'no-encontrado': {
    titulo: 'No hay fotos para elegir',
    detalle: 'No encontramos fotos de esta persona.',
    accion: 'volver',
  },
  error: {
    titulo: 'No pudimos traer las fotos',
    detalle: 'Algo falló de nuestro lado. Probá de nuevo en un rato.',
    accion: 'reintentar',
  },
};

/** El aviso cuando no se pudo armar la versión: la ficha y lo elegido siguen como estaban. */
export function avisoDeArmar(motivo: MotivoReferentes): string {
  switch (motivo) {
    case 'limite-diario':
      return `Ya armaste ${LIMITE_VERSIONES_POR_DIA} versiones hoy. Mañana podés armar más.`;
    case 'no-encontrado':
      return 'Esas fotos cambiaron. Fijate y elegí de nuevo.';
    case 'sin-informacion':
      return 'No se ve bien la ropa en esas fotos. Probá con otras.';
    case 'no-disponible':
      return 'No disponible por ahora. Probá más adelante.';
    case 'sin-conexion':
    case 'error':
      return `No pudimos armar tu versión. ${comoSeguir(motivo)}`;
  }
}

/** El aviso al terminar de buscar más fotos si no llegó ninguna nueva: no hay más, o por qué falló. */
export function avisoDeBuscarMas(motivo: MotivoReferentes | null): string {
  switch (motivo) {
    case null:
    case 'sin-informacion':
    case 'no-encontrado':
      return 'No encontramos más fotos.';
    case 'limite-diario':
      return 'Por hoy no podemos buscar más fotos. Probá mañana.';
    case 'no-disponible':
      return 'No disponible por ahora. Probá más adelante.';
    case 'sin-conexion':
      return `No pudimos buscar más fotos. ${comoSeguir(motivo)}`;
    case 'error':
      return 'No pudimos buscar más fotos. Probá de nuevo en un rato.';
  }
}

/** El aviso cuando no se pudo borrar la versión personal: sigue ahí. */
export function avisoDeVolver(motivo: MotivoReferentes): string {
  if (motivo === 'no-disponible') return 'No disponible por ahora. Probá más adelante.';
  return `No pudimos volver a la original. ${comoSeguir(motivo)}`;
}

/** Mientras se mira qué ropa hay en una foto. */
export const MIRANDO_PRENDAS = 'Mirando qué lleva puesto…';

const SIN_ROPA: MensajeReferentes = {
  titulo: 'En esta foto no se distingue bien la ropa',
  detalle: 'Probá con otra.',
  accion: 'volver',
};

/** Por qué no se sabe qué lleva puesto en una foto. 'sin-informacion' = se miró, pero no hay ninguna prenda clara. */
export const MENSAJES_PRENDAS: Record<MotivoReferentes, MensajeReferentes> = {
  'no-disponible': {
    titulo: 'No disponible por ahora',
    detalle: 'Todavía no podemos comparar esta foto con tu ropa. Probá más adelante.',
    accion: 'volver',
  },
  'sin-conexion': {
    titulo: 'Estás sin conexión',
    detalle: 'Conectate a internet para ver qué lleva puesto.',
    accion: 'reintentar',
  },
  'limite-diario': {
    titulo: 'Hoy ya miramos 20 fotos nuevas', // LIMITE_FOTOS_POR_DIA: es de la función (el test avisa si cambia)
    detalle: 'Mañana podés seguir.',
    accion: 'volver',
  },
  'sin-informacion': SIN_ROPA,
  'no-encontrado': {
    titulo: 'No pudimos mirar esta foto',
    detalle: 'Probá con otra.',
    accion: 'volver',
  },
  error: {
    titulo: 'No pudimos ver qué lleva puesto',
    detalle: 'Algo falló de nuestro lado. Probá de nuevo.',
    accion: 'reintentar',
  },
};

/** La foto se ocultó, se borró o dejó de cargar mientras estaba abierta. */
export const FOTO_QUE_NO_ESTA: MensajeReferentes = {
  titulo: 'Esta foto ya no está',
  detalle: 'Volvé para ver las demás.',
  accion: 'volver',
};

export const LOOK_GUARDADO = 'Listo, ya está en Guardados.';
export const NO_HAY_OTRA_COMBINACION = 'Con tu ropa no hay otra combinación para este look.';
export const NO_SE_PUDO_COMPARTIR = 'No pudimos armar la imagen. Probá de nuevo.';
