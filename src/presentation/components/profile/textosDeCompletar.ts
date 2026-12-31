import type { ResultadoDeCompletar } from '../../../domain/usecases/CompletarDatosDePrendas';
import type { EstadoDeCompletar } from '../../state/completarDatos';

export interface TextosDeCompletar {
  titulo: string;
  detalle: string;
  accion: string | null; // null = no queda nada por hacer
}

const prendas = (cuantas: number) => (cuantas === 1 ? '1 prenda' : `${cuantas} prendas`);
const quedan = (cuantas: number) => (cuantas === 1 ? 'Te queda 1.' : `Te quedan ${cuantas}.`);

function alTerminar({ motivo, completadas, faltan }: ResultadoDeCompletar): TextosDeCompletar {
  const hechas = completadas > 0 ? `Completamos ${prendas(completadas)}. ` : '';
  switch (motivo) {
    case 'saturada':
      return { titulo: 'La IA está saturada', detalle: `${hechas}${quedan(faltan)} Probá de nuevo en un rato.`, accion: 'Reintentar' };
    case 'falla':
      return {
        titulo: 'No pudimos seguir',
        detalle: `${hechas}${quedan(faltan)} Revisá tu conexión a internet y probá de nuevo.`,
        accion: 'Reintentar',
      };
    case 'cortado':
      return { titulo: 'Lo dejamos acá', detalle: `${hechas}${quedan(faltan)} Seguí cuando quieras.`, accion: 'Seguir' };
    case 'listo':
      if (faltan > 0) return { titulo: 'Quedaron fotos sin mirar', detalle: `${hechas}${quedan(faltan)} Probá de nuevo.`, accion: 'Reintentar' };
      return completadas > 0
        ? {
            titulo: `Listo, completamos ${prendas(completadas)}`,
            detalle: 'Si a alguna le falta el tipo o la tela, no se distingue en la foto: elegilo en su ficha, en Tipo.',
            accion: null,
          }
        : {
            titulo: 'Listo, ya miramos todas',
            detalle: 'Lo que falta no se distingue en las fotos. El tipo y la tela los podés elegir en la ficha de cada prenda, en Tipo.',
            accion: null,
          };
  }
}

/** Lo que dice la tarjeta de Perfil. null = no hay nada para completar, o no se sabe: no se muestra. */
export function textosDeCompletar({ faltan, enCurso, resultado }: EstadoDeCompletar): TextosDeCompletar | null {
  if (enCurso) {
    return enCurso.cortando
      ? { titulo: 'Completando tus prendas', detalle: 'Termina la prenda que está mirando y para.', accion: 'Cortando…' }
      : {
          titulo: 'Completando tus prendas',
          detalle: 'Dejá la app abierta y la pantalla prendida. Mientras tanto la podés usar.',
          accion: 'Cortar',
        };
  }
  if (resultado) return alTerminar(resultado);
  if (!faltan) return null;
  return {
    titulo: `Completar datos de mis prendas (${faltan})`,
    detalle: 'La IA mira cada foto y completa lo que falta: el tipo, la tela y qué colores son solo un detalle. No cambia nada de lo que ya cargaste.',
    accion: 'Empezar',
  };
}

export const avanceDe = ({ van, total }: { van: number; total: number }): string => `${van} de ${total}`;
