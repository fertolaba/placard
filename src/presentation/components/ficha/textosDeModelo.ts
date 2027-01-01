import type { MotivoSinModelo } from '../../../domain/repositories/ModeloDeCalzadoRepository';
import type { ResultadoDePedir } from '../../../domain/usecases/ReconocerCalzado';
import type { ResultadoDelSi } from '../../state/modeloDeCalzado';

export const BUSCANDO_EL_MODELO = 'Buscando el modelo…';

export const preguntaPorElModelo = (nombre: string): string => `¿Son las ${nombre}?`;

const FALLAS: Record<MotivoSinModelo, string> = {
  limite: 'No quedan búsquedas por hoy. Probá otro día.',
  'no-disponible': 'Por ahora no podemos reconocer el modelo',
  error: 'No pudimos buscar el modelo. Probá de nuevo.',
};

/** Qué avisar después de "Reconocer modelo". null = ya lo dice la pregunta. */
export function avisoDePedir(resultado: ResultadoDePedir): string | null {
  switch (resultado.tipo) {
    case 'pregunta':
      return null;
    case 'nada':
      return 'No encontramos el modelo';
    case 'ya-lo-dice':
      return 'El nombre ya dice el modelo';
    case 'falla':
      return FALLAS[resultado.motivo];
  }
}

export const AVISO_DEL_SI: Record<ResultadoDelSi, string> = {
  cambiada: 'Nombre cambiado',
  'ya-cambio': 'No lo cambiamos: esta prenda ya tiene otro nombre',
  falla: 'No pudimos cambiar el nombre. Probá de nuevo.',
};
