import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import { ReferentesError } from '../../domain/repositories/ReferenteCatalogRepository';

/** Falta una tabla, una columna, la relación entre las dos o el permiso: la migración todavía no se corrió. */
const CODIGOS_SIN_MIGRACION = ['42P01', '42703', '42501', 'PGRST200', 'PGRST204', 'PGRST205'];
/** La ficha que se quiere sumar no está en el catálogo. */
const CODIGO_SIN_FICHA = '23503';

interface RespuestaDeTabla {
  error: { code?: string; message?: string } | null;
  status: number; // 0 = no hubo respuesta
}

/** El error de una consulta a las tablas de los referentes, como lo entiende el resto de la app. */
export function aReferentesError({ error, status }: RespuestaDeTabla): ReferentesError {
  const code = error?.code ?? '';
  const mensaje = `${code || 'sin código'} ${error?.message ?? ''}`.trim();
  if (CODIGOS_SIN_MIGRACION.includes(code)) return new ReferentesError('no-disponible', mensaje);
  if (code === CODIGO_SIN_FICHA) return new ReferentesError('no-encontrado', mensaje);
  return new ReferentesError(status === 0 ? 'sin-conexion' : 'error', mensaje);
}

/** El id de la cuenta con sesión; sin una, el error es el mismo que entiende el resto de la app. */
export async function cuentaConSesion(currentUserId: CurrentUserId): Promise<string> {
  try {
    return await currentUserId();
  } catch {
    throw new ReferentesError('error', 'No hay una sesión iniciada.');
  }
}
